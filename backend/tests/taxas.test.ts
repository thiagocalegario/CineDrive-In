import { describe, it, expect } from 'vitest';
import { calcularPrecoComTaxa, TAXA_MERCADO_PAGO_PCT } from '../src/config/taxas.js';
import { PLANOS } from '../src/config/planos.js';

describe('calcularPrecoComTaxa', () => {
  // A propriedade que importa: depois de o Mercado Pago descontar a taxa do
  // valor cobrado, o cinema precisa ficar com a mensalidade cheia. É isso que
  // a conta errada (multiplicar por 1+taxa) viola — ela deixa o cinema a menos
  // em toda cobrança, e o rombo cresce com o preço do plano.
  it.each(Object.values(PLANOS))('o cinema recebe a mensalidade cheia do $nome', (plano) => {
    const { total_centavos } = calcularPrecoComTaxa(plano.preco_centavos);
    const liquido = total_centavos * (1 - TAXA_MERCADO_PAGO_PCT / 100);
    // Até um centavo de arredondamento para cima é aceitável; para baixo, não.
    expect(liquido).toBeGreaterThanOrEqual(plano.preco_centavos - 0.5);
  });

  it('a conta ingênua de somar a porcentagem NÃO cobre a taxa', () => {
    // Guarda contra alguém "simplificar" o cálculo mais tarde.
    const preco = 9990;
    const ingenuo = Math.round(preco * (1 + TAXA_MERCADO_PAGO_PCT / 100));
    const liquidoIngenuo = ingenuo * (1 - TAXA_MERCADO_PAGO_PCT / 100);
    expect(liquidoIngenuo).toBeLessThan(preco);
    expect(calcularPrecoComTaxa(preco).total_centavos).toBeGreaterThan(ingenuo);
  });

  it('decompõe o total em mensalidade e taxa, sem sobra', () => {
    const p = calcularPrecoComTaxa(1990);
    expect(p.mensalidade_centavos + p.taxa_centavos).toBe(p.total_centavos);
    expect(p.mensalidade_centavos).toBe(1990);
    expect(p.taxa_centavos).toBeGreaterThan(0);
  });

  it('devolve o preço intacto quando não há taxa', () => {
    const p = calcularPrecoComTaxa(1990, 0);
    expect(p.total_centavos).toBe(1990);
    expect(p.taxa_centavos).toBe(0);
  });

  it('recusa alíquota impossível em vez de devolver valor negativo', () => {
    expect(() => calcularPrecoComTaxa(1990, 100)).toThrow(/alíquota/i);
    expect(() => calcularPrecoComTaxa(1990, 120)).toThrow(/alíquota/i);
  });
});
