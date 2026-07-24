import type { ErrorRequestHandler } from 'express';
import { AppError } from '../errors/index.js';
import { logger } from '../config/logger.js';

// Middleware central de erros (§11). Deve ser o ÚLTIMO middleware montado.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const requestId = res.getHeader('x-request-id');

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, code: err.code, requestId }, err.message);
    } else {
      logger.warn({ code: err.code, requestId }, err.message);
    }
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
      request_id: requestId,
    });
    return;
  }

  logger.error({ err, requestId }, 'Erro não tratado');
  res.status(500).json({
    error: 'internal_error',
    message: 'Erro interno do servidor',
    request_id: requestId,
  });
};
