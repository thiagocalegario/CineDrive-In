import type { Plano, PlanoId } from '../types/models.js';
import { env } from './env.js';

// Configuração dos planos (§3). Mantida como constante em código por ora
// (o §4 permite constante OU coleção). Preços são placeholders da fase de testes.
//
// IMPORTANTE (§3): `pessoas_por_acesso` é hoje `1` em todos, mas é configurável.
// Toda validação de acesso deve LER este campo — nunca assumir `1`.
export const PLANOS: Record<PlanoId, Plano> = {
  individual: {
    id: 'individual',
    nome: 'Individual',
    acessos_mes: 1,
    pessoas_por_acesso: 1,
    preco_centavos: 2990,
    ativo: true,
  },
  casal: {
    id: 'casal',
    nome: 'Casal',
    acessos_mes: 2,
    pessoas_por_acesso: 1,
    preco_centavos: 4990,
    ativo: true,
  },
  familia: {
    id: 'familia',
    nome: 'Família',
    acessos_mes: 3,
    pessoas_por_acesso: 1,
    preco_centavos: 7990,
    ativo: true,
  },
};

export function getPlano(id: string): Plano | undefined {
  return (PLANOS as Record<string, Plano>)[id];
}

export function isPlanoId(id: string): id is PlanoId {
  return id in PLANOS;
}

export function listPlanosAtivos(): Plano[] {
  return Object.values(PLANOS).filter((p) => p.ativo);
}

// Mapa reverso: preapproval_plan_id do MP -> plano. Usado pelo webhook para
// descobrir qual plano foi contratado a partir da assinatura recebida.
export function getPlanoPorPreapprovalPlanId(planId: string): PlanoId | undefined {
  const map: Record<string, PlanoId> = {
    [env.MERCADO_PAGO_PLAN_INDIVIDUAL]: 'individual',
    [env.MERCADO_PAGO_PLAN_CASAL]: 'casal',
    [env.MERCADO_PAGO_PLAN_FAMILIA]: 'familia',
  };
  return map[planId];
}
