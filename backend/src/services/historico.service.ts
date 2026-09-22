import * as acessosRepo from './acessos.repo.js';
import * as assinaturasRepo from './assinaturas.repo.js';
import * as clientesRepo from './clientes.repo.js';
import * as carteirinhasRepo from './carteirinhas.repo.js';
import { montarHistorico, periodoPadrao, type Filtros, type LinhaHistorico } from './historico.js';
import { montarCsv, type CelulaCsv } from './csv.js';

export interface ConsultaHistorico extends Filtros {
  inicio?: string;
  fim?: string;
}

export interface ResultadoHistorico {
  periodo: { inicio: string; fim: string };
  total: number;
  acessos: LinhaHistorico[];
}

export async function consultarHistorico(q: ConsultaHistorico): Promise<ResultadoHistorico> {
  const padrao = periodoPadrao();
  const inicio = q.inicio ?? padrao.inicio;
  const fim = q.fim ?? padrao.fim;

  const [acessos, assinaturas, clientes, carteirinhas] = await Promise.all([
    acessosRepo.listarPorPeriodo(inicio, fim),
    assinaturasRepo.listarTodas(),
    clientesRepo.listarTodos(),
    carteirinhasRepo.listarTodas(),
  ]);

  const linhas = montarHistorico(
    acessos,
    Object.fromEntries(assinaturas.map((a) => [a.id, { plano: a.plano, id_cliente: a.id_cliente }])),
    Object.fromEntries(clientes.map((c) => [c.id, { nome: c.nome }])),
    Object.fromEntries(carteirinhas.map((k) => [k.id, { numero_carteirinha: k.numero_carteirinha }])),
    { ...(q.plano ? { plano: q.plano } : {}), ...(q.status ? { status: q.status } : {}) },
  );

  return { periodo: { inicio, fim }, total: linhas.length, acessos: linhas };
}

const CABECALHO = [
  'Data',
  'Hora',
  'Carteirinha',
  'Titular',
  'Plano',
  'Pessoas',
  'Status',
  'Motivo do bloqueio',
  'Duplicado no dia',
  'Liberado por',
  'Manual',
  'Operador',
];

const TZ = 'America/Sao_Paulo';

function formatarLinha(a: LinhaHistorico): CelulaCsv[] {
  const d = new Date(a.data_hora);
  return [
    d.toLocaleDateString('pt-BR', { timeZone: TZ }),
    d.toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }),
    a.numero_carteirinha,
    a.titular,
    a.plano,
    a.pessoas,
    a.status,
    a.motivo_bloqueio,
    a.duplicado_hoje ? 'sim' : 'não',
    a.duplicado_liberado_por,
    a.manual ? 'sim' : 'não',
    a.operador,
  ];
}

export interface CsvExportado {
  nomeArquivo: string;
  conteudo: string;
}

export async function exportarHistoricoCsv(q: ConsultaHistorico): Promise<CsvExportado> {
  const { periodo, acessos } = await consultarHistorico(q);
  return {
    nomeArquivo: `acessos-${periodo.inicio}-a-${periodo.fim}.csv`,
    conteudo: montarCsv(CABECALHO, acessos.map(formatarLinha)),
  };
}
