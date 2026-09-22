export interface AssinaturaParaDecisao {
  status: string;
  data_vencimento: Date;
  acessos_disponiveis: number;
  acessos_originais: number;
  data_proximo_reset: Date;
  pessoas_por_acesso: number;
  /** Estorno e chargeback bloqueiam mesmo dentro do período pago. */
  motivo_cancelamento?: string;
}

export interface EntradaDecisao {
  carteirinhaAtiva: boolean;
  assinatura: AssinaturaParaDecisao | null;
  ultimoAcesso: Date | null;
  agora: Date;
  /**
   * Quantas pessoas entraram, informado pelo operador nos planos por veículo
   * (DRIVE). Ausente = o acesso cobre o teto do plano.
   */
  pessoasInformadas?: number;
  /**
   * O operador confirmou a segunda entrada do dia (reentrada legítima ou
   * escaneamento duplicado). Não dispensa nenhuma outra regra.
   */
  permitirDuplicado?: boolean;
}

export interface Decisao {
  autorizado: boolean;
  motivo_bloqueio?: string;
  duplicado_hoje: boolean;
  pessoas: number;
  saldoFinal: number;
  acessos_restantes_apos: number;
  data_proximo_reset: Date;
  reset_aplicado: boolean;
}

const TZ = 'America/Sao_Paulo';

function diaSP(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
}

function mesmoDia(a: Date, b: Date): boolean {
  return diaSP(a) === diaSP(b);
}

// Avança de mês em mês até passar de `agora` (cobre múltiplos meses sem uso).
function avancarReset(from: Date, agora: Date): Date {
  const d = new Date(from);
  while (d.getTime() <= agora.getTime()) {
    d.setMonth(d.getMonth() + 1);
  }
  return d;
}

// Quantas pessoas gravar no acesso. Sem informação do operador, vale o teto do
// plano; com informação, ela é limitada a 1..teto (o débito é sempre 1 acesso).
function pessoasDoAcesso(informadas: number | undefined, teto: number): number {
  if (informadas == null || !Number.isFinite(informadas)) {
    return teto;
  }
  return Math.min(Math.max(Math.trunc(informadas), 1), teto);
}

// Estorno e chargeback devolvem o dinheiro do período: não há período pago a
// honrar, mesmo com data_vencimento no futuro. Mensagem específica por motivo
// porque o operador lê isso com o cliente à frente — dizer "estorno" quando
// foi chargeback é factualmente errado.
const MENSAGEM_POR_MOTIVO_CANCELAMENTO: Record<string, string> = {
  estorno: 'Assinatura cancelada por estorno',
  chargeback: 'Assinatura cancelada por chargeback',
};

// Status que permitem entrada: `cancelada` continua valendo até o vencimento,
// porque cancelar interrompe a renovação, não o mês já pago.
const STATUS_COM_ACESSO = new Set(['ativa', 'cancelada']);

// Mensagem para o operador, que lê isso com o cliente à frente.
function motivoBloqueioDaAssinatura(a: AssinaturaParaDecisao): string | null {
  // O cliente vê ingressos na carteirinha e é barrado: sem dizer que eles
  // voltam, o operador não tem o que responder na portaria.
  if (a.status === 'pausada') {
    return 'Renovação não paga — os ingressos voltam quando o cartão for atualizado';
  }
  if (a.status === 'pendente') return 'Assinatura não confirmada';
  if (!STATUS_COM_ACESSO.has(a.status)) return 'Assinatura inativa ou inexistente';
  // O motivo só descreve um cancelamento — por isso só é consultado quando o
  // status é `cancelada`. Lê-lo com status `ativa` bloquearia para sempre um
  // cliente pagante: basta um estorno de cortesia sem cancelar o preapproval
  // para o campo ficar gravado e sobreviver à reativação da assinatura.
  if (
    a.status === 'cancelada' &&
    a.motivo_cancelamento &&
    a.motivo_cancelamento in MENSAGEM_POR_MOTIVO_CANCELAMENTO
  ) {
    return MENSAGEM_POR_MOTIVO_CANCELAMENTO[a.motivo_cancelamento];
  }
  return null;
}

// Regra pura da validação de acesso (§5.2) com reset lazy (§5.3), na ordem exata.
export function decidirAcesso(e: EntradaDecisao): Decisao {
  const bloqueio = (motivo: string, extra: Partial<Decisao> = {}): Decisao => ({
    autorizado: false,
    motivo_bloqueio: motivo,
    duplicado_hoje: false,
    pessoas: 0,
    saldoFinal: 0,
    acessos_restantes_apos: 0,
    data_proximo_reset: e.agora,
    reset_aplicado: false,
    ...extra,
  });

  if (!e.carteirinhaAtiva) {
    return bloqueio('Carteirinha inativa');
  }

  const a = e.assinatura;
  if (!a) {
    return bloqueio('Assinatura inativa ou inexistente');
  }
  const motivoStatus = motivoBloqueioDaAssinatura(a);
  if (motivoStatus) {
    return bloqueio(motivoStatus, { data_proximo_reset: a.data_proximo_reset });
  }
  // A data de vencimento é o instante da PRÓXIMA COBRANÇA informado pelo
  // Mercado Pago, não o fim de uma carência nossa. Enquanto o status é `ativa`
  // ela não bloqueia: entre a cobrança e a chegada do webhook, e durante as
  // retentativas do MP (que duram dias e mantêm o preapproval `authorized`), o
  // cliente está em dia e seria barrado por uma data que já passou. Quem
  // bloqueia inadimplência é o status `pausada` — a decisão de negócio delega
  // a tolerância ao MP, sem prazo próprio nosso.
  // Em `cancelada` a data volta a mandar: ali ela delimita o período já pago,
  // que é justamente o que continuamos honrando depois do cancelamento.
  if (a.status === 'cancelada' && a.data_vencimento.getTime() < e.agora.getTime()) {
    return bloqueio('Assinatura encerrada', { data_proximo_reset: a.data_proximo_reset });
  }

  // Reset lazy: se a data de reset já passou, repõe o saldo original e avança a data.
  let saldo = a.acessos_disponiveis;
  let dataReset = a.data_proximo_reset;
  let resetAplicado = false;
  if (dataReset.getTime() <= e.agora.getTime()) {
    saldo = a.acessos_originais;
    dataReset = avancarReset(dataReset, e.agora);
    resetAplicado = true;
  }

  // Uma entrada por dia por carteirinha. Só acesso autorizado grava
  // `data_ultimo_acesso`, então uma tentativa recusada mais cedo não impede a
  // entrada legítima depois.
  const duplicado = e.ultimoAcesso != null && mesmoDia(e.ultimoAcesso, e.agora);
  if (duplicado && !e.permitirDuplicado) {
    return bloqueio('Já entrou hoje com esta carteirinha', {
      duplicado_hoje: true,
      data_proximo_reset: dataReset,
      reset_aplicado: resetAplicado,
    });
  }

  if (saldo <= 0) {
    return bloqueio('Sem acessos disponíveis', {
      duplicado_hoje: duplicado,
      data_proximo_reset: dataReset,
      reset_aplicado: resetAplicado,
    });
  }

  const saldoFinal = saldo - 1;
  return {
    autorizado: true,
    duplicado_hoje: duplicado,
    pessoas: pessoasDoAcesso(e.pessoasInformadas, a.pessoas_por_acesso),
    saldoFinal,
    acessos_restantes_apos: saldoFinal,
    data_proximo_reset: dataReset,
    reset_aplicado: resetAplicado,
  };
}
