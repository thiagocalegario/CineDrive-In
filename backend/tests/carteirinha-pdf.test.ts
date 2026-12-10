import { describe, it, expect } from 'vitest';
import { gerarPdfCarteirinha } from '../src/services/carteirinha-pdf.js';
import type { PlanoId } from '../src/types/models.js';

const base = {
  plano_id: 'fan',
  nome: 'Fulano de Teste',
  plano: 'Fan',
  numero_carteirinha: 'CDI-2026-0042',
  qr_code: '11111111-2222-4333-8444-555555555555',
  codigo_numerico: '12345678',
  acessos_disponiveis: 2,
  pessoas_por_acesso: 1,
  data_proximo_reset: new Date('2026-08-23'),
  data_validade: new Date('2026-08-23'),
};

describe('gerarPdfCarteirinha', () => {
  it('produz um PDF válido e não-vazio', async () => {
    const buf = await gerarPdfCarteirinha(base);
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    // Com a arte de fundo embutida, um cartão magro demais significa que o
    // JPEG não entrou — e o cliente receberia um cartão sem identidade.
    expect(buf.length).toBeGreaterThan(100_000);
  });

  it.each(['member', 'fan', 'lover', 'drive'] as PlanoId[])(
    'gera o cartão do plano %s a partir da arte dele',
    async (plano_id) => {
      const buf = await gerarPdfCarteirinha({ ...base, plano_id });
      expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    },
  );

  // Sem a arte não há carteirinha: compor num fundo branco entregaria ao
  // cliente um cartão sem benefícios nem identidade visual. Falhar alto é
  // melhor — quem chama trata como best-effort e registra.
  it('falha com mensagem clara quando não existe arte para o plano', async () => {
    await expect(gerarPdfCarteirinha({ ...base, plano_id: 'inexistente' })).rejects.toThrow(
      /arte da carteirinha não encontrada.*inexistente/,
    );
  });

  // O aviso de saldo baixo saiu da carteirinha e vive só no e-mail de
  // confirmação de acesso (email.service: alerta em acessosRestantes <= 1).
  // O cartão é gerado uma vez e o saldo muda a cada entrada — o papel
  // envelhece, o e-mail chega no momento certo.
  it('gera igual com saldo baixo, sem aviso no cartão', async () => {
    const buf = await gerarPdfCarteirinha({ ...base, acessos_disponiveis: 1 });
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  // O nome é o único campo sem largura garantida; antes ele quebrava em duas
  // linhas e a segunda colidia com a linha do plano.
  it('aceita nome longo sem quebrar a geração', async () => {
    const buf = await gerarPdfCarteirinha({
      ...base,
      nome: 'Maria Aparecida do Nascimento Gonçalves de Albuquerque Vasconcelos Filha',
    });
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
