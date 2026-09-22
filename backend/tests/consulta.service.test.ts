import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../src/services/carteirinhas.repo.js', () => ({ buscarPorNumero: vi.fn() }));
vi.mock('../src/services/assinaturas.repo.js', () => ({ buscarPorId: vi.fn() }));
vi.mock('../src/services/clientes.repo.js', () => ({ buscarPorId: vi.fn() }));
vi.mock('../src/services/acessos.repo.js', () => ({ listarPorCarteirinha: vi.fn() }));

import { consultarCarteirinha } from '../src/services/consulta.service.js';
import * as carteirinhasRepo from '../src/services/carteirinhas.repo.js';
import * as assinaturasRepo from '../src/services/assinaturas.repo.js';
import * as clientesRepo from '../src/services/clientes.repo.js';
import * as acessosRepo from '../src/services/acessos.repo.js';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('consultarCarteirinha', () => {
  it('devolve encontrada:false quando o número não existe', async () => {
    vi.mocked(carteirinhasRepo.buscarPorNumero).mockResolvedValue(null);
    const r = await consultarCarteirinha('CDI-2026-9999');
    expect(r.encontrada).toBe(false);
    expect(assinaturasRepo.buscarPorId).not.toHaveBeenCalled();
  });

  it('monta info básica + frequência (com e-mail e bloqueados)', async () => {
    vi.mocked(carteirinhasRepo.buscarPorNumero).mockResolvedValue({
      id: 'cart-1',
      id_assinatura: 'pa-1',
      qr_code: 'q',
      codigo_numerico: '12345678',
      pdf_url: 'u',
      numero_carteirinha: 'CDI-2026-0002',
      data_geracao: new Date(),
      ativa: true,
    });
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'lover',
      id_cliente: 'mp_1',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-08-24T00:00:00Z'),
      data_proximo_reset: new Date('2026-08-24T00:00:00Z'),
    });
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'mp_1',
      nome: 'Bruna',
      email: 'bruna@exemplo.com',
    });
    vi.mocked(acessosRepo.listarPorCarteirinha).mockResolvedValue([
      { data_hora: new Date('2026-07-20T20:00:00-03:00'), status: 'autorizado', duplicado_hoje: false },
      { data_hora: new Date('2026-07-24T19:00:00-03:00'), status: 'bloqueado', duplicado_hoje: true },
    ]);

    const r = await consultarCarteirinha('CDI-2026-0002');

    expect(r.encontrada).toBe(true);
    expect(r.titular).toBe('Bruna');
    expect(r.email).toBe('bruna@exemplo.com');
    expect(r.plano).toBe('Lover');
    expect(r.status_assinatura).toBe('ativa');
    expect(r.acessos_disponiveis).toBe(2);
    expect(r.carteirinha_ativa).toBe(true);
    expect(r.frequencia?.total).toBe(2);
    expect(r.frequencia?.autorizados).toBe(1);
    expect(r.frequencia?.bloqueados).toBe(1);
    expect(r.frequencia?.ultimos).toHaveLength(2);
  });

  it('mostra por que a assinatura foi cancelada', async () => {
    vi.mocked(carteirinhasRepo.buscarPorNumero).mockResolvedValue({
      id: 'cart-1',
      id_assinatura: 'pa-1',
      qr_code: 'q',
      codigo_numerico: '12345678',
      pdf_url: 'u',
      numero_carteirinha: 'CDI-2026-0001',
      data_geracao: new Date(),
      ativa: true,
    });
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'lover',
      id_cliente: 'cli-1',
      status: 'cancelada',
      acessos_disponiveis: 3,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-10-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
      motivo_cancelamento: 'estorno',
    });
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cli-1',
      nome: 'Fulano',
      email: 'fulano@teste.com',
    });
    vi.mocked(acessosRepo.listarPorCarteirinha).mockResolvedValue([]);

    const r = await consultarCarteirinha('CDI-2026-0001');

    expect(r.status_assinatura).toBe('cancelada');
    expect(r.motivo_cancelamento).toBe('estorno');
  });
});
