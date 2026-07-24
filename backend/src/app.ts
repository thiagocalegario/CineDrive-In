import path from 'node:path';
import express, { type Express } from 'express';
import { requestLogger } from './middleware/request-logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { routes } from './routes/index.js';

// Monta a aplicação Express. Exportada separada do listener (server.ts) para
// permitir testes com supertest sem abrir uma porta.
export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Railway/ngrok ficam atrás de proxy — necessário para o rate-limit ler o IP real.
  app.set('trust proxy', 1);

  app.use(requestLogger);

  // Preserva o corpo bruto para validar o x-signature do webhook (§12/§5.1).
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );

  // Painel do operador (SPA estática) servido pelo próprio Express em /admin (§2).
  app.use('/admin', express.static(path.resolve('painel-admin')));

  app.use(routes);

  // Deve ser o último middleware.
  app.use(errorHandler);

  return app;
}
