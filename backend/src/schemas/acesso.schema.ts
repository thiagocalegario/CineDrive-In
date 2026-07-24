import { z } from 'zod';

// Código lido do QR (UUID) ou digitado (código numérico de 8 dígitos).
export const validarAcessoSchema = z.object({
  codigo: z.string().trim().min(1, 'Código obrigatório'),
});

export type ValidarAcessoBody = z.infer<typeof validarAcessoSchema>;
