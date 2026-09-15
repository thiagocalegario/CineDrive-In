import type { AssinaturaStatus } from '../types/models.js';

// Tradução do status do preapproval do Mercado Pago para o nosso domínio.
// A API responde `cancelled` (dois L) — a grafia `canceled` só vale no PUT
// que cancela a assinatura, e não aparece em resposta.
const MAPA: Record<string, AssinaturaStatus> = {
  authorized: 'ativa',
  cancelled: 'cancelada',
  paused: 'pausada',
  pending: 'pendente',
};

export const STATUS_MP_CONHECIDOS: ReadonlySet<string> = new Set(Object.keys(MAPA));

// Status desconhecido vira `pendente`, que bloqueia o acesso: se o Mercado Pago
// criar um estado novo, falhamos fechado em vez de liberar entrada indevida.
export function mapearStatusMP(statusMP: string): AssinaturaStatus {
  return MAPA[statusMP] ?? 'pendente';
}
