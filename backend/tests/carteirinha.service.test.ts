import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../src/services/carteirinha-pdf.js', () => ({
  gerarPdfCarteirinha: vi.fn(async () => Buffer.from('%PDF-fake')),
}));
vi.mock('../src/services/storage.service.js', () => ({
  uploadPdfCarteirinha: vi.fn(async () => 'https://signed.example/carteirinha.pdf'),
}));
vi.mock('../src/services/carteirinhas.repo.js', () => ({
  existePorAssinatura: vi.fn(),
  proximoNumeroSequencial: vi.fn(),
  criar: vi.fn(),
}));

import { gerar } from '../src/services/carteirinha.service.js';
import * as repo from '../src/services/carteirinhas.repo.js';
import { uploadPdfCarteirinha } from '../src/services/storage.service.js';
import { gerarPdfCarteirinha } from '../src/services/carteirinha-pdf.js';

const assinatura = {
  id: 'pa-1',
  plano: 'fan' as const,
  acessos_disponiveis: 2,
  pessoas_por_acesso: 1,
  data_proximo_reset: new Date('2026-08-23'),
  data_vencimento: new Date('2026-08-23'),
};
const cliente = { id: 'mp_1', nome: 'Fulano' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repo.existePorAssinatura).mockResolvedValue(false);
  vi.mocked(repo.proximoNumeroSequencial).mockResolvedValue(42);
  vi.mocked(repo.criar).mockResolvedValue();
});

describe('carteirinha.service.gerar', () => {
  it('gera qr/código/número, faz upload e grava a carteirinha', async () => {
    const c = await gerar(assinatura, cliente);

    expect(c).not.toBeNull();
    expect(c!.qr_code).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(c!.codigo_numerico).toMatch(/^\d{8}$/);
    expect(c!.numero_carteirinha).toBe(`CDI-${new Date().getFullYear()}-0042`);
    expect(c!.pdf_url).toBe('https://signed.example/carteirinha.pdf');
    expect(c!.ativa).toBe(true);
    expect(c!.id_assinatura).toBe('pa-1');
    expect(uploadPdfCarteirinha).toHaveBeenCalledOnce();
    expect(repo.criar).toHaveBeenCalledOnce();
  });

  // Desconto da lanchonete e benefícios agora vêm impressos na arte de fundo,
  // não mais como parâmetro. Quem os seleciona é o `plano_id` — se ele não
  // chegar certo, o cliente recebe o cartão de outro plano, com os benefícios
  // e o desconto errados. Por isso é ele que este teste trava.
  it('passa o id do plano, que escolhe a arte, e o nome que o cliente lê', async () => {
    await gerar(assinatura, cliente);

    const dados = vi.mocked(gerarPdfCarteirinha).mock.calls[0]![0];
    expect(dados.plano_id).toBe('fan');
    expect(dados.plano).toBe('Fan');
  });

  it('usa a arte do plano da assinatura, não uma fixa', async () => {
    await gerar({ ...assinatura, plano: 'member' as const }, cliente);

    expect(vi.mocked(gerarPdfCarteirinha).mock.calls[0]![0].plano_id).toBe('member');
  });

  it('é idempotente: não gera se já existir carteirinha para a assinatura', async () => {
    vi.mocked(repo.existePorAssinatura).mockResolvedValue(true);
    const c = await gerar(assinatura, cliente);

    expect(c).toBeNull();
    expect(uploadPdfCarteirinha).not.toHaveBeenCalled();
    expect(repo.criar).not.toHaveBeenCalled();
  });
});
