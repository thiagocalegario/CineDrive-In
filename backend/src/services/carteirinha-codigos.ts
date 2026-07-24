import { randomInt } from 'node:crypto';

// Código numérico de 8 dígitos — fallback quando o QR falha (§4/§6).
export function gerarCodigoNumerico(): string {
  return String(randomInt(0, 100_000_000)).padStart(8, '0');
}

// Identificador visual da carteirinha, ex.: CDI-2026-0042 (§4).
export function formatarNumeroCarteirinha(ano: number, seq: number): string {
  return `CDI-${ano}-${String(seq).padStart(4, '0')}`;
}
