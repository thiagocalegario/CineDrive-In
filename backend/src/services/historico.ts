import { verPlano } from './plano-view.js';
import type { PlanoId } from '../types/models.js';

// Montagem do histórico de acessos (§6): junta o acesso com plano, titular e
// número da carteirinha, aplica os filtros que dependem desse cruzamento e
// ordena. Puro de propósito — o Firestore só devolve o intervalo de datas.

export interface AcessoBruto {
  id: string;
  id_assinatura: string;
  id_carteirinha: string;
  data_hora: Date;
  data: string;
  pessoas: number;
  status: string;
  duplicado_hoje: boolean;
  duplicado_liberado_por?: string;
  manual: boolean;
  motivo_bloqueio?: string;
  operador: string;
}

export interface Filtros {
  plano?: string;
  status?: string;
}

export interface LinhaHistorico {
  id: string;
  data_hora: string;
  numero_carteirinha: string;
  titular: string;
  plano: string;
  pessoas: number;
  status: string;
  motivo_bloqueio: string;
  duplicado_hoje: boolean;
  duplicado_liberado_por: string;
  manual: boolean;
  operador: string;
}

const AUSENTE = '—';

export function montarHistorico(
  acessos: AcessoBruto[],
  assinaturas: Record<string, { plano: PlanoId; id_cliente: string } | undefined>,
  clientes: Record<string, { nome: string } | undefined>,
  carteirinhas: Record<string, { numero_carteirinha: string } | undefined>,
  filtros: Filtros,
): LinhaHistorico[] {
  return acessos
    .filter((a) => {
      const assin = assinaturas[a.id_assinatura];
      // Acesso órfão (assinatura apagada) continua aparecendo no histórico —
      // ele aconteceu, e o histórico é auditoria. Mas não pode se infiltrar
      // num filtro de plano, já que não dá para afirmar o plano dele.
      if (filtros.plano && assin?.plano !== filtros.plano) return false;
      if (filtros.status && a.status !== filtros.status) return false;
      return true;
    })
    .sort((x, y) => y.data_hora.getTime() - x.data_hora.getTime())
    .map((a) => {
      const assin = assinaturas[a.id_assinatura];
      const cliente = assin ? clientes[assin.id_cliente] : undefined;
      return {
        id: a.id,
        data_hora: a.data_hora.toISOString(),
        numero_carteirinha: carteirinhas[a.id_carteirinha]?.numero_carteirinha ?? AUSENTE,
        titular: cliente?.nome || AUSENTE,
        plano: assin ? verPlano(assin.plano).nome : AUSENTE,
        pessoas: a.pessoas,
        status: a.status,
        motivo_bloqueio: a.motivo_bloqueio ?? '',
        duplicado_hoje: a.duplicado_hoje,
        duplicado_liberado_por: a.duplicado_liberado_por ?? '',
        manual: a.manual,
        operador: a.operador,
      };
    });
}

const TZ = 'America/Sao_Paulo';
function diaSP(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: TZ }); // AAAA-MM-DD
}

// Sem período informado, varrer a coleção inteira seria caro e lento. Sete
// dias é o recorte que a portaria consulta no dia a dia.
export function periodoPadrao(agora: Date = new Date()): { inicio: string; fim: string } {
  const inicio = new Date(agora);
  inicio.setDate(inicio.getDate() - 6);
  return { inicio: diaSP(inicio), fim: diaSP(agora) };
}
