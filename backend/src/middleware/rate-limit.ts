import rateLimit from 'express-rate-limit';

// Rate limit nos pontos sensíveis (§7/§11). Valores conservadores para os testes;
// ajustar quando os fluxos reais entrarem.

// Checkout público — evita abuso na criação de preapprovals.
export const checkoutLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

// Webhook do Mercado Pago — alto o suficiente para reenvios legítimos.
export const webhookLimiter = rateLimit({
  windowMs: 60_000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
});

// Validação de acesso no cinema — protege o endpoint de débito.
export const accessValidationLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});
