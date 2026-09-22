import { vi, describe, it, expect, beforeEach } from 'vitest';

// Mocks das dependências externas: assinatura, Mercado Pago e Firestore.
vi.mock('../src/services/webhook-signature.js', () => ({
  validarAssinaturaWebhook: vi.fn(() => true),
}));
vi.mock('../src/services/mercadopago.service.js', () => ({
  buscarPreapproval: vi.fn(),
  buscarAuthorizedPayment: vi.fn(),
  buscarPagamento: vi.fn(),
}));
vi.mock('../src/services/webhooks.repo.js', () => ({
  jaProcessado: vi.fn(),
  registrar: vi.fn(),
}));
vi.mock('../src/services/clientes.repo.js', () => ({
  upsertPorPayerId: vi.fn(),
  buscarPorId: vi.fn(),
}));
vi.mock('../src/services/assinaturas.repo.js', () => ({
  criarSeNaoExiste: vi.fn(),
  buscarPorId: vi.fn(),
  atualizarCicloDeVida: vi.fn(),
}));
vi.mock('../src/services/carteirinha.service.js', () => ({
  gerar: vi.fn(),
}));
vi.mock('../src/services/confirmacao.service.js', () => ({
  enviarSePrimeira: vi.fn(),
}));
vi.mock('../src/services/email.service.js', () => ({
  enviarAvisoPausa: vi.fn(),
  enviarAvisoCancelamento: vi.fn(),
  enviarAvisoReativacao: vi.fn(),
  enviarAvisoRenovacao: vi.fn(),
}));

import request from 'supertest';
import { createApp } from '../src/app.js';
import { logger } from '../src/config/logger.js';
import { validarAssinaturaWebhook } from '../src/services/webhook-signature.js';
import {
  buscarPreapproval,
  buscarAuthorizedPayment,
  buscarPagamento,
} from '../src/services/mercadopago.service.js';
import * as webhooksRepo from '../src/services/webhooks.repo.js';
import * as clientesRepo from '../src/services/clientes.repo.js';
import * as assinaturasRepo from '../src/services/assinaturas.repo.js';
import * as carteirinhaService from '../src/services/carteirinha.service.js';
import * as confirmacaoService from '../src/services/confirmacao.service.js';
import * as emailService from '../src/services/email.service.js';

const app = createApp();

const notif = { id: 'evt-1', type: 'subscription_preapproval', data: { id: 'pa-1' } };

// Datas relativas ao relógio real. O serviço descarta next_payment_date fora de
// uma faixa sã (1 ano atrás a 5 anos à frente), então uma data fixa faria a
// suíte quebrar sozinha quando o calendário a ultrapassasse.
const DIA_MS = 24 * 60 * 60 * 1000;
function emDias(dias: number): Date {
  return new Date(Date.now() + dias * DIA_MS);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(validarAssinaturaWebhook).mockReturnValue(true);
  vi.mocked(webhooksRepo.jaProcessado).mockResolvedValue(false);
  vi.mocked(webhooksRepo.registrar).mockResolvedValue();
  vi.mocked(buscarPreapproval).mockResolvedValue({
    id: 'pa-1',
    status: 'authorized',
    preapproval_plan_id: 'plan_fan_test',
    payer_id: 3563024306,
    payer_first_name: 'Test',
    payer_last_name: 'User',
  });
  vi.mocked(clientesRepo.upsertPorPayerId).mockResolvedValue({ id: 'cliente-123' });
  vi.mocked(assinaturasRepo.criarSeNaoExiste).mockResolvedValue(true);
  vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(null);
  vi.mocked(assinaturasRepo.atualizarCicloDeVida).mockResolvedValue();
  vi.mocked(carteirinhaService.gerar).mockResolvedValue(null);
  vi.mocked(confirmacaoService.enviarSePrimeira).mockResolvedValue();
  vi.mocked(emailService.enviarAvisoPausa).mockResolvedValue();
  vi.mocked(emailService.enviarAvisoCancelamento).mockResolvedValue();
  vi.mocked(emailService.enviarAvisoReativacao).mockResolvedValue();
  vi.mocked(emailService.enviarAvisoRenovacao).mockResolvedValue();
});

