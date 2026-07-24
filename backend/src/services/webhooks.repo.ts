import { getFirestore } from '../config/firebase.js';
import type { WebhookResultado } from '../types/models.js';

const COLLECTION = 'webhooks_recebidos';

// Idempotência (§4): o id do evento é o id do documento.
export async function jaProcessado(id: string): Promise<boolean> {
  const doc = await getFirestore().collection(COLLECTION).doc(id).get();
  return doc.exists;
}

export async function registrar(evento: {
  id: string;
  tipo: string;
  payload: Record<string, unknown>;
  resultado: WebhookResultado;
  erro?: string;
}): Promise<void> {
  const dados: Record<string, unknown> = {
    id: evento.id,
    tipo: evento.tipo,
    payload: evento.payload,
    resultado: evento.resultado,
    processado_em: new Date(),
  };
  if (evento.erro) dados['erro'] = evento.erro;
  await getFirestore().collection(COLLECTION).doc(evento.id).set(dados);
}
