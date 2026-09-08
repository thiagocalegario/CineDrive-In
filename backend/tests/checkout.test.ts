import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

// Fluxo baseado em plano: o checkout devolve a URL do preapproval_plan do MP.
// Os IDs de plano de teste vêm de tests/setup.ts.
describe('POST /api/assinaturas/checkout', () => {
  const app = createApp();

  it('devolve a URL de checkout do plano correspondente (201)', async () => {
    const res = await request(app)
      .post('/api/assinaturas/checkout')
      .send({ plano: 'fan', email: 'cliente@teste.com' });

    expect(res.status).toBe(201);
    expect(res.body.preapproval_plan_id).toBe('plan_fan_test');
    expect(res.body.checkout_url).toBe(
      'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_plan_id=plan_fan_test',
    );
  });

  it('mapeia cada plano ao seu preapproval_plan_id', async () => {
    const casos: Array<[string, string]> = [
      ['member', 'plan_member_test'],
      ['fan', 'plan_fan_test'],
      ['lover', 'plan_lover_test'],
    ];
    for (const [plano, planId] of casos) {
      const res = await request(app)
        .post('/api/assinaturas/checkout')
        .send({ plano, email: 'cliente@teste.com' });
      expect(res.status).toBe(201);
      expect(res.body.preapproval_plan_id).toBe(planId);
    }
  });

  const invalidos: Array<[string, Record<string, unknown>]> = [
    ['plano inexistente', { plano: 'inexistente', email: 'a@b.com' }],
    ['e-mail inválido', { plano: 'member', email: 'nao-eh-email' }],
    ['sem plano', { email: 'a@b.com' }],
    ['sem e-mail', { plano: 'member' }],
    ['corpo vazio', {}],
  ];

  it.each(invalidos)('rejeita entrada inválida com 400 (%s)', async (_nome, corpo) => {
    const res = await request(app).post('/api/assinaturas/checkout').send(corpo);

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('validation_error');
  });
});