describe('POST /api/webhooks/mercadopago', () => {
  it('rejeita assinatura inválida com 401 e não busca no MP', async () => {
    vi.mocked(validarAssinaturaWebhook).mockReturnValue(false);
    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);
    expect(res.status).toBe(401);
    expect(buscarPreapproval).not.toHaveBeenCalled();
  });

  it('é idempotente: evento já processado responde 200 sem recriar', async () => {
    vi.mocked(webhooksRepo.jaProcessado).mockResolvedValue(true);
    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);
    expect(res.status).toBe(200);
    expect(assinaturasRepo.criarSeNaoExiste).not.toHaveBeenCalled();
  });

  it('ignora tipos que não são de assinatura (200)', async () => {
    const res = await request(app)
      .post('/api/webhooks/mercadopago')
      .send({ id: 'evt-2', type: 'payment', data: { id: 'x' } });
    expect(res.status).toBe(200);
    expect(assinaturasRepo.criarSeNaoExiste).not.toHaveBeenCalled();
  });

  it('cria cliente e assinatura para preapproval autorizado', async () => {
    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);
    expect(res.status).toBe(200);

    expect(clientesRepo.upsertPorPayerId).toHaveBeenCalledWith(
      expect.objectContaining({ mp_payer_id: 3563024306, nome: 'Test User' }),
    );
    expect(assinaturasRepo.criarSeNaoExiste).toHaveBeenCalledWith(
      expect.objectContaining({
        plano: 'fan',
        acessos_disponiveis: 2,
        acessos_originais: 2,
        pessoas_por_acesso: 1,
        status: 'ativa',
        preapproval_id: 'pa-1',
        id_cliente: 'cliente-123',
      }),
    );
    expect(webhooksRepo.registrar).toHaveBeenCalledWith(
      expect.objectContaining({ resultado: 'sucesso' }),
    );
    expect(carteirinhaService.gerar).toHaveBeenCalled();
  });

  // O MP não garante ordem: o evento de pagamento pode chegar ANTES do de
  // assinatura. Nesse caso o cliente já tem e-mail gravado e a confirmação
  // precisa sair aqui — senão o e-mail da contratação nunca é enviado.
  it('envia a confirmação quando o pagamento chegou antes da assinatura', async () => {
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cliente-123',
      nome: 'Test User',
      email: 'comprador@teste.com',
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(confirmacaoService.enviarSePrimeira).toHaveBeenCalledWith(
      'pa-1',
      'comprador@teste.com',
      'Test User',
    );
  });

  it('não tenta enviar confirmação enquanto o cliente não tem e-mail', async () => {
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cliente-123',
      nome: '',
      email: '',
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(confirmacaoService.enviarSePrimeira).not.toHaveBeenCalled();
  });

  it('não gera carteirinha se a assinatura já existia (200)', async () => {
    vi.mocked(assinaturasRepo.criarSeNaoExiste).mockResolvedValue(false);
    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);
    expect(res.status).toBe(200);
    expect(carteirinhaService.gerar).not.toHaveBeenCalled();
  });

  it('falha ao gerar carteirinha não bloqueia o webhook (200)', async () => {
    vi.mocked(carteirinhaService.gerar).mockRejectedValue(new Error('storage down'));
    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);
    expect(res.status).toBe(200);
    expect(res.body.resultado).toBe('sucesso');
  });

  it('ignora preapproval não autorizado (pending)', async () => {
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'pending',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 1,
    });
    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);
    expect(res.status).toBe(200);
    expect(assinaturasRepo.criarSeNaoExiste).not.toHaveBeenCalled();
  });

  it('ignora plano desconhecido', async () => {
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plano-que-nao-existe',
      payer_id: 1,
    });
    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);
    expect(res.status).toBe(200);
    expect(assinaturasRepo.criarSeNaoExiste).not.toHaveBeenCalled();
  });

  // Renovação: o MP estende a assinatura e nós copiamos a data dele.
  it('atualiza vencimento e status de assinatura já existente', async () => {
    const proximaCobranca = emDias(30);
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: emDias(-1),
      data_proximo_reset: emDias(-1),
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      next_payment_date: proximaCobranca.toISOString(),
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(res.status).toBe(200);
    expect(assinaturasRepo.criarSeNaoExiste).not.toHaveBeenCalled();
    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
      status: 'ativa',
      data_vencimento: proximaCobranca,
    });
  });

  // next_payment_date é texto vindo de fora. Invalid Date faria o Admin SDK
  // lançar: 500 no webhook, nada gravado em webhooks_recebidos e o MP
  // reenviando o mesmo evento em laço.
  it.each([
    ['não parseável', 'amanhã de manhã'],
    ['absurda (muito no passado)', '1999-01-01T00:00:00Z'],
    ['absurda (muito no futuro)', '3000-01-01T00:00:00Z'],
  ])('descarta next_payment_date %s e preserva o vencimento gravado', async (_caso, bruto) => {
    const avisos = vi.spyOn(logger, 'warn');
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: emDias(10),
      data_proximo_reset: emDias(10),
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      next_payment_date: bruto,
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(res.status).toBe(200);
    expect(res.body.resultado).toBe('sucesso');
    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', { status: 'ativa' });
    expect(avisos).toHaveBeenCalled();
    avisos.mockRestore();
  });

  // Com billing_day fixo, "agora + 1 mês" erra: quem assina dia 28 num plano
  // que cobra dia 10 tem a próxima cobrança em ~12 dias. Essa data é a que
  // governa o acesso se o cliente cancelar no primeiro mês.
  it('usa o next_payment_date do MP como vencimento ao criar a assinatura', async () => {
    const proximaCobranca = emDias(12);
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      payer_first_name: 'Test',
      payer_last_name: 'User',
      next_payment_date: proximaCobranca.toISOString(),
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    const nova = vi.mocked(assinaturasRepo.criarSeNaoExiste).mock.calls[0]![0]!;
    expect(nova.data_vencimento).toEqual(proximaCobranca);
    // O reset de saldo é mensal e independente do calendário de cobrança.
    expect(nova.data_proximo_reset).not.toEqual(proximaCobranca);
    expect(nova.data_proximo_reset.getTime()).toBeGreaterThan(Date.now());
  });

  it('cai no vencimento de 1 mês quando o preapproval não traz data utilizável', async () => {
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      next_payment_date: 'data-que-nao-parseia',
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    const nova = vi.mocked(assinaturasRepo.criarSeNaoExiste).mock.calls[0]![0]!;
    expect(Number.isFinite(nova.data_vencimento.getTime())).toBe(true);
    expect(nova.data_vencimento).toEqual(nova.data_proximo_reset);
    expect(nova.data_vencimento.getTime()).toBeGreaterThan(Date.now());
  });

  it('marca como cancelada quando o MP cancela', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-10-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'cancelled',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    // Sem next_payment_date, a data_vencimento gravada é preservada — é
    // exatamente o período que o cliente pagou e tem direito de usar.
    // O motivo vai como `se_ausente`: quem resolve a corrida com um estorno
    // concorrente é a transação do repositório, não este serviço.
    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
      status: 'cancelada',
      motivo_cancelamento_se_ausente: 'cliente',
    });
  });

  it('marca como pausada quando o MP pausa por falta de pagamento', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-10-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'paused',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
      status: 'pausada',
    });
  });

  it('não cria assinatura quando ela não existe e o status não é autorizado', async () => {
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'cancelled',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(res.body.resultado).toBe('ignorado');
    expect(assinaturasRepo.criarSeNaoExiste).not.toHaveBeenCalled();
    expect(assinaturasRepo.atualizarCicloDeVida).not.toHaveBeenCalled();
  });

  const notifPagamento = {
    id: 'evt-pay',
    type: 'subscription_authorized_payment',
    data: { id: 'ap-1' },
  };

  it('enriquece o cliente (e-mail) e dispara a confirmação no pagamento aprovado (200)', async () => {
    // Assinatura já existente: o pagamento aprovado também sincroniza (renovação),
    // mas não deve recriar a assinatura nem duplicar o registro.
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-10-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
    });
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: 'pay-1',
      status: 'approved',
      preapproval_id: 'pa-1',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3564707082,
      email: 'comprador@testuser.com',
      status: 'approved',
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(res.status).toBe(200);
    expect(clientesRepo.upsertPorPayerId).toHaveBeenCalledWith(
      expect.objectContaining({ mp_payer_id: 3564707082, email: 'comprador@testuser.com' }),
    );
    expect(confirmacaoService.enviarSePrimeira).toHaveBeenCalledWith(
      'pa-1',
      'comprador@testuser.com',
      '',
    );
    expect(assinaturasRepo.criarSeNaoExiste).not.toHaveBeenCalled();
  });

  it('ignora pagamento não aprovado', async () => {
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({ payment_id: 'pay-1', status: 'rejected' });
    vi.mocked(buscarPagamento).mockResolvedValue({ payer_id: 1, status: 'rejected' });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(res.status).toBe(200);
    expect(clientesRepo.upsertPorPayerId).not.toHaveBeenCalled();
  });

  // Não há garantia de que o MP emita o evento de preapproval a cada
  // renovação — o de pagamento também sincroniza, e quem chegar depois
  // reescreve o mesmo estado.
  it('sincroniza a assinatura no pagamento aprovado', async () => {
    const proximaCobranca = emDias(60);
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: '999',
      status: 'approved',
      preapproval_id: 'pa-1',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3563024306,
      email: 'comprador@teste.com',
      nome: 'Test User',
      status: 'approved',
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      next_payment_date: proximaCobranca.toISOString(),
    });
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      id: 'pa-1',
      plano: 'fan',
      id_cliente: 'cliente-123',
      status: 'ativa',
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: new Date('2026-10-14T00:00:00Z'),
      data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
    });

    await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
      status: 'ativa',
      data_vencimento: proximaCobranca,
    });
  });

  it.each([['refunded', 'estorno'], ['charged_back', 'chargeback']])(
    'encerra o período pago quando o pagamento é %s',
    async (statusPagamento, motivoEsperado) => {
      vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
        id: 'pa-1',
        plano: 'fan',
        id_cliente: 'cliente-123',
        status: 'ativa',
        acessos_disponiveis: 2,
        pessoas_por_acesso: 1,
        data_vencimento: new Date('2026-10-14T00:00:00Z'),
        data_proximo_reset: new Date('2026-10-14T00:00:00Z'),
      });
      vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
        payment_id: '999',
        status: statusPagamento,
        preapproval_id: 'pa-1',
      });
      vi.mocked(buscarPagamento).mockResolvedValue({
        payer_id: 3563024306,
        email: 'comprador@teste.com',
        nome: 'Test User',
        status: statusPagamento,
      });

      const res = await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

      expect(res.status).toBe(200);
      expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalledWith('pa-1', {
        status: 'cancelada',
        motivo_cancelamento: motivoEsperado,
      });
    },
  );

  // Webhook perdido: o preapproval nunca foi gravado. atualizarCicloDeVida
  // (set com merge) criaria um documento incompleto — sem plano, id_cliente
  // ou saldo — que entraria no dashboard corrompido. Deve ignorar, não gravar.
  it('ignora devolução (estorno/chargeback) quando a assinatura não existe', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(null);
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: '999',
      status: 'refunded',
      preapproval_id: 'pa-inexistente',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3563024306,
      email: 'comprador@teste.com',
      nome: 'Test User',
      status: 'refunded',
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(res.status).toBe(200);
    expect(res.body.resultado).toBe('ignorado');
    expect(assinaturasRepo.atualizarCicloDeVida).not.toHaveBeenCalled();
  });

  // Sem preapproval_id o estorno cairia calado no ramo genérico de "pagamento
  // não aprovado" e o cliente seguiria entrando com o dinheiro devolvido.
  it('avisa quando a devolução chega sem preapproval_id', async () => {
    const avisos = vi.spyOn(logger, 'warn');
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: '999',
      status: 'charged_back',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3563024306,
      email: 'comprador@teste.com',
      status: 'charged_back',
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(res.status).toBe(200);
    expect(avisos).toHaveBeenCalledWith(
      expect.objectContaining({ motivo: 'chargeback' }),
      expect.stringMatching(/sem preapproval_id/i),
    );
    expect(assinaturasRepo.atualizarCicloDeVida).not.toHaveBeenCalled();
    avisos.mockRestore();
  });

  it('não envia e-mail de confirmação em pagamento estornado', async () => {
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: '999',
      status: 'refunded',
      preapproval_id: 'pa-1',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3563024306,
      email: 'comprador@teste.com',
      nome: 'Test User',
      status: 'refunded',
    });

    await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(confirmacaoService.enviarSePrimeira).not.toHaveBeenCalled();
  });

  // Efeito colateral desejável: se o pagamento chegar antes do evento de
  // assinatura, sincronizarAssinatura não encontra a assinatura e a cria a
  // partir daqui. O evento de assinatura que chegar depois não duplica nada,
  // pois criarSeNaoExiste é idempotente pelo id do documento.
  it('cria a assinatura a partir do pagamento quando o evento de assinatura ainda não chegou', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(null);
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: '999',
      status: 'approved',
      preapproval_id: 'pa-1',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3563024306,
      email: 'comprador@teste.com',
      nome: 'Test User',
      status: 'approved',
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      payer_first_name: 'Test',
      payer_last_name: 'User',
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(res.status).toBe(200);
    expect(assinaturasRepo.criarSeNaoExiste).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'pa-1',
        preapproval_id: 'pa-1',
        plano: 'fan',
        status: 'ativa',
      }),
    );
  });

  // --- Avisos por mudança de estado ---
  // O gatilho é a TRANSIÇÃO, não o estado: sincronizarAssinatura regrava o
  // mesmo status a cada notificação, e o MP reenvia. Disparar por estado
  // encheria a caixa do cliente com o mesmo aviso.
  // A data é fixada uma vez: duas chamadas a emDias() devolvem instantes
  // diferentes por milissegundos, e a asserção compara Date por igualdade.
  const fimDoPeriodo = emDias(20);

  function assinaturaExistente(status: string) {
    return {
      id: 'pa-1',
      plano: 'fan' as const,
      id_cliente: 'cliente-123',
      status,
      acessos_disponiveis: 2,
      pessoas_por_acesso: 1,
      data_vencimento: fimDoPeriodo,
      data_proximo_reset: fimDoPeriodo,
    };
  }

  it('avisa o cliente quando a assinatura passa a pausada', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(assinaturaExistente('ativa'));
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cliente-123',
      nome: 'Fulano',
      email: 'cliente@teste.com',
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'paused',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(emailService.enviarAvisoPausa).toHaveBeenCalledWith(
      expect.objectContaining({ para: 'cliente@teste.com', nome: 'Fulano' }),
    );
  });

  it('não reenvia o aviso quando o MP repete o mesmo status', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(assinaturaExistente('pausada'));
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cliente-123',
      nome: 'Fulano',
      email: 'cliente@teste.com',
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'paused',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(emailService.enviarAvisoPausa).not.toHaveBeenCalled();
  });

  it('avisa o cliente quando a assinatura é cancelada, com a data final', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(assinaturaExistente('ativa'));
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cliente-123',
      nome: 'Fulano',
      email: 'cliente@teste.com',
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'cancelled',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(emailService.enviarAvisoCancelamento).toHaveBeenCalledWith(
      expect.objectContaining({
        para: 'cliente@teste.com',
        validoAte: fimDoPeriodo,
      }),
    );
  });

  it('falha de e-mail não derruba a sincronização', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(assinaturaExistente('ativa'));
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cliente-123',
      nome: 'Fulano',
      email: 'cliente@teste.com',
    });
    vi.mocked(emailService.enviarAvisoPausa).mockRejectedValue(new Error('brevo fora do ar'));
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'paused',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    const res = await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(res.status).toBe(200);
    expect(res.body.resultado).toBe('sucesso');
    expect(assinaturasRepo.atualizarCicloDeVida).toHaveBeenCalled();
  });

  // Fecha o ciclo que o e-mail de suspensão abriu: ele prometeu que os
  // ingressos voltam ao atualizar o cartão, e este confirma que voltaram.
  it('avisa o cliente quando a assinatura sai da pausa', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(assinaturaExistente('pausada'));
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cliente-123',
      nome: 'Fulano',
      email: 'cliente@teste.com',
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      next_payment_date: emDias(30).toISOString(),
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(emailService.enviarAvisoReativacao).toHaveBeenCalledWith(
      expect.objectContaining({ para: 'cliente@teste.com', acessos: 2 }),
    );
  });

  it('não avisa reativação quando a assinatura já estava ativa', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(assinaturaExistente('ativa'));
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cliente-123',
      nome: 'Fulano',
      email: 'cliente@teste.com',
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'authorized',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
      next_payment_date: emDias(30).toISOString(),
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(emailService.enviarAvisoReativacao).not.toHaveBeenCalled();
  });

  // Na primeira compra quem avisa é o e-mail de contratação, com o PDF. Da
  // segunda cobrança em diante, este confirma que os ingressos do mês chegaram.
  it('avisa a renovação quando o pagamento é aprovado numa assinatura já confirmada', async () => {
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: '999',
      status: 'approved',
      preapproval_id: 'pa-1',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3563024306,
      email: 'cliente@teste.com',
      nome: 'Fulano',
      status: 'approved',
    });
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      ...assinaturaExistente('ativa'),
      email_confirmacao_enviado: true,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(emailService.enviarAvisoRenovacao).toHaveBeenCalledWith(
      expect.objectContaining({ para: 'cliente@teste.com', acessos: 2 }),
    );
  });

  it('não avisa renovação na primeira cobrança da assinatura', async () => {
    vi.mocked(buscarAuthorizedPayment).mockResolvedValue({
      payment_id: '999',
      status: 'approved',
      preapproval_id: 'pa-1',
    });
    vi.mocked(buscarPagamento).mockResolvedValue({
      payer_id: 3563024306,
      email: 'cliente@teste.com',
      nome: 'Fulano',
      status: 'approved',
    });
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue({
      ...assinaturaExistente('ativa'),
      email_confirmacao_enviado: false,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notifPagamento);

    expect(emailService.enviarAvisoRenovacao).not.toHaveBeenCalled();
  });

  it('não tenta avisar cliente sem e-mail', async () => {
    vi.mocked(assinaturasRepo.buscarPorId).mockResolvedValue(assinaturaExistente('ativa'));
    vi.mocked(clientesRepo.buscarPorId).mockResolvedValue({
      id: 'cliente-123',
      nome: '',
      email: '',
    });
    vi.mocked(buscarPreapproval).mockResolvedValue({
      id: 'pa-1',
      status: 'paused',
      preapproval_plan_id: 'plan_fan_test',
      payer_id: 3563024306,
    });

    await request(app).post('/api/webhooks/mercadopago').send(notif);

    expect(emailService.enviarAvisoPausa).not.toHaveBeenCalled();
  });
});
