import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('../src/services/assinaturas.repo.js', () => ({
  buscar: vi.fn(),
  marcarConfirmacaoEnviada: vi.fn(),
}));
vi.mock('../src/services/carteirinhas.repo.js', () => ({
  buscarPorAssinatura: vi.fn(),
}));
vi.mock('../src/services/email.service.js', () => ({
  enviarConfirmacaoAssinatura: vi.fn(),
}));

import { enviarSePrimeira } from '../src/services/confirmacao.service.js';
import * as assinaturasRepo from '../src/services/assinaturas.repo.js';
import * as carteirinhasRepo from '../src/services/carteirinhas.repo.js';
import * as emailService from '../src/services/email.service.js';

const carteirinha = {
  id: 'c1',
  id_assinatura: 'pa-1',
  qr_code: 'q',
  codigo_numerico: '12345678',
  pdf_url: 'https://x/y.pdf',
  numero_carteirinha: 'CDI-2026-0001',
  data_geracao: new Date(),
  ativa: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(assinaturasRepo.buscar).mockResolvedValue({
    id: 'pa-1',
    plano: 'casal',
    id_cliente: 'mp_1',
    email_confirmacao_enviado: false,
  });
  vi.mocked(carteirinhasRepo.buscarPorAssinatura).mockResolvedValue(carteirinha);
  vi.mocked(emailService.enviarConfirmacaoAssinatura).mockResolvedValue();
  vi.mocked(assinaturasRepo.marcarConfirmacaoEnviada).mockResolvedValue();
});

describe('confirmacao.enviarSePrimeira', () => {
  it('envia e marca quando é a primeira vez e há carteirinha', async () => {
    await enviarSePrimeira('pa-1', 'a@b.com', 'Fulano');

    expect(emailService.enviarConfirmacaoAssinatura).toHaveBeenCalledWith(
      expect.objectContaining({ para: 'a@b.com', numeroCarteirinha: 'CDI-2026-0001', pdfUrl: 'https://x/y.pdf' }),
    );
    expect(assinaturasRepo.marcarConfirmacaoEnviada).toHaveBeenCalledWith('pa-1');
  });

  it('não reenvia se já foi enviado (flag true)', async () => {
    vi.mocked(assinaturasRepo.buscar).mockResolvedValue({
      id: 'pa-1',
      plano: 'casal',
      id_cliente: 'mp_1',
      email_confirmacao_enviado: true,
    });
    await enviarSePrimeira('pa-1', 'a@b.com', 'Fulano');

    expect(emailService.enviarConfirmacaoAssinatura).not.toHaveBeenCalled();
    expect(assinaturasRepo.marcarConfirmacaoEnviada).not.toHaveBeenCalled();
  });

  it('não envia se a carteirinha ainda não existe', async () => {
    vi.mocked(carteirinhasRepo.buscarPorAssinatura).mockResolvedValue(null);
    await enviarSePrimeira('pa-1', 'a@b.com', 'Fulano');

    expect(emailService.enviarConfirmacaoAssinatura).not.toHaveBeenCalled();
    expect(assinaturasRepo.marcarConfirmacaoEnviada).not.toHaveBeenCalled();
  });
});
