import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

// Confirma que rotas, middlewares e o pipeline de erro estão ligados.
describe('endpoints ainda não implementados (walking skeleton)', () => {
  const app = createApp();

  // Sem autenticação de operador: a consulta de saldo é do próprio cliente,
  // por link com token, então chega ao stub e responde 501.
  it('get /api/assinaturas/:id/saldo responde 501 not_implemented', async () => {
    const res = await request(app).get('/api/assinaturas/abc/saldo').send();

    expect(res.status).toBe(501);
    expect(res.body.error).toBe('not_implemented');
    expect(res.body.request_id).toBeTruthy();
  });

  // Endpoints de operador passam por requireOperator antes do stub: sem token
  // o 401 vem primeiro, e é isso que queremos — nenhuma rota de operador pode
  // revelar sequer que existe sem autenticação (§12).
  const rotasDeOperador: Array<[string, string]> = [
    ['post', '/api/acessos/manual'],
    ['get', '/api/acessos'],
    ['get', '/api/acessos/export'],
  ];

  it.each(rotasDeOperador)('%s %s exige autenticação antes de qualquer coisa', async (method, path) => {
    const res = await (request(app) as any)[method](path).send();

    expect(res.status).toBe(401);
    expect(res.body.request_id).toBeTruthy();
  });
});
