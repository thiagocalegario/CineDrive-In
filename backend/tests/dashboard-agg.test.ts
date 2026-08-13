import { describe, it, expect } from 'vitest';
import {
  resumirAssinaturas,
  resumirAcessos,
  montarListaCarteirinhas,
} from '../src/services/dashboard-agg.js';

describe('resumirAssinaturas', () => {
  const assinaturas = [
    { plano: 'individual' as const, status: 'ativa', acessos_disponiveis: 1, id_cliente: 'x' },
    { plano: 'individual' as const, status: 'ativa', acessos_disponiveis: 0, id_cliente: 'x' },
    { plano: 'casal' as const, status: 'ativa', acessos_disponiveis: 2, id_cliente: 'x' },
    { plano: 'familia' as const, status: 'cancelada', acessos_disponiveis: 3, id_cliente: 'x' },
  ];

  it('conta ativos, por plano, receita e saldo baixo', () => {
    const r = resumirAssinaturas(assinaturas);
    expect(r.assinantes_ativos).toBe(3);
    expect(r.por_plano).toEqual({ individual: 2, casal: 1, familia: 0 });
    expect(r.receita_mensal_centavos).toBe(2 * 2990 + 4990); // 2 individual + 1 casal
    expect(r.carteirinhas_saldo_baixo).toBe(2); // duas ativas com <= 1
  });
});

describe('resumirAcessos', () => {
  const acessos = [
    { data: '2026-07-24', dia_semana: 5, status: 'autorizado' },
    { data: '2026-07-20', dia_semana: 1, status: 'autorizado' },
    { data: '2026-07-24', dia_semana: 5, status: 'bloqueado' }, // ignorado
    { data: '2026-07-10', dia_semana: 5, status: 'autorizado' },
  ];

  it('conta entradas de hoje, semana, mês e por dia da semana (só autorizadas)', () => {
    const r = resumirAcessos(acessos, '2026-07-24', '2026-07-18');
    expect(r.hoje).toBe(1);
    expect(r.semana).toBe(2);
    expect(r.mes).toBe(3);
    expect(r.por_dia_semana).toEqual([0, 1, 0, 0, 0, 2, 0]);
  });
});

describe('montarListaCarteirinhas', () => {
  it('junta carteirinha + assinatura + cliente', () => {
    const carteirinhas = [
      {
        id: 'c1',
        numero_carteirinha: 'CDI-2026-0001',
        id_assinatura: 'a1',
        ativa: true,
        data_ultimo_acesso: new Date('2026-07-24T19:00:00-03:00'),
      },
    ];
    const assinaturasById = { a1: { plano: 'casal', status: 'ativa', acessos_disponiveis: 2, id_cliente: 'cli1' } };
    const clientesById = { cli1: { nome: 'Fulano' } };

    const lista = montarListaCarteirinhas(carteirinhas, assinaturasById, clientesById);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      numero: 'CDI-2026-0001',
      titular: 'Fulano',
      plano: 'Casal',
      status_assinatura: 'ativa',
      acessos_disponiveis: 2,
      ativa: true,
    });
    expect(lista[0]!.ultimo_acesso).toBe(new Date('2026-07-24T19:00:00-03:00').toISOString());
  });
});
