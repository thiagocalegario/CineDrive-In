import { z } from 'zod';

const DATA = /^\d{4}-\d{2}-\d{2}$/;

// Filtros do histórico (§8). Tudo opcional: sem período, o service assume os
// últimos 7 dias. A data é comparada como string no Firestore, então o formato
// precisa ser exatamente AAAA-MM-DD — uma data fora do padrão não erraria, só
// devolveria resultado errado em silêncio.
export const historicoQuerySchema = z
  .object({
    inicio: z.string().regex(DATA, 'Use o formato AAAA-MM-DD').optional(),
    fim: z.string().regex(DATA, 'Use o formato AAAA-MM-DD').optional(),
    plano: z.enum(['member', 'fan', 'lover', 'drive']).optional(),
    status: z.enum(['autorizado', 'bloqueado']).optional(),
  })
  .refine((q) => !q.inicio || !q.fim || q.inicio <= q.fim, {
    message: 'O início do período não pode ser depois do fim',
    path: ['inicio'],
  });

export type HistoricoQuery = z.infer<typeof historicoQuerySchema>;
