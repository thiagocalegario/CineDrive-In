import { describe, it, expect } from 'vitest';
import { montarPayloadPlano } from '../src/services/mp-planos.js';
import { PLANOS } from '../src/config/planos.js';

const BACK = 'https://exemplo.test';

describe('montarPayloadPlano', () => {
  it('converte centavos em reais sem erro de ponto flutuante', () => {
    // 10590 centavos deve virar 105.9 — nunca 105.90000000000001.
    const p = montarPayloadPlano(PLANOS.drive, BACK);
    expect(p.auto_recurring.transaction_amount).toBe(105.9);
  });

  // O `transaction_amount` é o ÚNICO valor que o MP cobra por ciclo, e o preço
  // do plano já é o valor final com a taxa embutida (§3). Nada pode ser somado
  // por cima aqui, senão o cliente paga mais do que foi anunciado.
  it.each(Object.values(PLANOS))('cobra exatamente o preço do $nome', (plano) => {
    const p = montarPayloadPlano(plano, BACK);
    expect(p.auto_recurring.transaction_amount).toBe(
      Number((plano.preco_centavos / 100).toFixed(2)),
    );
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
