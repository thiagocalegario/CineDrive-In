import { getFirestore } from '../config/firebase.js';
import type { Assinatura, PlanoId } from '../types/models.js';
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
  };
}

export async function marcarConfirmacaoEnviada(id: string): Promise<void> {
  await getFirestore()
    .collection(COLLECTION)
    .doc(id)
    .set({ email_confirmacao_enviado: true, updated_at: new Date() }, { merge: true });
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
