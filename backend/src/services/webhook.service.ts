import { PLANOS, getPlanoPorPreapprovalPlanId } from '../config/planos.js';
import { logger } from '../config/logger.js';
import type { WebhookNotificacao } from '../schemas/webhook.schema.js';
import {
  buscarPreapproval,
  buscarAuthorizedPayment,
  buscarPagamento,
  type PreapprovalMP,
} from './mercadopago.service.js';
import * as webhooksRepo from './webhooks.repo.js';
import * as clientesRepo from './clientes.repo.js';
import * as assinaturasRepo from './assinaturas.repo.js';
import type { NovaAssinatura } from './assinaturas.repo.js';
import * as carteirinhaService from './carteirinha.service.js';
import * as confirmacaoService from './confirmacao.service.js';
import { mapearStatusMP, STATUS_MP_CONHECIDOS } from './assinatura-status.js';
import * as emailService from './email.service.js';
import { verPlano } from './plano-view.js';
import { env } from '../config/env.js';
import type { AssinaturaStatus, MotivoCancelamento } from '../types/models.js';

export type ResultadoProcessamento = 'sucesso' | 'ignorado' | 'duplicado';

const TIPO_ASSINATURA = 'subscription_preapproval';
const TIPO_PAGAMENTO = 'subscription_authorized_payment';

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

const UM_ANO_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_ADIANTAMENTO_MS = 5 * UM_ANO_MS;

// `next_payment_date` é texto vindo de fora e vira `data_vencimento` no
// Firestore. Duas falhas justificam o guard:
//  - string não parseável → `Invalid Date`, que o Admin SDK LANÇA ao converter:
//    o webhook estoura 500, nada é gravado em `webhooks_recebidos` e o MP
//    reenvia o mesmo evento em laço;
//  - data válida porém absurda (ano 1970, ano 3000) → grava um vencimento que
//    encerra na hora o período pago de quem cancelar, ou o estende por séculos.
// Faixa aceita: de 1 ano atrás a 5 anos à frente. O limite inferior tolera
// relógio fora de sincronia, cobrança atrasada e retentativa, que legitimamente
// devolvem datas no passado recente; o superior é folgado porque nenhum ciclo
// do MP (mensal, anual) chega perto disso — passar dele é dado corrompido.
// Fora da faixa ou inválida, descarta-se a data e preserva-se a já gravada.
function vencimentoDoPreapproval(bruto: string | undefined, preapprovalId: string): Date | null {
  if (!bruto) return null;

  const d = new Date(bruto);
  if (!Number.isFinite(d.getTime())) {
    logger.warn(
      { preapproval: preapprovalId, next_payment_date: bruto },
      'next_payment_date inválido — vencimento não atualizado',
    );
    return null;
  }

  const agora = Date.now();
  if (d.getTime() < agora - UM_ANO_MS || d.getTime() > agora + MAX_ADIANTAMENTO_MS) {
    logger.warn(
      { preapproval: preapprovalId, next_payment_date: bruto },
      'next_payment_date fora da faixa esperada — vencimento não atualizado',
    );
    return null;
  }

  return d;
}

type Finalizador = {
  ignorar: (erro?: string) => Promise<'ignorado'>;
  sucesso: () => Promise<'sucesso'>;
};

