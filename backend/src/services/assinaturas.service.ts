import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import type { PlanoId } from '../types/models.js';

// Checkout de assinatura do MP no fluxo por plano: o cliente é redirecionado ao
// checkout do preapproval_plan e informa o cartão na própria página do MP.
const SUBSCRIPTION_CHECKOUT_BASE = 'https://www.mercadopago.com.br/subscriptions/checkout';

const PLAN_ID_POR_PLANO: Record<PlanoId, string> = {
  member: env.MERCADO_PAGO_PLAN_MEMBER,
  fan: env.MERCADO_PAGO_PLAN_FAN,
  lover: env.MERCADO_PAGO_PLAN_LOVER,
  drive: env.MERCADO_PAGO_PLAN_DRIVE,
};

export interface CheckoutInput {
  plano: PlanoId;
  email: string;
}

export interface CheckoutResult {
  checkout_url: string;
  preapproval_plan_id: string;
}

// Checkout fino: nenhuma escrita no Firestore e nenhuma chamada de API aqui.
// O webhook cria cliente/assinatura/carteirinha após a autorização do pagamento,
// identificando o plano pelo preapproval_plan_id e o cliente pelo payer_email (§5.1).
export function criarCheckout(input: CheckoutInput): CheckoutResult {
  const preapprovalPlanId = PLAN_ID_POR_PLANO[input.plano];

  logger.info({ plano: input.plano, email: input.email }, 'Checkout iniciado');

  return {
    checkout_url: `${SUBSCRIPTION_CHECKOUT_BASE}?preapproval_plan_id=${preapprovalPlanId}`,
    preapproval_plan_id: preapprovalPlanId,
  };
}
