import { describe, it, expect } from 'vitest';
import { montarPayloadPlano } from '../src/services/mp-planos.js';
import { PLANOS } from '../src/config/planos.js';

const BACK = 'https://exemplo.test';

describe('montarPayloadPlano', () => {
  it('converte centavos em reais sem erro de ponto flutuante', () => {
    // 4490 centavos deve virar 44.9 — nunca 44.900000000000006.
    const p = montarPayloadPlano(PLANOS.fan, BACK);
    expect(p.auto_recurring.transaction_amount).toBe(44.9);
  });

  it.each([
    ['member', 19.9],
    ['fan', 44.9],
    ['lover', 64.9],
    ['drive', 99.9],
  ])('usa o preço do código para %s', (id, esperado) => {
    const p = montarPayloadPlano(PLANOS[id as keyof typeof PLANOS], BACK);
    expect(p.auto_recurring.transaction_amount).toBe(esperado);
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
