import { Router } from 'express';
import {
  validarAcesso,
  registrarManual,
  listarAcessos,
  exportarAcessos,
} from '../controllers/acessos.controller.js';
import { requireOperator } from '../middleware/auth.js';
import { accessValidationLimiter } from '../middleware/rate-limit.js';

export const acessosRoutes = Router();

// Débito de acesso — rate-limited e autenticado por operador (§8).
acessosRoutes.post('/acessos/validar', accessValidationLimiter, requireOperator, validarAcesso);
acessosRoutes.post('/acessos/manual', requireOperator, registrarManual);
acessosRoutes.get('/acessos', requireOperator, listarAcessos);
acessosRoutes.get('/acessos/export', requireOperator, exportarAcessos);
