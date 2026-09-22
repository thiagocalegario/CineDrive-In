import type { RequestHandler } from 'express';
import { NotImplementedError, ValidationError } from '../errors/index.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { validarAcessoSchema } from '../schemas/acesso.schema.js';
import { historicoQuerySchema } from '../schemas/historico.schema.js';
import * as acessosService from '../services/acessos.service.js';
import * as historicoService from '../services/historico.service.js';

export const validarAcesso = asyncHandler(async (req, res) => {
  const parsed = validarAcessoSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new ValidationError('Dados de acesso inválidos', parsed.error.flatten());
  }

  const operador = (res.locals['operador'] as string | undefined) ?? 'desconhecido';
  const resultado = await acessosService.validarAcesso({
    codigo: parsed.data.codigo,
    operador,
    ...(parsed.data.pessoas != null ? { pessoas: parsed.data.pessoas } : {}),
    ...(parsed.data.permitir_duplicado ? { permitirDuplicado: true } : {}),
  });

  // 200 sempre — bloqueado é um resultado de negócio (vermelho no painel), não erro HTTP.
  res.status(200).json(resultado);
});

export const registrarManual: RequestHandler = () => {
  throw new NotImplementedError('POST /api/acessos/manual ainda não implementado');
};

function lerFiltros(query: unknown): ReturnType<typeof historicoQuerySchema.parse> {
  const parsed = historicoQuerySchema.safeParse(query);
  if (!parsed.success) {
    throw new ValidationError('Filtros inválidos', parsed.error.flatten());
  }
  return parsed.data;
}

export const listarAcessos = asyncHandler(async (req, res) => {
  const resultado = await historicoService.consultarHistorico(lerFiltros(req.query));
  res.status(200).json(resultado);
});

export const exportarAcessos = asyncHandler(async (req, res) => {
  const { nomeArquivo, conteudo } = await historicoService.exportarHistoricoCsv(lerFiltros(req.query));

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}"`);
  res.status(200).send(conteudo);
});
