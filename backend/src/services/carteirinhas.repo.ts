import { getFirestore } from '../config/firebase.js';
import type { Carteirinha } from '../types/models.js';
import { tsParaDate } from './firestore-utils.js';

const COLLECTION = 'carteirinhas';
const CONTADORES = 'contadores';

export interface CarteirinhaLista {
  id: string;
  numero_carteirinha: string;
  id_assinatura: string;
  ativa: boolean;
  data_ultimo_acesso: Date | null;
}

export async function listarTodas(): Promise<CarteirinhaLista[]> {
  const snap = await getFirestore().collection(COLLECTION).get();
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: (x['id'] as string) ?? d.id,
      numero_carteirinha: (x['numero_carteirinha'] as string) ?? '',
      id_assinatura: (x['id_assinatura'] as string) ?? '',
      ativa: Boolean(x['ativa']),
      data_ultimo_acesso: x['data_ultimo_acesso'] ? tsParaDate(x['data_ultimo_acesso']) : null,
    };
  });
}

export async function existePorAssinatura(idAssinatura: string): Promise<boolean> {
  const snap = await getFirestore()
    .collection(COLLECTION)
    .where('id_assinatura', '==', idAssinatura)
    .limit(1)
    .get();
  return !snap.empty;
}

export async function buscarPorAssinatura(idAssinatura: string): Promise<Carteirinha | null> {
  const snap = await getFirestore()
    .collection(COLLECTION)
    .where('id_assinatura', '==', idAssinatura)
    .limit(1)
    .get();
  return snap.empty ? null : (snap.docs[0]!.data() as Carteirinha);
}

export async function buscarPorNumero(numero: string): Promise<Carteirinha | null> {
  const snap = await getFirestore()
    .collection(COLLECTION)
    .where('numero_carteirinha', '==', numero)
    .limit(1)
    .get();
  return snap.empty ? null : (snap.docs[0]!.data() as Carteirinha);
}

// Sequência gap-free por ano via transação atômica (numero_carteirinha, §4).
export async function proximoNumeroSequencial(ano: number): Promise<number> {
  const db = getFirestore();
  const ref = db.collection(CONTADORES).doc(`carteirinhas_${ano}`);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists ? ((snap.data()?.['valor'] as number | undefined) ?? 0) : 0;
    const proximo = atual + 1;
    tx.set(ref, { valor: proximo }, { merge: true });
    return proximo;
  });
}

export async function criar(carteirinha: Carteirinha): Promise<void> {
  await getFirestore().collection(COLLECTION).doc(carteirinha.id).set(carteirinha);
}
