import { describe, it, expect } from 'vitest';
import { deveAvisarAcessosEsgotados } from '../src/services/acessos.service.js';

// O aviso sai quando a ÚLTIMA entrada do mês é usada — é o momento em que o
// cliente ainda consegue planejar. Avisar quando ele já foi barrado no portão
// chega tarde demais.
describe('deveAvisarAcessosEsgotados', () => {
  it('avisa quando a entrada autorizada zera o saldo', () => {
    expect(deveAvisarAcessosEsgotados({ autorizado: true, acessosRestantes: 0 })).toBe(true);
  });

  it('não avisa quando ainda sobra ingresso', () => {
    expect(deveAvisarAcessosEsgotados({ autorizado: true, acessosRestantes: 1 })).toBe(false);
  });

  it('não avisa em acesso bloqueado, mesmo com saldo zero', () => {
    expect(deveAvisarAcessosEsgotados({ autorizado: false, acessosRestantes: 0 })).toBe(false);
  });
});
