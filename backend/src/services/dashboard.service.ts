import * as carteirinhasRepo from './carteirinhas.repo.js';
import * as assinaturasRepo from './assinaturas.repo.js';
import * as clientesRepo from './clientes.repo.js';
import * as acessosRepo from './acessos.repo.js';
import {
  resumirAssinaturas,
  resumirAcessos,
  montarListaCarteirinhas,
  type ItemCarteirinha,
  type CarteirinhaAgg,
} from './dashboard-agg.js';
import type { PlanoId } from '../types/models.js';

const TZ = 'America/Sao_Paulo';
function diaSP(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: TZ }); // AAAA-MM-DD
}

export interface Dashboard {
  resumo: {
    assinantes_ativos: number;
    por_plano: Record<PlanoId, number>;
    receita_mensal_centavos: number;
    carteirinhas_saldo_baixo: number;
    entradas_hoje: number;
    entradas_semana: number;
    entradas_mes: number;
    por_dia_semana: number[];
  };
  carteirinhas: ItemCarteirinha[];
}

export async function obterDashboard(): Promise<Dashboard> {
  const hoje = new Date();
  const hojeStr = diaSP(hoje);
  const inicioMes = `${hojeStr.slice(0, 8)}01`; // AAAA-MM-01
  const seteDias = new Date(hoje);
  seteDias.setDate(seteDias.getDate() - 6);
  const inicioSemana = diaSP(seteDias);

  const [carteirinhas, assinaturas, clientes, acessos] = await Promise.all([
    carteirinhasRepo.listarTodas(),
    assinaturasRepo.listarTodas(),
    clientesRepo.listarTodos(),
    acessosRepo.listarDesde(inicioMes),
  ]);

  const assinaturasById = Object.fromEntries(assinaturas.map((a) => [a.id, a]));
  const clientesById = Object.fromEntries(clientes.map((c) => [c.id, c]));

  const ra = resumirAssinaturas(assinaturas);
  const rc = resumirAcessos(acessos, hojeStr, inicioSemana);

  const carteirinhasAgg: CarteirinhaAgg[] = carteirinhas.map((c) => ({
    id: c.id,
    numero_carteirinha: c.numero_carteirinha,
    id_assinatura: c.id_assinatura,
    ativa: c.ativa,
    data_ultimo_acesso: c.data_ultimo_acesso ?? undefined,
  }));

  return {
    resumo: {
      assinantes_ativos: ra.assinantes_ativos,
      por_plano: ra.por_plano,
      receita_mensal_centavos: ra.receita_mensal_centavos,
      carteirinhas_saldo_baixo: ra.carteirinhas_saldo_baixo,
      entradas_hoje: rc.hoje,
      entradas_semana: rc.semana,
      entradas_mes: rc.mes,
      por_dia_semana: rc.por_dia_semana,
    },
    carteirinhas: montarListaCarteirinhas(carteirinhasAgg, assinaturasById, clientesById),
  };
}
