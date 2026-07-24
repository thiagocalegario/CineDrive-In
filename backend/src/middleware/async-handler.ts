import type { RequestHandler } from 'express';

// Encaminha rejeições de handlers assíncronos ao middleware de erro.
// (O Express 4 captura throws síncronos, mas não promessas rejeitadas.)
export function asyncHandler(handler: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
