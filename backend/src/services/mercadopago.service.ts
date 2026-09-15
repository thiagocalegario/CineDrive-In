import { PreApproval, Payment } from 'mercadopago';
import { getMercadoPago } from '../config/mercadopago.js';
import { env } from '../config/env.js';
import { BadGatewayError } from '../errors/index.js';

// Subconjunto dos campos do preapproval que usamos (§ webhook).
export interface PreapprovalMP {
  id: string;
  status: string;
  preapproval_plan_id?: string;
  payer_id?: number;
  payer_first_name?: string;
  payer_last_name?: string;
  payer_email?: string;
  /** Data da próxima cobrança — fonte da verdade do vencimento (ISO 8601). */
  next_payment_date?: string;
}

export async function buscarPreapproval(id: string): Promise<PreapprovalMP> {
  const pa = new PreApproval(getMercadoPago());
  const result = await pa.get({ id });
  return result as unknown as PreapprovalMP;
}

export interface AuthorizedPaymentMP {
  payment_id: string;
  status: string;
  preapproval_id?: string;
}

// O SDK não expõe /authorized_payments; usamos fetch direto (endpoint não coberto).
export async function buscarAuthorizedPayment(id: string): Promise<AuthorizedPaymentMP> {
  const resp = await fetch(`https://api.mercadopago.com/authorized_payments/${id}`, {
    headers: { Authorization: `Bearer ${env.MERCADO_PAGO_ACCESS_TOKEN}` },
  });
  if (!resp.ok) {
    throw new BadGatewayError('Falha ao buscar authorized_payment no Mercado Pago', {
      mp_status: resp.status,
    });
  }
  const data = (await resp.json()) as {
    preapproval_id?: string;
    payment?: { id?: number | string; status?: string };
  };
  return {
    payment_id: data.payment?.id != null ? String(data.payment.id) : '',
    status: String(data.payment?.status ?? ''),
    preapproval_id: data.preapproval_id,
  };
}

export interface PagamentoMP {
  payer_id: number;
  email?: string;
  nome?: string;
  status: string;
}

export async function buscarPagamento(id: string): Promise<PagamentoMP> {
  const payment = new Payment(getMercadoPago());
  const r = (await payment.get({ id })) as {
    status?: string;
    payer?: { id?: string | number; email?: string; first_name?: string; last_name?: string };
  };
  const payer = r.payer ?? {};
  const nome = [payer.first_name, payer.last_name].filter(Boolean).join(' ').trim();
  return {
    payer_id: Number(payer.id ?? 0),
    email: payer.email,
    nome: nome || undefined,
    status: String(r.status ?? ''),
  };
}
