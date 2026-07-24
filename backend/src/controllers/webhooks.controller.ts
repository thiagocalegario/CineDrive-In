import { asyncHandler } from '../middleware/async-handler.js';
import { UnauthorizedError, ValidationError } from '../errors/index.js';
import { env } from '../config/env.js';
import { validarAssinaturaWebhook } from '../services/webhook-signature.js';
import { webhookNotificacaoSchema } from '../schemas/webhook.schema.js';
import * as webhookService from '../services/webhook.service.js';

export const receberWebhook = asyncHandler(async (req, res) => {
  const dataId =
    (typeof req.query['data.id'] === 'string' ? req.query['data.id'] : undefined) ??
    (req.body?.data?.id != null ? String(req.body.data.id) : undefined);

  // Valida a assinatura antes de qualquer processamento (§12).
  const valido = validarAssinaturaWebhook({
    xSignature: req.header('x-signature'),
    xRequestId: req.header('x-request-id'),
    dataId,
    secret: env.MERCADO_PAGO_WEBHOOK_SECRET,
  });
  if (!valido) {
    throw new UnauthorizedError('Assinatura do webhook inválida');
  }

  const parsed = webhookNotificacaoSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ValidationError('Notificação inválida', parsed.error.flatten());
  }

  const resultado = await webhookService.processarNotificacao(parsed.data);
  // Sempre 200 quando processado/ignorado/duplicado para o MP parar de reenviar.
  res.status(200).json({ received: true, resultado });
});
