import { describe, it, expect } from 'vitest';
import { mapearStatusMP, STATUS_MP_CONHECIDOS } from '../src/services/assinatura-status.js';

describe('mapearStatusMP', () => {
  it.each([
    ['authorized', 'ativa'],
    ['cancelled', 'cancelada'],
    ['paused', 'pausada'],
    ['pending', 'pendente'],
  ])('traduz %s do Mercado Pago em %s', (mp, nosso) => {
    expect(mapearStatusMP(mp)).toBe(nosso);
  });

  // Se o MP criar um status novo, o seguro é bloquear o acesso — nunca liberar.
  it('trata status desconhecido como pendente', () => {
    expect(mapearStatusMP('status_que_o_mp_inventou')).toBe('pendente');
    expect(mapearStatusMP('')).toBe('pendente');
  });

  it('reconhece exatamente os quatro status documentados', () => {
    expect([...STATUS_MP_CONHECIDOS].sort()).toEqual([
      'authorized',
      'cancelled',
      'paused',
      'pending',
    ]);
  });

  it('usa a grafia que a API devolve (cancelled, dois L)', () => {
    expect(STATUS_MP_CONHECIDOS.has('cancelled')).toBe(true);
    expect(STATUS_MP_CONHECIDOS.has('canceled')).toBe(false);
  });
});