// Cria cliente, assinatura e carteirinha a partir de um preapproval autorizado.
async function criarAssinatura(
  pre: PreapprovalMP,
  dataId: string,
  fim: Finalizador,
): Promise<ResultadoProcessamento> {
  const plano = getPlanoPorPreapprovalPlanId(pre.preapproval_plan_id ?? '');
  if (!plano) {
    return fim.ignorar(`plano desconhecido: ${pre.preapproval_plan_id}`);
  }

  const payerId = pre.payer_id;
  if (!payerId) {
    return fim.ignorar('preapproval sem payer_id');
  }

  const config = PLANOS[plano];
  const nome = [pre.payer_first_name, pre.payer_last_name].filter(Boolean).join(' ').trim();

  const cliente = await clientesRepo.upsertPorPayerId({
    mp_payer_id: payerId,
    nome,
    ...(pre.payer_email ? { email: pre.payer_email } : {}),
  });

  const agora = new Date();
  const proximoMes = addMonths(agora, 1);

  // Mesmo na criação o Mercado Pago é a fonte da verdade do vencimento. Com
  // `billing_day` fixo, `agora + 1 mês` erra: quem assina dia 28 num plano que
  // cobra dia 10 tem a próxima cobrança em ~12 dias, não em 30. Essa data é a
  // que governa o acesso se o cliente cancelar no primeiro mês. O fallback só
  // existe para o preapproval que chega sem a data.
  const dataVencimento = vencimentoDoPreapproval(pre.next_payment_date, dataId) ?? proximoMes;

  const novaAssinatura: NovaAssinatura = {
    id: dataId,
    id_cliente: cliente.id,
    plano,
    acessos_disponiveis: config.acessos_mes,
    acessos_originais: config.acessos_mes,
    pessoas_por_acesso: config.pessoas_por_acesso,
    data_inicio: agora,
    data_vencimento: dataVencimento,
    // O reset de saldo é mensal e independente do calendário de cobrança do MP
    // (§5.3), por isso continua sendo `agora + 1 mês`.
    data_proximo_reset: proximoMes,
    status: 'ativa',
    preapproval_id: dataId,
  };

  const criada = await assinaturasRepo.criarSeNaoExiste(novaAssinatura);

  // Carteirinha só para assinatura nova. Best-effort: falha não bloqueia.
  if (criada) {
    try {
      await carteirinhaService.gerar(novaAssinatura, { id: cliente.id, nome });
    } catch (err) {
      logger.error({ err, preapproval: dataId }, 'Falha ao gerar carteirinha (não bloqueia o webhook)');
    }
  }

  // O MP não garante a ordem dos eventos: se o pagamento chegou primeiro, o
  // cliente já tem e-mail e a confirmação precisa sair daqui — caso contrário
  // o e-mail da contratação nunca seria enviado. enviarSePrimeira é idempotente,
  // então chamar dos dois caminhos é seguro.
  const clienteSalvo = await clientesRepo.buscarPorId(cliente.id);
  if (clienteSalvo?.email) {
    await confirmacaoService.enviarSePrimeira(dataId, clienteSalvo.email, clienteSalvo.nome);
  }

  return fim.sucesso();
}

// Ponto único de sincronização (spec: ciclo de vida). Busca o estado atual no
// Mercado Pago em vez de confiar no corpo da notificação — assim um evento
// atrasado nunca regride o estado gravado.
async function sincronizarAssinatura(
  dataId: string,
  fim: Finalizador,
): Promise<ResultadoProcessamento> {
  const pre = await buscarPreapproval(dataId);

  if (!STATUS_MP_CONHECIDOS.has(pre.status)) {
    logger.warn(
      { preapproval: dataId, status_mp: pre.status },
      'Status de preapproval desconhecido — tratado como pendente',
    );
  }
  const status = mapearStatusMP(pre.status);

  const existente = await assinaturasRepo.buscarPorId(dataId);
  if (!existente) {
    if (status !== 'ativa') {
      return fim.ignorar(`assinatura inexistente e status ${pre.status}`);
    }
    return criarAssinatura(pre, dataId, fim);
  }

  const vencimento = vencimentoDoPreapproval(pre.next_payment_date, dataId);

  await assinaturasRepo.atualizarCicloDeVida(dataId, {
    status,
    // Sem next_payment_date (acontece no cancelamento) ou com data inválida,
    // preserva o vencimento gravado — é o período que o cliente pagou e tem
    // direito de usar.
    ...(vencimento ? { data_vencimento: vencimento } : {}),
    // `se_ausente` porque estorno e chargeback já podem ter registrado o motivo
    // real pelo evento de pagamento, e não podem ser rebaixados para `cliente`.
    // Quem resolve a precedência é o repositório, em transação: ler o motivo
    // aqui e gravar depois abriria uma janela para o estorno concorrente ser
    // sobrescrito.
    ...(status === 'cancelada' ? { motivo_cancelamento_se_ausente: 'cliente' as const } : {}),
  });

  // O aviso vai só quando o estado MUDA. Disparar por estado encheria a caixa
  // do cliente: o MP reenvia notificações e esta função regrava o mesmo status.
  if (status !== existente.status) {
    await avisarMudancaDeEstado(existente, status, vencimento ?? existente.data_vencimento);
  }

  return fim.sucesso();
}

