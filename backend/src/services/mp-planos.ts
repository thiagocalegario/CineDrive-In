import type { Plano } from '../types/models.js';
import { calcularPrecoComTaxa } from '../config/taxas.js';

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
      // O MP cobra UM valor por ciclo e não tem campo de taxa, então o repasse
      // vai embutido aqui. O sistema guarda as duas parcelas separadas (ver
      // config/taxas) para conseguir mostrar a quebra ao cliente.
      // Centavos -> reais com 2 casas: evita 2095/100 virar 20.950000000000003.
      transaction_amount: Number(
        (calcularPrecoComTaxa(plano.preco_centavos).total_centavos / 100).toFixed(2),
      ),
      currency_id: 'BRL',
    },
    back_url: backUrl,
  };
}
