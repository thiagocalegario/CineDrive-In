import { describe, it, expect } from 'vitest';
import { camposFrequencia, resumirFrequencia } from '../src/services/frequencia.js';

describe('camposFrequencia', () => {
  it('extrai data, dia da semana e hora no fuso de São Paulo', () => {
    // Sexta-feira, 24/07/2026 23:30 em São Paulo
    const d = new Date('2026-07-24T23:30:00-03:00');
    const f = camposFrequencia(d);
    expect(f.data).toBe('2026-07-24');
    expect(f.hora).toBe(23);
    expect(f.dia_semana).toBe(5); // 0=domingo ... 5=sexta
  });

  it('respeita o fuso ao virar o dia (UTC vs São Paulo)', () => {
    // 25/07 01:00 UTC == 24/07 22:00 em São Paulo
    const d = new Date('2026-07-25T01:00:00Z');
    const f = camposFrequencia(d);
    expect(f.data).toBe('2026-07-24');
    expect(f.hora).toBe(22);
  });
});

describe('resumirFrequencia', () => {
  const acessos = [
    { data_hora: new Date('2026-07-20T20:00:00-03:00'), status: 'autorizado', duplicado_hoje: false },
    { data_hora: new Date('2026-07-22T21:00:00-03:00'), status: 'bloqueado', duplicado_hoje: true },
    { data_hora: new Date('2026-07-24T19:00:00-03:00'), status: 'autorizado', duplicado_hoje: false },
  ];

  it('conta total, autorizados e bloqueados', () => {
    const r = resumirFrequencia(acessos);
    expect(r.total).toBe(3);
    expect(r.autorizados).toBe(2);
    expect(r.bloqueados).toBe(1);
  });

  it('identifica primeiro e último acesso', () => {
    const r = resumirFrequencia(acessos);
    expect(r.primeiro_acesso?.toISOString()).toBe(new Date('2026-07-20T20:00:00-03:00').toISOString());
    expect(r.ultimo_acesso?.toISOString()).toBe(new Date('2026-07-24T19:00:00-03:00').toISOString());
  });

  it('devolve os últimos N em ordem decrescente', () => {
    const r = resumirFrequencia(acessos, 2);
    expect(r.ultimos).toHaveLength(2);
    expect(r.ultimos[0]!.data_hora.toISOString()).toBe(new Date('2026-07-24T19:00:00-03:00').toISOString());
    expect(r.ultimos[1]!.data_hora.toISOString()).toBe(new Date('2026-07-22T21:00:00-03:00').toISOString());
  });

  it('lida com lista vazia', () => {
    const r = resumirFrequencia([]);
    expect(r.total).toBe(0);
    expect(r.primeiro_acesso).toBeNull();
    expect(r.ultimo_acesso).toBeNull();
    expect(r.ultimos).toEqual([]);
  });
});
