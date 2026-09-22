import { vi, describe, it, expect, beforeEach } from 'vitest';

const verifyIdToken = vi.fn();
vi.mock('../src/config/firebase.js', () => ({
  getAuth: () => ({ verifyIdToken }),
}));

import request from 'supertest';
import express from 'express';
import { requireOperator } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/error-handler.js';

// App mínimo: uma rota protegida que devolve quem o middleware identificou.
const app = express();
app.get('/protegida', requireOperator, (_req, res) => {
  res.json({ operador: res.locals['operador'] });
});
app.use(errorHandler);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('requireOperator', () => {
  it('recusa requisição sem cabeçalho de autorização', async () => {
    const res = await request(app).get('/protegida');
    expect(res.status).toBe(401);
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('recusa cabeçalho que não é Bearer', async () => {
    const res = await request(app).get('/protegida').set('Authorization', 'Basic abc123');
    expect(res.status).toBe(401);
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  it('recusa token inválido ou expirado', async () => {
    verifyIdToken.mockRejectedValue(new Error('Firebase ID token has expired'));
    const res = await request(app).get('/protegida').set('Authorization', 'Bearer token-vencido');
    expect(res.status).toBe(401);
  });

  // A marcação é o que separa operador de qualquer conta criada no Firebase:
  // sem ela, um auto-cadastro entraria no painel.
  it('recusa conta autenticada que não é operador', async () => {
    verifyIdToken.mockResolvedValue({ email: 'estranho@exemplo.com', uid: 'u1' });
    const res = await request(app).get('/protegida').set('Authorization', 'Bearer token-valido');
    expect(res.status).toBe(403);
  });

  it('recusa marcação que não é exatamente true', async () => {
    verifyIdToken.mockResolvedValue({ email: 'x@exemplo.com', uid: 'u1', operador: 'sim' });
    const res = await request(app).get('/protegida').set('Authorization', 'Bearer token-valido');
    expect(res.status).toBe(403);
  });

  it('identifica o operador pelo e-mail verificado no token', async () => {
    verifyIdToken.mockResolvedValue({
      email: 'bruna@cinedrivein.com',
      uid: 'u1',
      operador: true,
    });

    const res = await request(app).get('/protegida').set('Authorization', 'Bearer token-valido');

    expect(res.status).toBe(200);
    expect(res.body.operador).toBe('bruna@cinedrivein.com');
    expect(verifyIdToken).toHaveBeenCalledWith('token-valido');
  });

  // O e-mail é a identidade na auditoria dos acessos; sem ele não dá para
  // saber quem liberou uma entrada.
  it('recusa operador sem e-mail no token', async () => {
    verifyIdToken.mockResolvedValue({ uid: 'u1', operador: true });
    const res = await request(app).get('/protegida').set('Authorization', 'Bearer token-valido');
    expect(res.status).toBe(403);
  });
});
