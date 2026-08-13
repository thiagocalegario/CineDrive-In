import { getFirestore } from '../config/firebase.js';
import { tsParaDate } from './firestore-utils.js';

const COLLECTION = 'acessos';

export interface AcessoResumo {
  data_hora: Date;
  status: string;
  duplicado_hoje: boolean;
}

// Query single-field por id_carteirinha (auto-indexada). A ordenação/recorte
// fica na camada pura (resumirFrequencia) — uma carteirinha tem poucos acessos.
export async function listarPorCarteirinha(idCarteirinha: string): Promise<AcessoResumo[]> {
  const snap = await getFirestore()
    .collection(COLLECTION)
    .where('id_carteirinha', '==', idCarteirinha)
    .get();
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      data_hora: tsParaDate(x['data_hora']),
      status: String(x['status'] ?? ''),
      duplicado_hoje: Boolean(x['duplicado_hoje']),
    };
  });
}

export interface AcessoAgg {
  data: string;
  dia_semana: number;
  status: string;
}

// Acessos com campo `data` >= dataStr (single-field range, auto-indexado).
export async function listarDesde(dataStr: string): Promise<AcessoAgg[]> {
  const snap = await getFirestore().collection(COLLECTION).where('data', '>=', dataStr).get();
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      data: String(x['data'] ?? ''),
      dia_semana: Number(x['dia_semana'] ?? -1),
      status: String(x['status'] ?? ''),
    };
  });
}
