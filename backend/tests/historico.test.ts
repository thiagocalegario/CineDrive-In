import { describe, it, expect } from 'vitest';
import { montarHistorico, periodoPadrao, type AcessoBruto } from '../src/services/historico.js';

const assinaturas = {
  'a-fan': { plano: 'fan' as const, id_cliente: 'c1' },
  'a-drive': { plano: 'drive' as const, id_cliente: 'c2' },
};
const clientes = { c1: { nome: 'Ana' }, c2: { nome: 'Bruno' } };
const carteirinhas = { 'k1': { numero_carteirinha: 'CDI-2026-0001' } };

function acesso(over: Partial<AcessoBruto> = {}): AcessoBruto {
  return {
    id: 'ac-1',
    id_assinatura: 'a-fan',
    id_carteirinha: 'k1',
    data_hora: new Date('2026-09-20T20:00:00-03:00'),
    data: '2026-09-20',
    pessoas: 1,
    status: 'autorizado',
    duplicado_hoje: false,
    manual: false,
    operador: 'bruna@cine.com',
    ...over,
  };
}

describe('montarHistorico', () => {
  it('junta plano, titular e número da carteirinha no acesso', () => {
    const r = montarHistorico([acesso()], assinaturas, clientes, carteirinhas, {});
    expect(r[0]).toMatchObject({
      plano: 'Fan',
      titular: 'Ana',
      numero_carteirinha: 'CDI-2026-0001',
      pessoas: 1,
      status: 'autorizado',
    });
  });

  it('ordena do mais recente para o mais antigo', () => {
    const antigo = acesso({ id: 'velho', data_hora: new Date('2026-09-18T20:00:00-03:00') });
    const novo = acesso({ id: 'novo', data_hora: new Date('2026-09-21T20:00:00-03:00') });

    const r = montarHistorico([antigo, novo], assinaturas, clientes, carteirinhas, {});

    expect(r.map((a) => a.id)).toEqual(['novo', 'velho']);
  });

  it('filtra por plano', () => {
    const r = montarHistorico(
      [acesso({ id: 'f' }), acesso({ id: 'd', id_assinatura: 'a-drive' })],
      assinaturas,
      clientes,
      carteirinhas,
      { plano: 'drive' },
    );
    expect(r.map((a) => a.id)).toEqual(['d']);
  });

  it('filtra por status', () => {
    const r = montarHistorico(
      [acesso({ id: 'ok' }), acesso({ id: 'bloq', status: 'bloqueado' })],
      assinaturas,
      clientes,
      carteirinhas,
      { status: 'bloqueado' },
    );
    expect(r.map((a) => a.id)).toEqual(['bloq']);
  });

  it('combina os dois filtros', () => {
    const acessos = [
      acesso({ id: 'fan-ok' }),
      acesso({ id: 'fan-bloq', status: 'bloqueado' }),
      acesso({ id: 'drive-bloq', id_assinatura: 'a-drive', status: 'bloqueado' }),
    ];
    const r = montarHistorico(acessos, assinaturas, clientes, carteirinhas, {
      plano: 'fan',
      status: 'bloqueado',
    });
    expect(r.map((a) => a.id)).toEqual(['fan-bloq']);
  });

  // Assinatura apagada ou plano removido não pode sumir com a linha: o
  // histórico é auditoria, e um acesso que aconteceu precisa aparecer.
  it('mantém o acesso mesmo sem a assinatura correspondente', () => {
    const r = montarHistorico([acesso({ id_assinatura: 'sumiu' })], assinaturas, clientes, carteirinhas, {});
    expect(r).toHaveLength(1);
    expect(r[0]!.plano).toBe('—');
    expect(r[0]!.titular).toBe('—');
  });

  it('não deixa acesso órfão passar por um filtro de plano', () => {
    const r = montarHistorico([acesso({ id_assinatura: 'sumiu' })], assinaturas, clientes, carteirinhas, {
      plano: 'fan',
    });
    expect(r).toHaveLength(0);
  });
});

describe('periodoPadrao', () => {
  // Sem período, varrer a coleção inteira seria caro e lento; sete dias é o
  // recorte que a portaria consulta no dia a dia.
  it('devolve os últimos 7 dias, incluindo hoje', () => {
    const { inicio, fim } = periodoPadrao(new Date('2026-09-21T10:00:00-03:00'));
    expect(fim).toBe('2026-09-21');
    expect(inicio).toBe('2026-09-15');
  });
});
