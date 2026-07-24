import { createHmac, timingSafeEqual } from 'node:crypto';

export interface AssinaturaWebhookParams {
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string | undefined;
  secret: string;
}

// Valida o header x-signature do Mercado Pago (§12).
// Header: "ts=<timestamp>,v1=<hash>". Manifesto assinado:
//   id:<data.id em minúsculo>;request-id:<x-request-id>;ts:<ts>;
// HMAC-SHA256 do manifesto com o webhook secret deve bater com v1.
export function validarAssinaturaWebhook(params: AssinaturaWebhookParams): boolean {
  const { xSignature, xRequestId, dataId, secret } = params;
  if (!xSignature) return false;

  const partes = Object.fromEntries(
    xSignature.split(',').map((kv) => {
      const [k, ...v] = kv.split('=');
      return [k?.trim(), v.join('=').trim()];
    }),
  );
  const ts = partes['ts'];
  const v1 = partes['v1'];
  if (!ts || !v1) return false;

  let manifesto = '';
  if (dataId) manifesto += `id:${dataId.toLowerCase()};`;
  if (xRequestId) manifesto += `request-id:${xRequestId};`;
  manifesto += `ts:${ts};`;

  const esperado = createHmac('sha256', secret).update(manifesto).digest('hex');

  const a = Buffer.from(esperado, 'utf8');
  const b = Buffer.from(v1, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
