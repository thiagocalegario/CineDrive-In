import type { RequestHandler } from 'express';
import { NotImplementedError, ValidationError } from '../errors/index.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { validarAcessoSchema } from '../schemas/acesso.schema.js';
import * as acessosService from '../services/acessos.service.js';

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

export const listarAcessos: RequestHandler = () => {
  throw new NotImplementedError('GET /api/acessos ainda não implementado');
};

export const exportarAcessos: RequestHandler = () => {
  throw new NotImplementedError('GET /api/acessos/export ainda não implementado');
};
