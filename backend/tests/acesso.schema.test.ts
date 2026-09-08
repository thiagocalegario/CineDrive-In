import { describe, it, expect } from 'vitest';
import { validarAcessoSchema } from '../src/schemas/acesso.schema.js';

describe('validarAcessoSchema', () => {
  it('aceita o código sozinho (planos de 1 pessoa por acesso)', () => {
    const r = validarAcessoSchema.safeParse({ codigo: 'CDI-123' });
    expect(r.success).toBe(true);
    expect(r.success && r.data.pessoas).toBeUndefined();
  });

  it('aceita quantas pessoas o operador informou', () => {
    const r = validarAcessoSchema.safeParse({ codigo: 'CDI-123', pessoas: 3 });
    expect(r.success && r.data.pessoas).toBe(3);
  });

  it.each([['zero', 0], ['negativo', -1], ['fracionário', 2.5], ['texto', 'duas']])(
    'rejeita pessoas %s',
    (_caso, pessoas) => {
      const r = validarAcessoSchema.safeParse({ codigo: 'CDI-123', pessoas });
      expect(r.success).toBe(false);
    },
  );
});
