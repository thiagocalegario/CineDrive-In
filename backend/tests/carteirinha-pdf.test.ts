import { describe, it, expect } from 'vitest';
import { gerarPdfCarteirinha } from '../src/services/carteirinha-pdf.js';

const base = {
  nome: 'Fulano de Teste',
  plano: 'Fan',
  selo: 'FAN',
  cor: '#7B4FB5',
  desconto_texto: '5% OFF na lanchonete',
  beneficios: ['2 ingressos Clube por mês', '5% de desconto na lanchonete'],
  numero_carteirinha: 'CDI-2026-0042',
  qr_code: '11111111-2222-4333-8444-555555555555',
  codigo_numerico: '12345678',
  pessoas_por_acesso: 1,
  data_proximo_reset: new Date('2026-08-23'),
  data_validade: new Date('2026-08-23'),
};

describe('gerarPdfCarteirinha', () => {
  it('produz um PDF válido e não-vazio', async () => {
    const buf = await gerarPdfCarteirinha({ ...base, acessos_disponiveis: 2 });
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('gera também com o aviso de acesso baixo (<= 1)', async () => {
    const buf = await gerarPdfCarteirinha({ ...base, acessos_disponiveis: 1 });
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
