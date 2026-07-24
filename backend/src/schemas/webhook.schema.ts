import { z } from 'zod';

// Notificação do Mercado Pago. O corpo é enxuto (tipo + id do recurso);
// campos extras são preservados (passthrough) para registro/auditoria.
export const webhookNotificacaoSchema = z
  .object({
    id: z.union([z.string(), z.number()]).optional(),
    type: z.string().optional(),
    topic: z.string().optional(),
    action: z.string().optional(),
    data: z.object({ id: z.union([z.string(), z.number()]) }).optional(),
  })
  .passthrough();

export type WebhookNotificacao = z.infer<typeof webhookNotificacaoSchema>;
