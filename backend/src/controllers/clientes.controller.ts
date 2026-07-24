import type { RequestHandler } from 'express';
import { NotImplementedError } from '../errors/index.js';

// Stub — busca por nome, e-mail ou número de carteirinha (§8).
export const buscarClientes: RequestHandler = () => {
  throw new NotImplementedError('GET /api/clientes/buscar ainda não implementado');
};
