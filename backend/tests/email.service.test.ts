import { vi, describe, it, expect, beforeEach } from 'vitest';
import { calcularPrecoComTaxa } from '../src/config/taxas.js';

vi.mock('../src/config/brevo.js', () => ({ getBrevo: vi.fn() }));

import {
  enviarConfirmacaoAssinatura,
  montarHtmlConfirmacao,
  destinatarioFinal,
  montarHtmlAcesso,
  enviarConfirmacaoAcesso,
} from '../src/services/email.service.js';
import { getBrevo } from '../src/config/brevo.js';
import { PLANOS } from '../src/config/planos.js';

const params = {
  para: 'cliente@exemplo.com',
  nome: 'Fulano de Teste',
  plano: PLANOS.fan,
  numeroCarteirinha: 'CDI-2026-0042',
  pdfUrl: 'https://storage.example/carteirinha.pdf',
  linkSaldo: 'https://app.example/saldo/abc',
  linkDescadastro: 'https://app.example/descadastro/xyz',
};

describe('montarHtmlConfirmacao', () => {
  it('inclui plano, preço, aviso de não acúmulo e link de descadastro (LGPD)', () => {
    const html = montarHtmlConfirmacao(params);
    expect(html).toContain('Plano Fan');
    expect(html).toContain('R$');
    expect(html).toContain('não acumulam');
    expect(html).toContain('https://app.example/descadastro/xyz');
  });

  // O valor cobrado é mensalidade + repasse da taxa. Anunciar só a mensalidade
  // no e-mail enquanto a fatura vem maior é o caminho mais curto para o cliente
  // achar que foi cobrado errado.
  it('mostra o total cobrado e de onde ele vem', () => {
    const html = montarHtmlConfirmacao(params);
    const v = calcularPrecoComTaxa(params.plano.preco_centavos);
    const emReais = (c: number) => (c / 100).toFixed(2).replace('.', ',');

    expect(html).toContain(emReais(v.total_centavos));
    expect(html).toContain(emReais(v.mensalidade_centavos));
    expect(html).toContain(emReais(v.taxa_centavos));
    expect(html).toContain('taxa de serviço');
  });

  it('lista os benefícios do plano contratado', () => {
    const html = montarHtmlConfirmacao(params);
    expect(html).toContain('2 ingressos por mês');
    expect(html).toContain('5% de desconto na lanchonete');
  });
});

describe('enviarConfirmacaoAssinatura', () => {
  const send = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getBrevo).mockReturnValue({ sendTransacEmail: send } as never);
  });

  it('envia com destinatário, remetente e anexo corretos', async () => {
    await enviarConfirmacaoAssinatura(params);

    expect(send).toHaveBeenCalledOnce();
    const arg = send.mock.calls[0]![0];
    expect(arg.to[0].email).toBeTruthy();
    expect(arg.sender.email).toBeTruthy();
    expect(arg.attachment[0].url).toBe('https://storage.example/carteirinha.pdf');
    expect(arg.subject).toContain('Cine Drive-In');
    expect(arg.htmlContent).toContain('Plano Fan');
  });
});

describe('destinatarioFinal', () => {
  it('usa o override em dev', () => {
    expect(destinatarioFinal('cliente@x.com', 'eu@teste.com', 'development')).toBe('eu@teste.com');
  });
  it('ignora o override em produção', () => {
    expect(destinatarioFinal('cliente@x.com', 'eu@teste.com', 'production')).toBe('cliente@x.com');
  });
  it('usa o e-mail do cliente quando não há override', () => {
    expect(destinatarioFinal('cliente@x.com', undefined, 'development')).toBe('cliente@x.com');
  });
});

describe('montarHtmlAcesso', () => {
  it('inclui plano, saldo, próximo reset e alerta quando resta <= 1', () => {
    const html = montarHtmlAcesso({
      para: 'a@b.com',
      nome: 'Fulano',
      plano: 'Fan',
      dataHora: new Date('2026-07-24T20:00:00-03:00'),
      acessosRestantes: 1,
      dataProximoReset: new Date('2026-08-24T00:00:00-03:00'),
      linkDescadastro: 'https://app.example/descadastro/xyz',
    });
    expect(html).toContain('Plano Fan');
    expect(html).toContain('Acessos restantes');
    expect(html).toContain('Próximo reset');
    expect(html).toContain('Atenção');
    expect(html).toContain('https://app.example/descadastro/xyz');
  });
});

describe('enviarConfirmacaoAcesso', () => {
  const send = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getBrevo).mockReturnValue({ sendTransacEmail: send } as never);
  });

  it('envia com destinatário e assunto corretos', async () => {
    await enviarConfirmacaoAcesso({
      para: 'cliente@x.com',
      nome: 'Fulano',
      plano: 'Fan',
      dataHora: new Date(),
      acessosRestantes: 2,
      dataProximoReset: new Date(),
      linkDescadastro: 'https://d',
    });
    expect(send).toHaveBeenCalledOnce();
    const arg = send.mock.calls[0]![0];
    expect(arg.to[0].email).toBeTruthy();
    expect(arg.subject).toContain('Cine Drive-In');
  });
});
