import { v4 as uuidv4 } from 'uuid';
import type { Firestore, DocumentReference } from 'firebase-admin/firestore';
import { getFirestore } from '../config/firebase.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { decidirAcesso, type AssinaturaParaDecisao } from './decidir-acesso.js';
import { verPlano } from './plano-view.js';
import { camposFrequencia } from './frequencia.js';
import * as emailService from './email.service.js';

interface EmailAcessoCtx {
  para: string;
  nome: string;
  plano: string;
  dataHora: Date;
  acessosRestantes: number;
  dataProximoReset: Date;
  idCliente: string;
}

// Envio best-effort do e-mail de confirmação de acesso — nunca bloqueia a entrada (§5.2).
async function enviarEmailAcesso(ctx: EmailAcessoCtx): Promise<void> {
  const linkDescadastro = `${env.PUBLIC_BASE_URL}/descadastro/${ctx.idCliente}`;
  await emailService.enviarConfirmacaoAcesso({
    para: ctx.para,
    nome: ctx.nome,
    plano: verPlano(ctx.plano).nome,
    dataHora: ctx.dataHora,
    acessosRestantes: ctx.acessosRestantes,
    dataProximoReset: ctx.dataProximoReset,
    linkDescadastro,
  });

  if (deveAvisarAcessosEsgotados({ autorizado: true, acessosRestantes: ctx.acessosRestantes })) {
    await emailService.enviarAvisoAcessosEsgotados({
      para: ctx.para,
      nome: ctx.nome,
      plano: verPlano(ctx.plano).nome,
      dataProximoReset: ctx.dataProximoReset,
      linkDescadastro,
    });
  }
}

// O aviso de saldo esgotado sai no momento em que o cliente usa o último
// ingresso — ali ele ainda planeja a próxima ida. Avisar quando já foi barrado
// no portão chega tarde demais.
export function deveAvisarAcessosEsgotados(d: {
  autorizado: boolean;
  acessosRestantes: number;
}): boolean {
  return d.autorizado && d.acessosRestantes === 0;
}

export interface ValidarAcessoInput {
  codigo: string;
  operador: string;
  manual?: boolean;
  /** Quantas pessoas entraram, informado pelo operador nos planos por veículo. */
  pessoas?: number;
  /** O operador confirmou a segunda entrada do dia. */
  permitirDuplicado?: boolean;
}

export interface ResultadoAcesso {
  autorizado: boolean;
  motivo_bloqueio?: string;
  duplicado_hoje: boolean;
  pessoas: number;
  acessos_restantes?: number;
  titular?: string;
  plano?: string;
  /** Desconto da lanchonete — o operador precisa ver na hora da entrada (§6). */
  desconto_lanchonete_pct?: number;
  desconto_texto?: string;
  numero_carteirinha?: string;
}

