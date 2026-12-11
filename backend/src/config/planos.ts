import type { Plano, PlanoId } from '../types/models.js';
import { env } from './env.js';

// Benefícios que se repetem entre planos. Constantes para não divergirem por
// digitação — eles são impressos na carteirinha e no e-mail do cliente.
//
// Nenhum dos dois é automatizado: não há bilheteria de eventos no sistema, e
// o desconto de eventos ainda não tem percentual definido — por isso segue
// como texto do anúncio, e não como campo estruturado igual ao da lanchonete.
const PRE_VENDA_EVENTOS = 'Pré-venda exclusiva de ingressos de eventos (24h)';
const DESCONTO_EVENTOS = 'Desconto no ingresso dos eventos e maratonas do Cine Drive-In';
const ANIVERSARIO = 'Benefício especial no mês do aniversário';
const CARTEIRINHA = 'Carteirinha digital';

// Planos do Clube Cine Drive-In (§3). Mantidos como constante em código
// (o §4 permite constante OU coleção).
//
// `preco_centavos` é o valor FINAL cobrado do assinante, e a taxa do Mercado
// Pago já está embutida nele: os preços anunciados eram 19,90 / 44,90 / 64,90
// / 99,90, e foram elevados ao ,90 seguinte para cobrir os ~4,99% que o MP
// desconta de cada cobrança. O cliente vê um preço só, sem menção a taxa.
//   cobrado   ->  líquido do cinema
//   20,90         19,86     (o único ligeiramente abaixo do antigo 19,90)
//   47,90         45,51
//   68,90         65,46
//  105,90        100,62
// Mudar a alíquota do MP exige refazer essa conta à mão e atualizar os quatro
// planos lá — eles guardam o valor fechado, não a fórmula.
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
    preco_centavos: 2090,
    desconto_lanchonete_pct: 0,
    beneficios: [
      '1 ingresso por mês (12 ingressos/ano)',
      PRE_VENDA_EVENTOS,
      DESCONTO_EVENTOS,
      CARTEIRINHA,
    ],
    ativo: true,
  },
  fan: {
    id: 'fan',
    nome: 'Fan',
    acessos_mes: 2,
    pessoas_por_acesso: 1,
    preco_centavos: 4790,
    desconto_lanchonete_pct: 5,
    beneficios: [
      '2 ingressos por mês (24 ingressos/ano)',
      '5% de desconto na lanchonete',
      ANIVERSARIO,
      PRE_VENDA_EVENTOS,
      DESCONTO_EVENTOS,
      CARTEIRINHA,
    ],
    ativo: true,
  },
  lover: {
    id: 'lover',
    nome: 'Lover',
    acessos_mes: 3,
    pessoas_por_acesso: 1,
    preco_centavos: 6890,
    desconto_lanchonete_pct: 10,
    beneficios: [
      '3 ingressos por mês (36 ingressos/ano)',
      '10% de desconto na lanchonete',
      ANIVERSARIO,
      PRE_VENDA_EVENTOS,
      DESCONTO_EVENTOS,
      CARTEIRINHA,
    ],
    ativo: true,
  },
  drive: {
    id: 'drive',
    nome: 'Drive',
    acessos_mes: 2,
    pessoas_por_acesso: 4,
    preco_centavos: 10590,
    desconto_lanchonete_pct: 5,
    beneficios: [
      '2 entradas por mês para um veículo com até 4 pessoas (24 entradas/ano)',
      '5% de desconto na lanchonete',
      PRE_VENDA_EVENTOS,
      DESCONTO_EVENTOS,
      CARTEIRINHA,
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
