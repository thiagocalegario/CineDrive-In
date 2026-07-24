import { describe, it, expect } from 'vitest';
import {
  gerarCodigoNumerico,
  formatarNumeroCarteirinha,
} from '../src/services/carteirinha-codigos.js';

describe('gerarCodigoNumerico', () => {
  it('gera sempre 8 dígitos', () => {
    for (let i = 0; i < 30; i++) {
      expect(gerarCodigoNumerico()).toMatch(/^\d{8}$/);
    }
  });
});

describe('formatarNumeroCarteirinha', () => {
  it('formata como CDI-<ano>-<sequencial com 4 dígitos>', () => {
    expect(formatarNumeroCarteirinha(2026, 42)).toBe('CDI-2026-0042');
    expect(formatarNumeroCarteirinha(2026, 1)).toBe('CDI-2026-0001');
    expect(formatarNumeroCarteirinha(2027, 12345)).toBe('CDI-2027-12345');
  });
});
