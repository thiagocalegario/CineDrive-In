import { Router } from 'express';
import { healthRoutes } from './health.routes.js';
import { assinaturasRoutes } from './assinaturas.routes.js';
import { webhooksRoutes } from './webhooks.routes.js';
import { acessosRoutes } from './acessos.routes.js';
import { clientesRoutes } from './clientes.routes.js';
import { painelRoutes } from './painel.routes.js';

export const routes = Router();

// Healthcheck do Railway — sem prefixo (§8).
routes.use(healthRoutes);

// API — prefixo /api (§8).
routes.use('/api', assinaturasRoutes);
routes.use('/api', webhooksRoutes);
routes.use('/api', acessosRoutes);
routes.use('/api', clientesRoutes);
routes.use('/api', painelRoutes);
