import { PLANOS } from '../config/planos.js';
import type { PlanoId } from '../types/models.js';

const PLANO_IDS: PlanoId[] = ['member', 'fan', 'lover', 'drive'];

export interface AssinaturaAgg {
  plano: PlanoId;
  status: string;
  acessos_disponiveis: number;
  id_cliente: string;
}
export interface ResumoAssinaturas {
  assinantes_ativos: number;
  por_plano: Record<PlanoId, number>;
  receita_mensal_centavos: number;
  carteirinhas_saldo_baixo: number;
}

export function resumirAssinaturas(assinaturas: AssinaturaAgg[]): ResumoAssinaturas {
  const por_plano: Record<PlanoId, number> = { member: 0, fan: 0, lover: 0, drive: 0 };
  let assinantes_ativos = 0;
  let receita_mensal_centavos = 0;
  let carteirinhas_saldo_baixo = 0;

  for (const a of assinaturas) {
    if (a.status !== 'ativa') continue;
    assinantes_ativos++;
    if (PLANO_IDS.includes(a.plano)) por_plano[a.plano]++;
    receita_mensal_centavos += PLANOS[a.plano]?.preco_centavos ?? 0;
    if (a.acessos_disponiveis <= 1) carteirinhas_saldo_baixo++;
  }

  return { assinantes_ativos, por_plano, receita_mensal_centavos, carteirinhas_saldo_baixo };
}

export interface AcessoAgg {
  data: string;
  dia_semana: number;
  status: string;
}
export interface ResumoAcessos {
  hoje: number;
  semana: number;
  mes: number;
  por_dia_semana: number[];
}

export function resumirAcessos(
  acessos: AcessoAgg[],
  hoje: string,
  inicioSemana: string,
): ResumoAcessos {
  const autorizados = acessos.filter((a) => a.status === 'autorizado');
  const por_dia_semana = [0, 0, 0, 0, 0, 0, 0];
  let contHoje = 0;
  let contSemana = 0;

  for (const a of autorizados) {
    if (a.data === hoje) contHoje++;
    if (a.data >= inicioSemana) contSemana++;
    if (a.dia_semana >= 0 && a.dia_semana <= 6) por_dia_semana[a.dia_semana]++;
  }

  return { hoje: contHoje, semana: contSemana, mes: autorizados.length, por_dia_semana };
}

export interface CarteirinhaAgg {
  id: string;
  numero_carteirinha: string;
  id_assinatura: string;
  ativa: boolean;
  data_ultimo_acesso?: Date;
}
export interface ItemCarteirinha {
  numero: string;
  titular: string;
  plano: string;
  status_assinatura: string;
  acessos_disponiveis: number | null;
  ativa: boolean;
  ultimo_acesso: string | null;
}

export function montarListaCarteirinhas(
  carteirinhas: CarteirinhaAgg[],
  assinaturasById: Record<string, { plano: string; status: string; acessos_disponiveis: number; id_cliente: string }>,
  clientesById: Record<string, { nome: string }>,
): ItemCarteirinha[] {
  return carteirinhas.map((c) => {
    const assin = assinaturasById[c.id_assinatura];
    const cli = assin ? clientesById[assin.id_cliente] : undefined;
    const planoId = assin?.plano;
    return {
      numero: c.numero_carteirinha,
      titular: cli?.nome || '—',
      plano: planoId ? (PLANOS[planoId as PlanoId]?.nome ?? planoId) : '—',
      status_assinatura: assin?.status ?? '—',
      acessos_disponiveis: assin?.acessos_disponiveis ?? null,
      ativa: c.ativa,
      ultimo_acesso: c.data_ultimo_acesso ? c.data_ultimo_acesso.toISOString() : null,
    };
  });
}
