import { getFirestore } from '../config/firebase.js';
import { tsParaDate } from './firestore-utils.js';
import type { AcessoBruto } from './historico.js';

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

// Acessos de um intervalo de datas. O campo `data` (AAAA-MM-DD) é usado em vez
// de `data_hora` de propósito: intervalo sobre um único campo é auto-indexado
// pelo Firestore, enquanto combinar intervalo com ordenação por outro campo
// exigiria índice composto. A ordenação e os filtros que dependem do plano
// ficam em memória (montarHistorico).
export async function listarPorPeriodo(inicio: string, fim: string): Promise<AcessoBruto[]> {
  const snap = await getFirestore()
    .collection(COLLECTION)
    .where('data', '>=', inicio)
    .where('data', '<=', fim)
    .get();

  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: (x['id'] as string) ?? d.id,
      id_assinatura: String(x['id_assinatura'] ?? ''),
      id_carteirinha: String(x['id_carteirinha'] ?? ''),
      data_hora: tsParaDate(x['data_hora']),
      data: String(x['data'] ?? ''),
      pessoas: Number(x['pessoas'] ?? 0),
      status: String(x['status'] ?? ''),
      duplicado_hoje: Boolean(x['duplicado_hoje']),
      ...(x['duplicado_liberado_por']
        ? { duplicado_liberado_por: String(x['duplicado_liberado_por']) }
        : {}),
      manual: Boolean(x['manual']),
      ...(x['motivo_bloqueio'] ? { motivo_bloqueio: String(x['motivo_bloqueio']) } : {}),
      operador: String(x['operador'] ?? ''),
    };
  });
}
