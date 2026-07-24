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
    const d = decidirAcesso({ carteirinhaAtiva: true, assinatura: assin({ status: 'cancelada' }), ultimoAcesso: null, agora });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/assinatura/i);
  });

  it('bloqueia assinatura vencida', () => {
    const d = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin({ data_vencimento: new Date('2026-07-01T00:00:00-03:00') }),
      ultimoAcesso: null,
      agora,
    });
    expect(d.autorizado).toBe(false);
    expect(d.motivo_bloqueio).toMatch(/vencida/i);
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

  it('marca duplicado_hoje sem bloquear', () => {
    const dup = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin(),
      ultimoAcesso: new Date('2026-07-23T10:00:00-03:00'),
      agora,
    });
    expect(dup.autorizado).toBe(true);
    expect(dup.duplicado_hoje).toBe(true);

    const naoDup = decidirAcesso({
      carteirinhaAtiva: true,
      assinatura: assin(),
      ultimoAcesso: new Date('2026-07-22T23:00:00-03:00'),
      agora,
    });
    expect(naoDup.duplicado_hoje).toBe(false);
  });
});
