import { z } from 'zod';

// Código lido do QR (UUID) ou digitado (código numérico de 8 dígitos).
export const validarAcessoSchema = z.object({
  codigo: z.string().trim().min(1, 'Código obrigatório'),
  // Quantas pessoas entraram — informado pelo operador nos planos por veículo
  // (DRIVE). Ausente = o acesso cobre o teto do plano (§3).
  pessoas: z.number().int().positive().optional(),
  // O operador confirmou a segunda entrada do dia. Fica registrado no acesso
  // para a exceção ser auditável.
  permitir_duplicado: z.boolean().optional(),
});

export type ValidarAcessoBody = z.infer<typeof validarAcessoSchema>;
