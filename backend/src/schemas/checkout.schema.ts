import { z } from 'zod';

// Valida a entrada do checkout (§11 — validar toda entrada).
export const checkoutSchema = z.object({
  plano: z.enum(['individual', 'casal', 'familia']),
  email: z.string().email(),
});

export type CheckoutBody = z.infer<typeof checkoutSchema>;
