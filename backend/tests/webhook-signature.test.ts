import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { validarAssinaturaWebhook } from '../src/services/webhook-signature.js';

const secret = 'meu-secret-de-teste';

// Recria a assinatura como o Mercado Pago faz:
// manifesto = "id:<dataId minúsculo>;request-id:<reqId>;ts:<ts>;" -> HMAC-SHA256.
function assinar(dataId: string, requestId: string, ts: string): string {
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

describe('validarAssinaturaWebhook', () => {
  it('aceita uma assinatura correta', () => {
    const ts = '1700000000';
    const sig = assinar('6666AED0', 'req-1', ts);
    expect(
      validarAssinaturaWebhook({ xSignature: sig, xRequestId: 'req-1', dataId: '6666AED0', secret }),
    ).toBe(true);
  });

  it('rejeita assinatura adulterada', () => {
    const sig = assinar('abc123', 'req-1', '1700000000');
    const adulterada = sig.replace(/v1=.*/, 'v1=deadbeefdeadbeef');
    expect(
      validarAssinaturaWebhook({
        xSignature: adulterada,
        xRequestId: 'req-1',
        dataId: 'abc123',
        secret,
      }),
    ).toBe(false);
  });

  it('rejeita quando falta o header', () => {
    expect(
      validarAssinaturaWebhook({ xSignature: undefined, xRequestId: 'r', dataId: 'x', secret }),
    ).toBe(false);
  });
});
