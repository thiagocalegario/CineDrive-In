import { FieldValue } from 'firebase-admin/firestore';
import { getFirestore } from '../config/firebase.js';
import type { Assinatura, AssinaturaStatus, MotivoCancelamento, PlanoId } from '../types/models.js';
import { tsParaDate } from './firestore-utils.js';

const COLLECTION = 'assinaturas';

export type NovaAssinatura = Omit<Assinatura, 'created_at' | 'updated_at'>;

export interface AssinaturaResumo {
  id: string;
  plano: PlanoId;
  id_cliente: string;
  email_confirmacao_enviado?: boolean;
}

export async function buscar(id: string): Promise<AssinaturaResumo | null> {
  const snap = await getFirestore().collection(COLLECTION).doc(id).get();
  if (!snap.exists) return null;
  const d = snap.data() as Record<string, unknown>;
  return {
    id,
    plano: d['plano'] as PlanoId,
    id_cliente: d['id_cliente'] as string,
    email_confirmacao_enviado: d['email_confirmacao_enviado'] as boolean | undefined,
  };
}

export interface AssinaturaDetalhe {
  id: string;
  plano: PlanoId;
  id_cliente: string;
  status: string;
  acessos_disponiveis: number;
  pessoas_por_acesso: number;
  data_vencimento: Date;
  data_proximo_reset: Date;
  motivo_cancelamento?: MotivoCancelamento;
  /** Distingue renovação de primeira cobrança: na primeira, quem avisa é o
   *  e-mail de contratação, com o PDF anexado. */
  email_confirmacao_enviado?: boolean;
  /** Ingressos do plano, para anunciar o saldo do novo mês na renovação. */
  acessos_originais?: number;
}

export interface AssinaturaLista {
  id: string;
  plano: PlanoId;
  status: string;
  acessos_disponiveis: number;
  id_cliente: string;
}

export async function listarTodas(): Promise<AssinaturaLista[]> {
  const snap = await getFirestore().collection(COLLECTION).get();
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      plano: x['plano'] as PlanoId,
      status: (x['status'] as string) ?? '',
      acessos_disponiveis: (x['acessos_disponiveis'] as number) ?? 0,
      id_cliente: (x['id_cliente'] as string) ?? '',
    };
  });
}

export async function buscarPorId(id: string): Promise<AssinaturaDetalhe | null> {
  const snap = await getFirestore().collection(COLLECTION).doc(id).get();
  if (!snap.exists) return null;
  const d = snap.data() as Record<string, unknown>;
  return {
    id,
    plano: d['plano'] as PlanoId,
    id_cliente: d['id_cliente'] as string,
    status: d['status'] as string,
    acessos_disponiveis: (d['acessos_disponiveis'] as number) ?? 0,
    pessoas_por_acesso: (d['pessoas_por_acesso'] as number) ?? 1,
    data_vencimento: tsParaDate(d['data_vencimento']),
    data_proximo_reset: tsParaDate(d['data_proximo_reset']),
    ...(d['motivo_cancelamento']
      ? { motivo_cancelamento: d['motivo_cancelamento'] as MotivoCancelamento }
      : {}),
    email_confirmacao_enviado: d['email_confirmacao_enviado'] as boolean | undefined,
    acessos_originais: d['acessos_originais'] as number | undefined,
  };
}

export async function marcarConfirmacaoEnviada(id: string): Promise<void> {
  await getFirestore()
    .collection(COLLECTION)
    .doc(id)
    .set({ email_confirmacao_enviado: true, updated_at: new Date() }, { merge: true });
}

export interface CicloDeVidaPatch {
  status: AssinaturaStatus;
  /** Ausente preserva o vencimento gravado — o período que o cliente já pagou. */
  data_vencimento?: Date;
  /** Motivo definitivo (estorno/chargeback): sempre grava, inclusive por cima de outro. */
  motivo_cancelamento?: MotivoCancelamento;
  /**
   * Motivo de fallback (`cliente`): só é gravado se nenhum outro já estiver no
   * documento. Ver a nota sobre a corrida entre estorno e cancelamento abaixo.
   */
  motivo_cancelamento_se_ausente?: MotivoCancelamento;
}

function camposDoPatch(patch: CicloDeVidaPatch): Record<string, unknown> {
  const dados: Record<string, unknown> = { status: patch.status, updated_at: new Date() };
  if (patch.data_vencimento) dados['data_vencimento'] = patch.data_vencimento;

  if (patch.status !== 'cancelada') {
    // O motivo só descreve um cancelamento: quando a assinatura deixa de estar
    // cancelada, o campo tem de sumir do documento. Sem isso, um estorno de
    // cortesia (que não cancela o preapproval no MP) deixaria
    // `motivo_cancelamento: 'estorno'` gravado para sempre, e a renovação
    // seguinte — que volta o status para `ativa` via set(merge) — bloquearia um
    // cliente pagante. FieldValue.delete() apaga de verdade; gravar `undefined`
    // ou `null` não remove o campo no merge.
    dados['motivo_cancelamento'] = FieldValue.delete();
  } else if (patch.motivo_cancelamento) {
    dados['motivo_cancelamento'] = patch.motivo_cancelamento;
  }
  return dados;
}

// Atualiza o ciclo de vida sem tocar em saldo nem em datas de reset: quem
// manda nisso é o reset lazy (§5.3).
export async function atualizarCicloDeVida(id: string, patch: CicloDeVidaPatch): Promise<void> {
  const ref = getFirestore().collection(COLLECTION).doc(id);
  const dados = camposDoPatch(patch);

  const precisaDeFallback =
    patch.status === 'cancelada' &&
    !patch.motivo_cancelamento &&
    !!patch.motivo_cancelamento_se_ausente;

  if (!precisaDeFallback) {
    await ref.set(dados, { merge: true });
    return;
  }

  // Corrida entre estorno e cancelamento: o motivo é o único campo que não vem
  // pronto do Mercado Pago — depende do que já está gravado. Estorno e
  // cancelamento chegam em webhooks distintos e quase simultâneos, e um
  // read-modify-write fora de transação deixa o cancelamento (que lê antes do
  // estorno gravar e escreve depois) rebaixar `estorno` para `cliente`,
  // perdendo o bloqueio. Escolhemos a transação em vez de só "não rebaixar" no
  // serviço porque ela resolve as duas metades de uma vez: a leitura e a
  // escrita ficam atômicas (o Firestore reexecuta o bloco se o documento mudar
  // no meio) e a regra de precedência fica em um lugar só, o repositório.
  await getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const motivoAtual = snap.exists
      ? (snap.data()?.['motivo_cancelamento'] as MotivoCancelamento | undefined)
      : undefined;
    tx.set(
      ref,
      { ...dados, motivo_cancelamento: motivoAtual ?? patch.motivo_cancelamento_se_ausente },
      { merge: true },
    );
  });
}

// Idempotente por preapproval_id (id do documento). Não sobrescreve uma
// assinatura existente — preserva saldo já eventualmente resetado.
export async function criarSeNaoExiste(assinatura: NovaAssinatura): Promise<boolean> {
  const ref = getFirestore().collection(COLLECTION).doc(assinatura.id);
  const snap = await ref.get();
  if (snap.exists) return false;

  const agora = new Date();
  await ref.set({ ...assinatura, created_at: agora, updated_at: agora });
  return true;
}
