import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../src/config/firebase.js', () => ({
  getAuth: () => ({
    verifyIdToken: vi.fn(async () => ({ email: 'bruna@cine.com', operador: true })),
  }),
  getFirestore: vi.fn(),
}));
vi.mock('../src/services/acessos.repo.js', () => ({ listarPorPeriodo: vi.fn() }));
vi.mock('../src/services/assinaturas.repo.js', () => ({ listarTodas: vi.fn() }));
vi.mock('../src/services/clientes.repo.js', () => ({ listarTodos: vi.fn() }));
vi.mock('../src/services/carteirinhas.repo.js', () => ({ listarTodas: vi.fn() }));

import request from 'supertest';
import { createApp } from '../src/app.js';
import * as acessosRepo from '../src/services/acessos.repo.js';
import * as assinaturasRepo from '../src/services/assinaturas.repo.js';
import * as clientesRepo from '../src/services/clientes.repo.js';
import * as carteirinhasRepo from '../src/services/carteirinhas.repo.js';

const app = createApp();
const AUTH = { Authorization: 'Bearer token-de-operador' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acessosRepo.listarPorPeriodo).mockResolvedValue([
    {
      id: 'ac-1',
      id_assinatura: 'a1',
      id_carteirinha: 'k1',
      data_hora: new Date('2026-09-20T20:00:00-03:00'),
      data: '2026-09-20',
      pessoas: 2,
      status: 'autorizado',
      duplicado_hoje: false,
      manual: false,
      operador: 'bruna@cine.com',
    },
  ]);
  vi.mocked(assinaturasRepo.listarTodas).mockResolvedValue([
    { id: 'a1', plano: 'drive', status: 'ativa', acessos_disponiveis: 1, id_cliente: 'c1' },
  ]);
  vi.mocked(clientesRepo.listarTodos).mockResolvedValue([{ id: 'c1', nome: 'Ana' }]);
  vi.mocked(carteirinhasRepo.listarTodas).mockResolvedValue([
    {
      id: 'k1',
      numero_carteirinha: 'CDI-2026-0001',
      id_assinatura: 'a1',
      ativa: true,
      data_ultimo_acesso: null,
    },
  ]);
});

describe('GET /api/acessos', () => {
  it('devolve o histórico com plano e titular resolvidos', async () => {
    const res = await request(app).get('/api/acessos').set(AUTH);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.acessos[0]).toMatchObject({
      numero_carteirinha: 'CDI-2026-0001',
      titular: 'Ana',
      plano: 'Drive',
      pessoas: 2,
    });
  });

  it('usa os últimos 7 dias quando o período não é informado', async () => {
    const res = await request(app).get('/api/acessos').set(AUTH);

    expect(res.body.periodo.inicio).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(acessosRepo.listarPorPeriodo).toHaveBeenCalledWith(
      res.body.periodo.inicio,
      res.body.periodo.fim,
    );
  });

  it('repassa o período informado ao repositório', async () => {
    await request(app).get('/api/acessos?inicio=2026-09-01&fim=2026-09-30').set(AUTH);

    expect(acessosRepo.listarPorPeriodo).toHaveBeenCalledWith('2026-09-01', '2026-09-30');
  });

  // Data fora do formato não erraria no Firestore: compararia string com
  // string e devolveria resultado errado em silêncio.
  it('recusa data em formato inválido', async () => {
    const res = await request(app).get('/api/acessos?inicio=21/09/2026').set(AUTH);

    expect(res.status).toBe(400);
    expect(acessosRepo.listarPorPeriodo).not.toHaveBeenCalled();
  });

  it('recusa período invertido', async () => {
    const res = await request(app).get('/api/acessos?inicio=2026-09-30&fim=2026-09-01').set(AUTH);
    expect(res.status).toBe(400);
  });

  it('recusa plano que não existe', async () => {
    const res = await request(app).get('/api/acessos?plano=familia').set(AUTH);
    expect(res.status).toBe(400);
  });

  it('exige autenticação', async () => {
    const res = await request(app).get('/api/acessos');
    expect(res.status).toBe(401);
  });
});

describe('GET /api/acessos/export', () => {
  it('devolve CSV com o nome do arquivo no período', async () => {
    const res = await request(app)
      .get('/api/acessos/export?inicio=2026-09-01&fim=2026-09-30')
      .set(AUTH);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('acessos-2026-09-01-a-2026-09-30.csv');
  });

  it('traz cabeçalho em português e a linha do acesso', async () => {
    const res = await request(app).get('/api/acessos/export').set(AUTH);

    expect(res.text).toContain('Data;Hora;Carteirinha;Titular;Plano');
    expect(res.text).toContain('CDI-2026-0001;Ana;Drive;2;autorizado');
  });

  it('exige autenticação', async () => {
    const res = await request(app).get('/api/acessos/export');
    expect(res.status).toBe(401);
  });
});
