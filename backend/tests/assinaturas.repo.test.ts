import { vi, describe, it, expect, beforeEach } from 'vitest';

// Firestore falso, só com o que atualizarCicloDeVida usa: um doc por id, com
// set(merge) e runTransaction. Evita credenciais reais e deixa a asserção sobre
// o que foi efetivamente gravado.
const FieldValueDelete = { __delete: true };

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { delete: () => FieldValueDelete },
}));

const docs = new Map<string, Record<string, unknown>>();
const set = vi.fn(async (id: string, dados: Record<string, unknown>) => {
  docs.set(id, { ...(docs.get(id) ?? {}), ...dados });
});
const runTransaction = vi.fn();

function docRef(id: string) {
  return {
    id,
    set: (dados: Record<string, unknown>) => set(id, dados),
  };
}

vi.mock('../src/config/firebase.js', () => ({
  getFirestore: () => ({
    collection: () => ({ doc: (id: string) => docRef(id) }),
    runTransaction: (fn: (tx: unknown) => Promise<void>) => runTransaction(fn),
  }),
}));

import { atualizarCicloDeVida } from '../src/services/assinaturas.repo.js';

// Transação real o bastante para o teste: lê do mapa e grava no mapa.
function transacaoFake() {
  return async (fn: (tx: unknown) => Promise<void>) => {
    const tx = {
      get: async (ref: { id: string }) => ({
        exists: docs.has(ref.id),
        data: () => docs.get(ref.id),
      }),
      set: (ref: { id: string }, dados: Record<string, unknown>) => set(ref.id, dados),
    };
    await fn(tx);
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  docs.clear();
  runTransaction.mockImplementation(transacaoFake());
});

describe('atualizarCicloDeVida', () => {
  // O cinema estorna um mês por cortesia sem cancelar o preapproval: o motivo
  // fica gravado, o MP segue `authorized` e a cobrança seguinte devolve o
  // status para `ativa`. Sem apagar o campo, o cliente pagante ficaria
  // bloqueado para sempre pela cláusula do motivo.
  it('apaga o motivo_cancelamento quando o status deixa de ser cancelada', async () => {
    docs.set('pa-1', { status: 'cancelada', motivo_cancelamento: 'estorno' });

    await atualizarCicloDeVida('pa-1', { status: 'ativa', data_vencimento: new Date() });

    expect(docs.get('pa-1')!['motivo_cancelamento']).toBe(FieldValueDelete);
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('apaga o motivo também quando o MP pausa a assinatura', async () => {
    docs.set('pa-1', { status: 'cancelada', motivo_cancelamento: 'cliente' });

    await atualizarCicloDeVida('pa-1', { status: 'pausada' });

    expect(docs.get('pa-1')!['motivo_cancelamento']).toBe(FieldValueDelete);
  });

  it('grava o motivo definitivo do estorno sem ler o documento', async () => {
    await atualizarCicloDeVida('pa-1', { status: 'cancelada', motivo_cancelamento: 'estorno' });

    expect(docs.get('pa-1')!['motivo_cancelamento']).toBe('estorno');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('grava o motivo de fallback quando ainda não há nenhum', async () => {
    docs.set('pa-1', { status: 'ativa' });

    await atualizarCicloDeVida('pa-1', {
      status: 'cancelada',
      motivo_cancelamento_se_ausente: 'cliente',
    });

    expect(docs.get('pa-1')!['motivo_cancelamento']).toBe('cliente');
    expect(runTransaction).toHaveBeenCalled();
  });

  // Corrida real: estorno e cancelamento chegam quase juntos. O cancelamento
  // não pode rebaixar `estorno` para `cliente` — isso perderia o bloqueio.
  it('não rebaixa um motivo já gravado pelo estorno', async () => {
    docs.set('pa-1', { status: 'cancelada', motivo_cancelamento: 'estorno' });

    await atualizarCicloDeVida('pa-1', {
      status: 'cancelada',
      motivo_cancelamento_se_ausente: 'cliente',
    });

    expect(docs.get('pa-1')!['motivo_cancelamento']).toBe('estorno');
    expect(runTransaction).toHaveBeenCalled();
  });

  // A leitura e a escrita do motivo têm de acontecer dentro da transação: é o
  // que impede o estorno de entrar entre as duas e ser sobrescrito.
  it('lê e grava o motivo de fallback dentro da mesma transação', async () => {
    docs.set('pa-1', { status: 'ativa' });
    let leuDentroDaTransacao = false;
    runTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<void>) => {
      const tx = {
        get: async (ref: { id: string }) => {
          leuDentroDaTransacao = true;
          return { exists: docs.has(ref.id), data: () => docs.get(ref.id) };
        },
        set: (ref: { id: string }, dados: Record<string, unknown>) => set(ref.id, dados),
      };
      await fn(tx);
    });

    await atualizarCicloDeVida('pa-1', {
      status: 'cancelada',
      motivo_cancelamento_se_ausente: 'cliente',
    });

    expect(leuDentroDaTransacao).toBe(true);
    // Nada foi gravado fora da transação.
    expect(set).toHaveBeenCalledTimes(1);
  });

  it('preserva o vencimento gravado quando o patch não traz data', async () => {
    const vencimento = new Date('2026-10-14T00:00:00Z');
    docs.set('pa-1', { status: 'ativa', data_vencimento: vencimento });

    await atualizarCicloDeVida('pa-1', { status: 'cancelada', motivo_cancelamento: 'estorno' });

    expect(docs.get('pa-1')!['data_vencimento']).toBe(vencimento);
  });
});
