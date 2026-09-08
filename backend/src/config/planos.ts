import type { Plano, PlanoId } from '../types/models.js';
import { env } from './env.js';

// Planos do Clube Cine Drive-In (§3). Mantidos como constante em código
// (o §4 permite constante OU coleção).
//
// IMPORTANTE (§3): `pessoas_por_acesso` varia por plano — o DRIVE é vendido por
// veículo e cobre até 4 pessoas. Toda validação de acesso deve LER este campo,
// nunca assumir `1`. O total anual anunciado é `acessos_mes × 12`.
export const PLANOS: Record<PlanoId, Plano> = {
  member: {
    id: 'member',
    nome: 'Member',
    acessos_mes: 1,
    pessoas_por_acesso: 1,
    preco_centavos: 1990,
    desconto_lanchonete_pct: 0,
    beneficios: ['1 ingresso Clube por mês', 'Carteirinha digital'],
    ativo: true,
  },
  fan: {
    id: 'fan',
    nome: 'Fan',
    acessos_mes: 2,
    pessoas_por_acesso: 1,
    preco_centavos: 4490,
    desconto_lanchonete_pct: 5,
    beneficios: [
      '2 ingressos Clube por mês',
      '5% de desconto na lanchonete',
      'Benefício especial no mês do aniversário',
      'Carteirinha digital',
    ],
    ativo: true,
  },
  lover: {
    id: 'lover',
    nome: 'Lover',
    acessos_mes: 3,
    pessoas_por_acesso: 1,
    preco_centavos: 6490,
    desconto_lanchonete_pct: 10,
    beneficios: [
      '3 ingressos Clube por mês',
      '10% de desconto na lanchonete',
      'Brindes exclusivos',
      'Benefício especial no mês do aniversário',
      'Carteirinha digital',
    ],
    ativo: true,
  },
  drive: {
    id: 'drive',
    nome: 'Drive',
    acessos_mes: 2,
    pessoas_por_acesso: 4,
    preco_centavos: 9990,
    desconto_lanchonete_pct: 5,
    beneficios: [
      '2 entradas por mês para um veículo com até 4 pessoas',
      '5% de desconto na lanchonete',
      'Carteirinha digital',
    ],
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
    [env.MERCADO_PAGO_PLAN_MEMBER]: 'member',
    [env.MERCADO_PAGO_PLAN_FAN]: 'fan',
    [env.MERCADO_PAGO_PLAN_LOVER]: 'lover',
    [env.MERCADO_PAGO_PLAN_DRIVE]: 'drive',
  };
  return map[planId];
}
