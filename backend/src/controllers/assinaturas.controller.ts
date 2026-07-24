import type { RequestHandler } from 'express';
import { NotImplementedError, ValidationError } from '../errors/index.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { checkoutSchema } from '../schemas/checkout.schema.js';
import * as assinaturasService from '../services/assinaturas.service.js';

export const criarCheckout = asyncHandler(async (req, res) => {
  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ValidationError('Dados de checkout inválidos', parsed.error.flatten());
  }

  const result = assinaturasService.criarCheckout(parsed.data);
  res.status(201).json(result);
});

export const consultarSaldo: RequestHandler = () => {
  throw new NotImplementedError('GET /api/assinaturas/:id/saldo ainda não implementado');
};
