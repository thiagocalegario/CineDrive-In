import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { avisoRedirecionamento } from './services/email.service.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(`Backend do Cine Drive-In ouvindo na porta ${env.PORT} (${env.NODE_ENV})`);

  const aviso = avisoRedirecionamento(env.EMAIL_DEV_OVERRIDE, env.NODE_ENV);
  if (aviso) logger.warn(aviso);
});

function shutdown(signal: string): void {
  logger.info(`Recebido ${signal}, encerrando...`);
  server.close(() => process.exit(0));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
