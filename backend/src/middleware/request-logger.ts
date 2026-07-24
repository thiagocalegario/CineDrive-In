import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';
import { logger } from '../config/logger.js';

// Anexa um request_id a cada requisição (§11) e loga início/fim.
// Respeita um x-request-id vindo de um proxy; senão gera um UUID.
export const requestLogger = pinoHttp({
  logger,
  genReqId: (req, res) => {
    const incoming = req.headers['x-request-id'];
    const id = (typeof incoming === 'string' && incoming) || randomUUID();
    res.setHeader('x-request-id', id);
    return id;
  },
});
