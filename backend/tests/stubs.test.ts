import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

// Confirma que rotas, middlewares e o pipeline de erro estão ligados:
// os endpoints ainda não implementados devem responder 501 via NotImplementedError.
describe('endpoints ainda não implementados (walking skeleton)', () => {
  const app = createApp();

  const casos: Array<[string, string]> = [
    ['get', '/api/assinaturas/abc/saldo'],
    ['post', '/api/acessos/manual'],
    ['get', '/api/acessos'],
    ['get', '/api/acessos/export'],
    ['get', '/api/clientes/buscar'],
  ];

  it.each(casos)('%s %s responde 501 not_implemented', async (method, path) => {
    const res = await (request(app) as any)[method](path).send();

    expect(res.status).toBe(501);
    expect(res.body.error).toBe('not_implemented');
    expect(res.body.request_id).toBeTruthy();
  });
});
