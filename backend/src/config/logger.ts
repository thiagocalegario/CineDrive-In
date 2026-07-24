import { pino } from 'pino';
import { env } from './env.js';

const isDev = env.NODE_ENV === 'development';

// Logs estruturados (requisito de auditoria, §7/§11). Em dev usamos pino-pretty
// para leitura no terminal; em produção sai JSON puro para o Railway.
export const logger = pino({
  level: env.LOG_LEVEL,
  ...(isDev
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        },
      }
    : {}),
});

export type Logger = typeof logger;
