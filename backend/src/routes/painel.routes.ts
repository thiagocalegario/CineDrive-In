import { Router } from 'express';
import { obterDashboard } from '../controllers/dashboard.controller.js';
import { requireOperator } from '../middleware/auth.js';

export const painelRoutes = Router();

// Visão geral do operador: resumo + lista de carteirinhas (§6).
painelRoutes.get('/painel/dashboard', requireOperator, obterDashboard);
