// Cria os quatro preapproval_plan no Mercado Pago a partir do PLANOS do código.
// Uso:  npm run criar-planos          (mostra o que seria criado, não cria nada)
//       npm run criar-planos -- --criar
//
// Os IDs gerados vão para MERCADO_PAGO_PLAN_* no .env. Lembre: o plano fica
// preso à aplicação do token usado aqui — trocar de aplicação exige recriar.
import { env } from '../src/config/env.js';
import { PLANOS } from '../src/config/planos.js';
import { montarPayloadPlano } from '../src/services/mp-planos.js';
import type { PlanoId } from '../src/types/models.js';

const VAR_POR_PLANO: Record<PlanoId, string> = {
  member: 'MERCADO_PAGO_PLAN_MEMBER',
  fan: 'MERCADO_PAGO_PLAN_FAN',
  lover: 'MERCADO_PAGO_PLAN_LOVER',
  drive: 'MERCADO_PAGO_PLAN_DRIVE',
};

async function conta(): Promise<string> {
  const r = await fetch('https://api.mercadopago.com/users/me', {
    headers: { Authorization: `Bearer ${env.MERCADO_PAGO_ACCESS_TOKEN}` },
  });
  if (!r.ok) throw new Error(`token inválido (HTTP ${r.status})`);
  const u = (await r.json()) as { id: number; nickname: string; tags?: string[] };
  return `${u.id} (${u.nickname}) tags=${(u.tags ?? []).join(',')}`;
}

async function criar(planoId: PlanoId): Promise<string> {
  const payload = montarPayloadPlano(PLANOS[planoId], env.PUBLIC_BASE_URL);
  const r = await fetch('https://api.mercadopago.com/preapproval_plan', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.MERCADO_PAGO_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const corpo = (await r.json()) as { id?: string; message?: string };
  if (!r.ok || !corpo.id) {
    throw new Error(`HTTP ${r.status} — ${corpo.message ?? JSON.stringify(corpo).slice(0, 200)}`);
  }
  return corpo.id;
}

async function main(): Promise<void> {
  const executar = process.argv.includes('--criar');

  console.log(`Conta: ${await conta()}`);
  console.log(`back_url: ${env.PUBLIC_BASE_URL}`);
  console.log(executar ? '\nCriando planos...\n' : '\nSIMULAÇÃO (use --criar para criar de verdade)\n');

  const ids: string[] = [];
  for (const planoId of Object.keys(PLANOS) as PlanoId[]) {
    const p = montarPayloadPlano(PLANOS[planoId], env.PUBLIC_BASE_URL);
    const preco = `R$ ${p.auto_recurring.transaction_amount.toFixed(2)}`;

    if (!executar) {
      console.log(`  ${planoId.padEnd(7)} ${p.reason} — ${preco}/mês`);
      continue;
    }

    try {
      const id = await criar(planoId);
      ids.push(`${VAR_POR_PLANO[planoId]}=${id}`);
      console.log(`  ✓ ${planoId.padEnd(7)} ${preco}/mês -> ${id}`);
    } catch (err) {
      console.error(`  ✗ ${planoId.padEnd(7)} falhou: ${(err as Error).message}`);
    }
    // O MP limita requisições; um respiro evita 429 no meio da criação.
    await new Promise((r) => setTimeout(r, 1500));
  }

  if (ids.length) {
    console.log('\nCole no .env (substituindo os valores antigos):\n');
    for (const linha of ids) console.log(linha);
  }
}

main().catch((err) => {
  console.error('Falhou:', (err as Error).message);
  process.exit(1);
});
