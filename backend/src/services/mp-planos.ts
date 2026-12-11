import type { Plano } from '../types/models.js';

// Criação dos preapproval_plan no Mercado Pago a partir do PLANOS do código,
// para que preço e nome tenham uma fonte única e não divirjam por digitação
// no painel. O application_id é fixo no plano: trocar de aplicação exige
// recriar os planos e atualizar os IDs no .env.

export interface PreapprovalPlanPayload {
  reason: string;
  auto_recurring: {
    frequency: number;
    frequency_type: 'months';
    transaction_amount: number;
    currency_id: 'BRL';
  };
  back_url: string;
}

const PREFIXO = 'Clube Cine Drive-In';

export function montarPayloadPlano(plano: Plano, backUrl: string): PreapprovalPlanPayload {
  return {
    reason: `${PREFIXO} - ${plano.nome}`.trim(),
    auto_recurring: {
      frequency: 1,
      frequency_type: 'months',
      // `preco_centavos` já é o valor final, com a taxa do MP embutida (§3).
      // Centavos -> reais com 2 casas: evita 10590/100 virar 105.90000000000001.
      transaction_amount: Number((plano.preco_centavos / 100).toFixed(2)),
      currency_id: 'BRL',
    },
    back_url: backUrl,
  };
}
