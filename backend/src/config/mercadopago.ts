import { MercadoPagoConfig } from 'mercadopago';
import { env } from './env.js';

// Lazy-init do cliente do Mercado Pago (§7 — usar o SDK, não Axios cru).
let client: MercadoPagoConfig | undefined;

export function getMercadoPago(): MercadoPagoConfig {
  if (!client) {
    client = new MercadoPagoConfig({
      accessToken: env.MERCADO_PAGO_ACCESS_TOKEN,
    });
  }
  return client;
}
