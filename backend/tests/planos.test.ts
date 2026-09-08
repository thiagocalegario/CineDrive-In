import { describe, it, expect } from 'vitest';
import { PLANOS, getPlano, isPlanoId, listPlanosAtivos } from '../src/config/planos.js';
import type { PlanoId } from '../src/types/models.js';

// Planos reais do Clube Cine Drive-In (§3). Os valores anuais anunciados
// (12/24/36/24 ingressos) são acessos_mes × 12 e servem de conferência.
const ESPERADO: Record<PlanoId, { acessos: number; pessoas: number; preco: number; desconto: number }> = {
  member: { acessos: 1, pessoas: 1, preco: 1990, desconto: 0 },
  fan: { acessos: 2, pessoas: 1, preco: 4490, desconto: 5 },
  lover: { acessos: 3, pessoas: 1, preco: 6490, desconto: 10 },
  drive: { acessos: 2, pessoas: 4, preco: 9990, desconto: 5 },
};

describe('configuração dos planos', () => {
  it('define os quatro planos do clube', () => {
    expect(Object.keys(PLANOS).sort()).toEqual(['drive', 'fan', 'lover', 'member']);
  });

  it.each(Object.entries(ESPERADO))('%s tem acessos, preço e desconto do anúncio', (id, e) => {
    const plano = PLANOS[id as PlanoId];
    expect(plano.acessos_mes).toBe(e.acessos);
    expect(plano.pessoas_por_acesso).toBe(e.pessoas);
    expect(plano.preco_centavos).toBe(e.preco);
    expect(plano.desconto_lanchonete_pct).toBe(e.desconto);
  });

  it('cobre um veículo de até 4 pessoas no DRIVE', () => {
    expect(PLANOS.drive.pessoas_por_acesso).toBe(4);
  });

  it('entrega um acesso por pessoa nos demais planos', () => {
    for (const id of ['member', 'fan', 'lover'] as PlanoId[]) {
      expect(PLANOS[id].pessoas_por_acesso).toBe(1);
    }
  });

  it('lista os benefícios de cada plano para carteirinha e e-mail', () => {
    for (const plano of Object.values(PLANOS)) {
      expect(plano.beneficios.length).toBeGreaterThan(0);
    }
  });

  it('reconhece os ids novos e rejeita os antigos', () => {
    expect(isPlanoId('drive')).toBe(true);
    expect(isPlanoId('individual')).toBe(false);
    expect(getPlano('lover')?.nome).toBe('Lover');
  });

  it('mantém os quatro planos ativos para venda', () => {
    expect(listPlanosAtivos()).toHaveLength(4);
  });
});