// Avisa o cliente sobre pausa e cancelamento. Best-effort: falha de e-mail
// nunca derruba o webhook, senão o MP reenviaria por um problema do Brevo (§10).
async function avisarMudancaDeEstado(
  anterior: assinaturasRepo.AssinaturaDetalhe,
  status: AssinaturaStatus,
  validoAte: Date,
): Promise<void> {
  // Só três transições falam com o cliente. Voltar de `cancelada` para `ativa`
  // não acontece no MP (assinatura cancelada não revive), então fica de fora.
  const reativou = status === 'ativa' && anterior.status === 'pausada';
  if (status !== 'pausada' && status !== 'cancelada' && !reativou) return;

  const idCliente = anterior.id_cliente;
  try {
    const cliente = await clientesRepo.buscarPorId(idCliente);
    if (!cliente?.email) return;

    const comum = {
      para: cliente.email,
      nome: cliente.nome,
      linkDescadastro: `${env.PUBLIC_BASE_URL}/descadastro/${idCliente}`,
    };
    if (status === 'pausada') {
      await emailService.enviarAvisoPausa(comum);
    } else if (status === 'cancelada') {
      await emailService.enviarAvisoCancelamento({ ...comum, validoAte });
    } else {
      await emailService.enviarAvisoReativacao({
        ...comum,
        plano: verPlano(anterior.plano).nome,
        acessos: anterior.acessos_originais ?? PLANOS[anterior.plano].acessos_mes,
        dataProximoReset: anterior.data_proximo_reset,
      });
    }
  } catch (err) {
    logger.error({ err, cliente: idCliente, status }, 'Falha ao avisar mudança de estado (não bloqueia)');
  }
}

// Renovação: da segunda cobrança em diante. Na primeira quem avisa é o e-mail
// de contratação, com o PDF — por isso a flag de confirmação já enviada é o
// que distingue os dois casos.
async function avisarRenovacao(preapprovalId: string, email: string, nome: string): Promise<void> {
  try {
    const assinatura = await assinaturasRepo.buscarPorId(preapprovalId);
    if (!assinatura?.email_confirmacao_enviado) return;

    await emailService.enviarAvisoRenovacao({
      para: email,
      nome,
      plano: verPlano(assinatura.plano).nome,
      acessos: assinatura.acessos_originais ?? PLANOS[assinatura.plano].acessos_mes,
      dataProximoReset: assinatura.data_proximo_reset,
      linkDescadastro: `${env.PUBLIC_BASE_URL}/descadastro/${assinatura.id_cliente}`,
    });
  } catch (err) {
    logger.error({ err, preapproval: preapprovalId }, 'Falha ao avisar renovação (não bloqueia)');
  }
}

// Estorno e chargeback devolvem o dinheiro do período: o acesso acaba na hora.
// A data_vencimento não é alterada — o bloqueio vem do motivo, o que preserva
// o registro do período contratado para auditoria.
const STATUS_DE_DEVOLUCAO: Record<string, MotivoCancelamento> = {
  refunded: 'estorno',
  charged_back: 'chargeback',
};

// A sincronização disparada de dentro do evento de pagamento não registra nada
// em webhooks_recebidos: quem registra é o `fim` do próprio evento. Gravar duas
// vezes o mesmo id quebraria a idempotência.
// A anotação de tipo é necessária: sem ela o TypeScript infere Promise<string>
// em vez dos literais que Finalizador exige.
const FINALIZADOR_NEUTRO: Finalizador = {
  ignorar: async () => 'ignorado',
  sucesso: async () => 'sucesso',
};

