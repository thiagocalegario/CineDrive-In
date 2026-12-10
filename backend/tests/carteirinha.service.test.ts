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

  // O caixa da lanchonete lê o desconto na carteirinha; sem isso o benefício
  // do FAN/LOVER não existe na operação (§6).
  it('imprime o nome do plano, o desconto da lanchonete e os benefícios', async () => {
    await gerar(assinatura, cliente);

    const dados = vi.mocked(gerarPdfCarteirinha).mock.calls[0]![0];
    expect(dados.plano).toBe('Fan');
    expect(dados.desconto_texto).toBe('5% OFF na lanchonete');
    // Trecho, não string inteira: o texto do anúncio muda a cada campanha,
    // e o que este teste garante é que os benefícios do plano chegam ao PDF.
    expect(dados.beneficios.join(' | ')).toContain('2 ingressos por mês');
  });

  it('não imprime desconto para plano sem benefício na lanchonete', async () => {
    await gerar({ ...assinatura, plano: 'member' as const }, cliente);

    const dados = vi.mocked(gerarPdfCarteirinha).mock.calls[0]![0];
    expect(dados.desconto_texto).toBeNull();
  });

  it('é idempotente: não gera se já existir carteirinha para a assinatura', async () => {
    vi.mocked(repo.existePorAssinatura).mockResolvedValue(true);
    const c = await gerar(assinatura, cliente);

    expect(c).toBeNull();
    expect(uploadPdfCarteirinha).not.toHaveBeenCalled();
    expect(repo.criar).not.toHaveBeenCalled();
  });
});
