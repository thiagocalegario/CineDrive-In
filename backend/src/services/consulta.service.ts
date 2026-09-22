import { PLANOS } from '../config/planos.js';
import type { PlanoId } from '../types/models.js';
import * as carteirinhasRepo from './carteirinhas.repo.js';
import * as assinaturasRepo from './assinaturas.repo.js';
import * as clientesRepo from './clientes.repo.js';
import * as acessosRepo from './acessos.repo.js';
import { resumirFrequencia } from './frequencia.js';

export interface ConsultaCarteirinha {
  encontrada: boolean;
  numero_carteirinha?: string;
  carteirinha_ativa?: boolean;
  titular?: string;
  email?: string;
  plano?: string;
  status_assinatura?: string;
  motivo_cancelamento?: string;
  acessos_disponiveis?: number;
  pessoas_por_acesso?: number;
  data_vencimento?: string;
  data_proximo_reset?: string;
  frequencia?: {
    total: number;
    autorizados: number;
    bloqueados: number;
    primeiro_acesso: string | null;
    ultimo_acesso: string | null;
    ultimos: Array<{ data_hora: string; status: string; duplicado_hoje: boolean }>;
  };
}

// Consulta uma carteirinha pelo número (§8), com info básica + frequência de uso.
export async function consultarCarteirinha(numero: string): Promise<ConsultaCarteirinha> {
  const cart = await carteirinhasRepo.buscarPorNumero(numero);
  if (!cart) {
    return { encontrada: false };
  }

  const assin = await assinaturasRepo.buscarPorId(cart.id_assinatura);
  const cli = assin ? await clientesRepo.buscarPorId(assin.id_cliente) : null;
  const acessos = await acessosRepo.listarPorCarteirinha(cart.id);
  const freq = resumirFrequencia(acessos);

  return {
    encontrada: true,
    numero_carteirinha: cart.numero_carteirinha,
    carteirinha_ativa: cart.ativa,
    titular: cli?.nome || undefined,
    email: cli?.email || undefined,
    plano: assin ? (PLANOS[assin.plano as PlanoId]?.nome ?? assin.plano) : undefined,
    status_assinatura: assin?.status,
    ...(assin?.motivo_cancelamento ? { motivo_cancelamento: assin.motivo_cancelamento } : {}),
    acessos_disponiveis: assin?.acessos_disponiveis,
    pessoas_por_acesso: assin?.pessoas_por_acesso,
    data_vencimento: assin?.data_vencimento.toISOString(),
    data_proximo_reset: assin?.data_proximo_reset.toISOString(),
    frequencia: {
      total: freq.total,
      autorizados: freq.autorizados,
      bloqueados: freq.bloqueados,
      primeiro_acesso: freq.primeiro_acesso?.toISOString() ?? null,
      ultimo_acesso: freq.ultimo_acesso?.toISOString() ?? null,
      ultimos: freq.ultimos.map((a) => ({
        data_hora: a.data_hora.toISOString(),
        status: a.status,
        duplicado_hoje: a.duplicado_hoje ?? false,
      })),
    },
  };
}
