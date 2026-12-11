import { describe, it, expect } from 'vitest';
import {
  resumirAssinaturas,
  resumirAcessos,
  montarListaCarteirinhas,
} from '../src/services/dashboard-agg.js';
import { PLANOS } from '../src/config/planos.js';

describe('resumirAssinaturas', () => {
  const assinaturas = [
    { plano: 'member' as const, status: 'ativa', acessos_disponiveis: 1, id_cliente: 'x' },
    { plano: 'member' as const, status: 'ativa', acessos_disponiveis: 0, id_cliente: 'x' },
    { plano: 'fan' as const, status: 'ativa', acessos_disponiveis: 2, id_cliente: 'x' },
    { plano: 'lover' as const, status: 'cancelada', acessos_disponiveis: 3, id_cliente: 'x' },
  ];

  it('conta ativos, por plano, receita e saldo baixo', () => {
    const r = resumirAssinaturas(assinaturas);
    expect(r.assinantes_ativos).toBe(3);
    expect(r.por_plano).toEqual({ member: 2, fan: 1, lover: 0, drive: 0 });
    // Derivado do PLANOS, não do número fechado: a receita acompanha o preço
    // vigente, e travar o valor aqui quebra o teste a cada reajuste sem haver
    // defeito. O que importa é que soma o plano certo de cada assinante ativo.
    expect(r.receita_mensal_centavos).toBe(
      2 * PLANOS.member.preco_centavos + PLANOS.fan.preco_centavos,
    );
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
    const assinaturasById = { a1: { plano: 'fan', status: 'ativa', acessos_disponiveis: 2, id_cliente: 'cli1' } };
    const clientesById = { cli1: { nome: 'Fulano' } };

    const lista = montarListaCarteirinhas(carteirinhas, assinaturasById, clientesById);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      numero: 'CDI-2026-0001',
      titular: 'Fulano',
      plano: 'Fan',
      status_assinatura: 'ativa',
      acessos_disponiveis: 2,
      ativa: true,
    });
    expect(lista[0]!.ultimo_acesso).toBe(new Date('2026-07-24T19:00:00-03:00').toISOString());
  });
});
