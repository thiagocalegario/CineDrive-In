import { Router } from 'express';
import { receberWebhook } from '../controllers/webhooks.controller.js';
import { webhookLimiter } from '../middleware/rate-limit.js';

export const webhooksRoutes = Router();

// Autenticado pela assinatura do Mercado Pago (x-signature), não por operador.
webhooksRoutes.post('/webhooks/mercadopago', webhookLimiter, receberWebhook);