// subscription_authorized_payment aprovado -> enriquece o cliente com e-mail/nome
// (o preapproval não traz esses dados no fluxo por plano).
async function processarPagamento(
  dataId: string,
  fim: Finalizador,
): Promise<ResultadoProcessamento> {
  const auth = await buscarAuthorizedPayment(dataId);
  if (!auth.payment_id) {
    return fim.ignorar('authorized_payment sem pagamento');
  }

  const pagamento = await buscarPagamento(auth.payment_id);

  const devolucao = STATUS_DE_DEVOLUCAO[pagamento.status];

  // Sem preapproval_id não há a qual assinatura aplicar a devolução, e o caso
  // cairia calado no ramo genérico de "pagamento não aprovado" — o cliente
  // seguiria entrando com o dinheiro já devolvido. Alerta explícito para que
  // alguém encerre a assinatura à mão.
  if (devolucao && !auth.preapproval_id) {
    logger.warn(
      { authorized_payment: dataId, pagamento: auth.payment_id, motivo: devolucao },
      'Devolução de pagamento sem preapproval_id — assinatura não pôde ser encerrada',
    );
  }

  if (devolucao && auth.preapproval_id) {
    // Webhook perdido: o preapproval nunca foi gravado. Sem essa checagem,
    // atualizarCicloDeVida (set com merge) criaria um documento incompleto —
    // sem plano, id_cliente ou saldo — que entraria no dashboard corrompido.
    const existente = await assinaturasRepo.buscarPorId(auth.preapproval_id);
    if (!existente) {
      logger.warn(
        { preapproval: auth.preapproval_id, motivo: devolucao },
        'Devolução de pagamento para assinatura inexistente',
      );
      return fim.ignorar(`devolução para assinatura inexistente: ${auth.preapproval_id}`);
    }

    await assinaturasRepo.atualizarCicloDeVida(auth.preapproval_id, {
      status: 'cancelada',
      motivo_cancelamento: devolucao,
    });
    logger.warn(
      { preapproval: auth.preapproval_id, motivo: devolucao },
      'Assinatura encerrada por devolução de pagamento',
    );
    return fim.sucesso();
  }

  if (pagamento.status !== 'approved') {
    return fim.ignorar(`pagamento não aprovado: ${pagamento.status}`);
  }
  if (!pagamento.payer_id) {
    return fim.ignorar('pagamento sem payer_id');
  }

  await clientesRepo.upsertPorPayerId({
    mp_payer_id: pagamento.payer_id,
    ...(pagamento.email ? { email: pagamento.email } : {}),
    ...(pagamento.nome ? { nome: pagamento.nome } : {}),
  });

  // E-mail de confirmação (uma única vez por assinatura), best-effort.
  if (auth.preapproval_id && pagamento.email) {
    // A ordem importa: `avisarRenovacao` lê a flag de confirmação já enviada
    // para saber se esta é a primeira cobrança. Se rodasse depois do
    // `enviarSePrimeira`, a flag recém-gravada faria a primeira compra receber
    // os dois e-mails.
    await avisarRenovacao(auth.preapproval_id, pagamento.email, pagamento.nome ?? '');
    await confirmacaoService.enviarSePrimeira(auth.preapproval_id, pagamento.email, pagamento.nome ?? '');
  }

  // Renovação: o MP pode não emitir o evento de preapproval a cada cobrança,
  // então o pagamento aprovado também estende o vencimento.
  // Sem try/catch aqui de propósito — diferente da carteirinha (best-effort,
  // pois falhar deixa uma assinatura válida), falhar em estender o vencimento
  // deixa o cliente bloqueado na portaria. Melhor falhar alto e deixar o MP
  // reenviar o webhook: upsert de cliente e e-mail, feitos acima, já são
  // idempotentes, então reprocessar é seguro.
  if (auth.preapproval_id) {
    await sincronizarAssinatura(auth.preapproval_id, FINALIZADOR_NEUTRO);
  }

  return fim.sucesso();
}

// Orquestra o processamento de uma notificação do MP (§5.1). Idempotente por
// webhooks_recebidos; entidades por doc id.
export async function processarNotificacao(
  notificacao: WebhookNotificacao,
): Promise<ResultadoProcessamento> {
  const tipo = notificacao.type ?? notificacao.topic ?? '';
  const dataId = notificacao.data?.id != null ? String(notificacao.data.id) : undefined;
  const eventoId = notificacao.id != null ? String(notificacao.id) : `${tipo}:${dataId}`;
  const payload = notificacao as Record<string, unknown>;

  if (await webhooksRepo.jaProcessado(eventoId)) {
    return 'duplicado';
  }

  const fim: Finalizador = {
    ignorar: async (erro) => {
      await webhooksRepo.registrar({ id: eventoId, tipo, payload, resultado: 'ignorado', ...(erro ? { erro } : {}) });
      return 'ignorado';
    },
    sucesso: async () => {
      await webhooksRepo.registrar({ id: eventoId, tipo, payload, resultado: 'sucesso' });
      return 'sucesso';
    },
  };

  if (!dataId) {
    return fim.ignorar();
  }
  if (tipo === TIPO_ASSINATURA) {
    return sincronizarAssinatura(dataId, fim);
  }
  if (tipo === TIPO_PAGAMENTO) {
    return processarPagamento(dataId, fim);
  }
  return fim.ignorar();
}
