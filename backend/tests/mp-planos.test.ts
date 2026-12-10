import { describe, it, expect } from 'vitest';
import { montarPayloadPlano } from '../src/services/mp-planos.js';
import { PLANOS } from '../src/config/planos.js';
import { calcularPrecoComTaxa } from '../src/config/taxas.js';

const BACK = 'https://exemplo.test';

describe('montarPayloadPlano', () => {
  it('converte centavos em reais sem erro de ponto flutuante', () => {
    // O MP recebe reais com 2 casas — nunca 20.950000000000003.
    const p = montarPayloadPlano(PLANOS.fan, BACK);
    expect(p.auto_recurring.transaction_amount).toBe(
      Number((calcularPrecoComTaxa(PLANOS.fan.preco_centavos).total_centavos / 100).toFixed(2)),
    );
  });

  // O `transaction_amount` é o ÚNICO valor que o MP cobra por ciclo: não há
  // campo de taxa na API. Então o repasse tem que estar embutido nele, senão o
  // cinema recebe a mensalidade menos a taxa.
  it.each(Object.values(PLANOS))('cobra mensalidade mais taxa no $nome', (plano) => {
    const p = montarPayloadPlano(plano, BACK);
    const esperado = calcularPrecoComTaxa(plano.preco_centavos).total_centavos / 100;
    expect(p.auto_recurring.transaction_amount).toBeCloseTo(esperado, 2);
    expect(p.auto_recurring.transaction_amount).toBeGreaterThan(plano.preco_centavos / 100);
  });

  it('cobra mensalmente em reais', () => {
    const p = montarPayloadPlano(PLANOS.lover, BACK);
    expect(p.auto_recurring.frequency).toBe(1);
    expect(p.auto_recurring.frequency_type).toBe('months');
    expect(p.auto_recurring.currency_id).toBe('BRL');
  });

  it('identifica o plano pelo nome do clube, sem espaços sobrando', () => {
    const p = montarPayloadPlano(PLANOS.drive, BACK);
    expect(p.reason).toBe('Clube Cine Drive-In - Drive');
    expect(p.reason).toBe(p.reason.trim());
  });

  it('leva a back_url informada', () => {
    expect(montarPayloadPlano(PLANOS.member, BACK).back_url).toBe(BACK);
  });
});
