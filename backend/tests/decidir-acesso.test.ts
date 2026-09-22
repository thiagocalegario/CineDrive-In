import { describe, it, expect } from 'vitest';
import { decidirAcesso, type AssinaturaParaDecisao } from '../src/services/decidir-acesso.js';

const agora = new Date('2026-07-23T15:00:00-03:00');

function assin(over: Partial<AssinaturaParaDecisao> = {}): AssinaturaParaDecisao {
  return {
    status: 'ativa',
    data_vencimento: new Date('2026-08-23T00:00:00-03:00'),
    acessos_disponiveis: 2,
    acessos_originais: 2,
    data_proximo_reset: new Date('2026-08-23T00:00:00-03:00'),
    pessoas_por_acesso: 1,
    ...over,
  };
}

describe('decidirAcesso', () => {
  it('bloqueia carteirinha inativa', () => {
    const d = decidirAcesso({ carteirinhaAtiva: false, assinatura: assin(), ultimoAcesso: null, agora });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/carteirinha/i);
  });

  it('bloqueia sem assinatura ou com status não-ativa', () => {
    expect(decidirAcesso({ carteirinhaAtiva: true, assinatura: null, ultimoAcesso: null, agora }).autorizado).toBe(false);
    const d = decidirAcesso({ carteirinhaAtiva: true, assinatura: assin({ status: 'pausada' }), ultimoAcesso: null, agora });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/pagamento|cart[ãa]o/i);
  });

  // data_vencimento é o instante da próxima cobrança do MP, não o fim de uma
  // carência nossa: entre a cobrança e o webhook — e durante as retentativas,
  // que duram dias com o preapproval ainda `authorized` — a data está no
  // passado e o cliente está em dia. Quem bloqueia inadimplência é `pausada`.
  it('autoriza assinatura ativa mesmo com data de vencimento no passado', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ data_vencimento: new Date('2026-07-01T00:00:00-03:00') }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(true);
  });

  it('bloqueia assinatura cancelada com o período pago já vencido', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({
        status: 'cancelada',
        data_vencimento: new Date('2026-07-01T00:00:00-03:00'),
      }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toBe('Assinatura encerrada');
  });

  it('bloqueia sem acessos (saldo 0, sem reset)', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ acessos_disponiveis: 0 }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/acesso/i);
  });

  it('autoriza e debita 1 acesso quando há saldo', () => {
    const d = decidirAcesso({ carteirinhaAtiva: true, assinatura: assin({ acessos_disponiveis: 2, pessoas_por_acesso: 2 }), ultimoAcesso: null, agora });
    expect(d.autorizado).toBe(true);
    expect(d.pessoas).toBe(2);
    expect(d.saldoFinal).toBe(1);
    expect(d.acessos_restantes_apos).toBe(1);
    expect(d.reset_aplicado).toBe(false);
  });

  // DRIVE cobre um veículo de até 4 pessoas; o operador informa quantas
  // entraram de fato. O débito é sempre de 1 acesso (§3).
  it('assume o teto do plano quando o operador não informa quantas pessoas', () => {
    const d = decidirAcesso({ carteirinhaAtiva: true, assinatura: assin({ pessoas_por_acesso: 4 }), ultimoAcesso: null, agora });
    expect(d.pessoas).toBe(4);
  });

  it('registra quantas pessoas o operador informou', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ pessoas_por_acesso: 4 }),
      ultimoAcesso: null,
      agora,
      pessoasInformadas: 2,
    });
    expect(d.autorizado).toBe(true);
    expect(d.pessoas).toBe(2);
    expect(d.saldoFinal).toBe(1); // debita 1 acesso, não 2
  });

  it('limita ao teto do plano quando informam mais pessoas do que o acesso cobre', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ pessoas_por_acesso: 4 }),
      ultimoAcesso: null,
      agora,
      pessoasInformadas: 7,
    });
    expect(d.pessoas).toBe(4);
  });

  it('registra ao menos uma pessoa quando informam zero ou negativo', () => {
    for (const informado of [0, -3]) {
      const d = decidirAcesso({
        carteirinhaAtiva: true,
        assinatura: assin({ pessoas_por_acesso: 4 }),
        ultimoAcesso: null,
        agora,
        pessoasInformadas: informado,
      });
      expect(d.pessoas).toBe(1);
    }
  });

  it('aplica reset lazy antes de validar (saldo 0 -> repõe originais)', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({
        acessos_disponiveis: 0,
        acessos_originais: 3,
        data_proximo_reset: new Date('2026-07-01T00:00:00-03:00'),
      }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.reset_aplicado).toBe(true);
    expect(d.autorizado).toBe(true);
    expect(d.saldoFinal).toBe(2); // 3 repostos - 1 debitado
    expect(d.data_proximo_reset.getTime()).toBeGreaterThan(agora.getTime());
  });

  // Regra do clube: uma entrada por dia por carteirinha.
  it('bloqueia a segunda entrada no mesmo dia', () => {
    const dup = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin(),
      ultimoAcesso: new Date('2026-07-23T10:00:00-03:00'),
      agora,
    });
    expect(dup.autorizado).toBe(false);
    expect(dup.duplicado_hoje).toBe(true);
    expect(dup.motivo_bloqueio).toMatch(/hoje/i);
  });

  it('não debita acesso quando bloqueia por duplicidade', () => {
    const dup = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ acessos_disponiveis: 2 }),
      ultimoAcesso: new Date('2026-07-23T10:00:00-03:00'),
      agora,
    });
    expect(dup.acessos_restantes_apos).toBe(0);
    expect(dup.pessoas).toBe(0);
  });

  it('autoriza entrada em dia diferente do último acesso', () => {
    const naoDup = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin(),
      ultimoAcesso: new Date('2026-07-22T23:00:00-03:00'),
      agora,
    });
    expect(naoDup.autorizado).toBe(true);
    expect(naoDup.duplicado_hoje).toBe(false);
  });

  // O operador libera a reentrada legítima (o cliente saiu e voltou) ou
  // conserta um escaneamento duplicado, e a exceção fica registrada.
  it('deixa o operador liberar a segunda entrada do dia', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ acessos_disponiveis: 2 }),
      ultimoAcesso: new Date('2026-07-23T10:00:00-03:00'),
      agora,
      permitirDuplicado: true,
    });
    expect(d.autorizado).toBe(true);
    expect(d.duplicado_hoje).toBe(true);
    expect(d.saldoFinal).toBe(1); // a liberação debita normalmente
  });

  it('a liberação do operador não burla as demais regras', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'pausada' }),
      ultimoAcesso: new Date('2026-07-23T10:00:00-03:00'),
      agora,
      permitirDuplicado: true,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/cart[ãa]o/i);
  });

  it('avisa o operador de que o saldo volta quando o cartão for atualizado', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'pausada' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.motivo_bloqueio).toMatch(/ingressos voltam/i);
  });

  // O bug que motivou esta fatia: o cliente paga em dia, o MP estende a
  // assinatura, e ele precisa continuar entrando depois de 30 dias.
  it('autoriza cliente adimplente 40 dias depois da contratação', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({
        data_vencimento: new Date('2026-09-01T00:00:00-03:00'),
        data_proximo_reset: new Date('2026-09-01T00:00:00-03:00'),
      }),
      ultimoAcesso: null,
      agora: new Date('2026-08-25T15:00:00-03:00'),
    });
    expect(d.autorizado).toBe(true);
  });

  // Cancelar interrompe a renovação, não o mês já pago.
  it('autoriza assinatura cancelada dentro do período já pago', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'cancelada' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(true);
  });

  it('bloqueia assinatura cancelada depois do período pago', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({
        status: 'cancelada',
        data_vencimento: new Date('2026-07-01T00:00:00-03:00'),
      }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toBe('Assinatura encerrada');
  });

  // Inadimplência não tem período pago a honrar.
  it('bloqueia assinatura pausada por falta de pagamento', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'pausada' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/cart[ãa]o/i);
  });

  it('bloqueia assinatura pendente de confirmação', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'pendente' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toBe('Assinatura não confirmada');
  });

  // O dinheiro voltou: não há período pago, mesmo com a data no futuro.
  it('bloqueia assinatura estornada ainda dentro do período', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'cancelada', motivo_cancelamento: 'estorno' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/estorno/i);
  });

  // Estorno de cortesia sem cancelar o preapproval: o motivo fica gravado, a
  // renovação seguinte devolve o status para `ativa` e o campo sobrevive ao
  // set(merge). Ler o motivo fora de `cancelada` bloquearia esse cliente
  // pagante para sempre — inclusive em documentos já poluídos.
  it('ignora motivo_cancelamento residual quando a assinatura voltou a ficar ativa', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'ativa', motivo_cancelamento: 'estorno' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(true);
    expect(d.motivo_bloqueio).toBeUndefined();
  });

  it('bloqueia chargeback do mesmo jeito que estorno', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ status: 'cancelada', motivo_cancelamento: 'chargeback' }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/chargeback/i);
  });

  it('não repõe saldo de assinatura bloqueada', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({
        status: 'pausada',
        acessos_disponiveis: 0,
        acessos_originais: 3,
        data_proximo_reset: new Date('2026-07-01T00:00:00-03:00'),
      }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.reset_aplicado).toBe(false);
  });
});