function toDate(v: unknown): Date {
  if (v && typeof (v as { toDate?: () => Date }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate();
  }
  return v instanceof Date ? v : new Date(0);
}

async function encontrarCarteirinha(
  db: Firestore,
  codigo: string,
): Promise<DocumentReference | null> {
  const porQr = await db.collection('carteirinhas').where('qr_code', '==', codigo).limit(1).get();
  if (!porQr.empty) return porQr.docs[0]!.ref;
  const porNum = await db
    .collection('carteirinhas')
    .where('codigo_numerico', '==', codigo)
    .limit(1)
    .get();
  if (!porNum.empty) return porNum.docs[0]!.ref;
  return null;
}

// Valida e (se autorizado) debita 1 acesso, TUDO em uma transação do Firestore
// (§5.2 — sem ela, dois escaneamentos simultâneos debitariam só um acesso).
export async function validarAcesso(input: ValidarAcessoInput): Promise<ResultadoAcesso> {
  const db = getFirestore();

  const cartRef = await encontrarCarteirinha(db, input.codigo);
  if (!cartRef) {
    return { autorizado: false, motivo_bloqueio: 'Carteirinha inexistente', duplicado_hoje: false, pessoas: 0 };
  }

  const { resultado, emailCtx } = await db.runTransaction(async (tx) => {
    // --- LEITURAS (todas antes das escritas) ---
    const cartSnap = await tx.get(cartRef);
    const cart = (cartSnap.data() ?? {}) as Record<string, unknown>;

    const idAssinatura = cart['id_assinatura'] as string;
    const assinRef = db.collection('assinaturas').doc(idAssinatura);
    const assinSnap = await tx.get(assinRef);
    const assinData = assinSnap.exists ? (assinSnap.data() as Record<string, unknown>) : null;

    const idCliente = assinData ? (assinData['id_cliente'] as string) : '';
    const cliRef = idCliente ? db.collection('clientes').doc(idCliente) : null;
    const cliSnap = cliRef ? await tx.get(cliRef) : null;

    const agora = new Date();
    const assinatura: AssinaturaParaDecisao | null = assinData
      ? {
          status: assinData['status'] as string,
          data_vencimento: toDate(assinData['data_vencimento']),
          acessos_disponiveis: (assinData['acessos_disponiveis'] as number) ?? 0,
          acessos_originais: (assinData['acessos_originais'] as number) ?? 0,
          data_proximo_reset: toDate(assinData['data_proximo_reset']),
          pessoas_por_acesso: (assinData['pessoas_por_acesso'] as number) ?? 1,
          ...(assinData['motivo_cancelamento']
            ? { motivo_cancelamento: assinData['motivo_cancelamento'] as string }
            : {}),
        }
      : null;

    const decisao = decidirAcesso({
      carteirinhaAtiva: (cart['ativa'] as boolean) ?? false,
      assinatura,
      ultimoAcesso: cart['data_ultimo_acesso'] ? toDate(cart['data_ultimo_acesso']) : null,
      agora,
      ...(input.pessoas != null ? { pessoasInformadas: input.pessoas } : {}),
      ...(input.permitirDuplicado ? { permitirDuplicado: true } : {}),
    });

    // --- ESCRITAS ---
    const acessoId = uuidv4();
    const freq = camposFrequencia(agora);
    const acesso: Record<string, unknown> = {
      id: acessoId,
      id_carteirinha: cart['id'] ?? cartRef.id,
      id_assinatura: idAssinatura,
      id_cliente: idCliente,
      data_hora: agora,
      // Frequência (§ acessos): facilita relatórios por dia/hora.
      data: freq.data,
      dia_semana: freq.dia_semana,
      hora: freq.hora,
      pessoas: decisao.pessoas,
      acessos_restantes_apos: decisao.acessos_restantes_apos,
      status: decisao.autorizado ? 'autorizado' : 'bloqueado',
      duplicado_hoje: decisao.duplicado_hoje,
      operador: input.operador,
      manual: input.manual ?? false,
      created_at: agora,
    };
    if (decisao.motivo_bloqueio) acesso['motivo_bloqueio'] = decisao.motivo_bloqueio;
    // Exceção à regra de uma entrada por dia: fica gravado quem autorizou.
    if (input.permitirDuplicado && decisao.duplicado_hoje && decisao.autorizado) {
      acesso['duplicado_liberado_por'] = input.operador;
    }
    tx.set(db.collection('acessos').doc(acessoId), acesso);

    if (decisao.autorizado) {
      tx.update(assinRef, {
        acessos_disponiveis: decisao.saldoFinal,
        data_proximo_reset: decisao.data_proximo_reset,
        updated_at: agora,
      });
      tx.update(cartRef, { data_ultimo_acesso: agora });
      if (cliRef && cliSnap?.exists) {
        const cli = cliSnap.data() as Record<string, unknown>;
        const patch: Record<string, unknown> = {
          total_acessos_utilizados: ((cli['total_acessos_utilizados'] as number) ?? 0) + 1,
          data_ultimo_acesso: agora,
          updated_at: agora,
        };
        if (!cli['data_primeiro_acesso']) patch['data_primeiro_acesso'] = agora;
        tx.update(cliRef, patch);
      }
    } else if (decisao.reset_aplicado) {
      // Reset idempotente mesmo em bloqueio (só ocorre se acessos_originais = 0).
      tx.update(assinRef, {
        acessos_disponiveis: decisao.saldoFinal,
        data_proximo_reset: decisao.data_proximo_reset,
        updated_at: agora,
      });
    }

    const planoView = assinData ? verPlano(assinData['plano'] as string) : null;

    const resultadoTx: ResultadoAcesso = {
      autorizado: decisao.autorizado,
      ...(decisao.motivo_bloqueio ? { motivo_bloqueio: decisao.motivo_bloqueio } : {}),
      duplicado_hoje: decisao.duplicado_hoje,
      pessoas: decisao.pessoas,
      acessos_restantes: decisao.acessos_restantes_apos,
      titular: (cliSnap?.data()?.['nome'] as string) || undefined,
      plano: planoView?.nome,
      ...(planoView ? { desconto_lanchonete_pct: planoView.desconto_lanchonete_pct } : {}),
      ...(planoView?.desconto_texto ? { desconto_texto: planoView.desconto_texto } : {}),
      numero_carteirinha: (cart['numero_carteirinha'] as string) || undefined,
    };

    const ctx: EmailAcessoCtx | null = decisao.autorizado
      ? {
          para: (cliSnap?.data()?.['email'] as string) || '',
          nome: (cliSnap?.data()?.['nome'] as string) || '',
          plano: (assinData?.['plano'] as string) || '',
          dataHora: agora,
          acessosRestantes: decisao.acessos_restantes_apos,
          dataProximoReset: decisao.data_proximo_reset,
          idCliente,
        }
      : null;

    return { resultado: resultadoTx, emailCtx: ctx };
  });

  // Fora da transação: e-mail assíncrono, best-effort (nunca bloqueia a entrada, §5.2).
  if (emailCtx) {
    void enviarEmailAcesso(emailCtx).catch((err) =>
      logger.error({ err }, 'Falha ao enviar e-mail de confirmação de acesso (não bloqueia)'),
    );
  }

  return resultado;
}
