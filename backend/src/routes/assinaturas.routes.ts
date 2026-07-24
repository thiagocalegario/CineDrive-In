import { Router } from 'express';
import { criarCheckout, consultarSaldo } from '../controllers/assinaturas.controller.js';
import { checkoutLimiter } from '../middleware/rate-limit.js';

export const assinaturasRoutes = Router();

// Pública, rate-limited (§8).
assinaturasRoutes.post('/assinaturas/checkout', checkoutLimiter, criarCheckout);

// Consulta do cliente via token do link (§8) — a validação do token entra depois.
assinaturasRoutes.get('/assinaturas/:id/saldo', consultarSaldo);
