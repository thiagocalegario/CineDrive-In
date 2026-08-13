import { getFirestore } from '../config/firebase.js';

const COLLECTION = 'clientes';

export interface UpsertClienteInput {
  mp_payer_id: number;
  nome?: string;
  email?: string;
}

// Upsert por payer_id do MP (identidade do cliente no fluxo por plano).
// O id do documento é `mp_<payer_id>`, tornando o upsert idempotente.
// Em atualização, só sobrescreve nome/email se vierem preenchidos (evita
// apagar um dado bom com um vazio — enriquecimento chega no evento de pagamento).
export async function upsertPorPayerId(input: UpsertClienteInput): Promise<{ id: string }> {
  const id = `mp_${input.mp_payer_id}`;
  const ref = getFirestore().collection(COLLECTION).doc(id);
  const agora = new Date();
  const snap = await ref.get();

  if (snap.exists) {
    const patch: Record<string, unknown> = { updated_at: agora };
    if (input.nome) patch['nome'] = input.nome;
    if (input.email) patch['email'] = input.email;
    await ref.set(patch, { merge: true });
  } else {
    await ref.set({
      id,
      mp_payer_id: input.mp_payer_id,
      nome: input.nome ?? '',
      email: input.email ?? '',
      assinatura_ativa: true,
      total_acessos_utilizados: 0,
      consentimento_email: false,
      created_at: agora,
      updated_at: agora,
    });
  }

  return { id };
}

export async function buscarPorId(id: string): Promise<{ id: string; nome: string; email: string } | null> {
  const snap = await getFirestore().collection(COLLECTION).doc(id).get();
  if (!snap.exists) return null;
  const d = snap.data() as Record<string, unknown>;
  return { id, nome: (d['nome'] as string) ?? '', email: (d['email'] as string) ?? '' };
}

export async function listarTodos(): Promise<Array<{ id: string; nome: string }>> {
  const snap = await getFirestore().collection(COLLECTION).get();
  return snap.docs.map((d) => ({ id: d.id, nome: (d.data()['nome'] as string) ?? '' }));
}
