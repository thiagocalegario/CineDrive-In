import { Router } from 'express';
import { obterDashboard } from '../controllers/dashboard.controller.js';
import { requireOperator } from '../middleware/auth.js';
import { env } from '../config/env.js';

export const painelRoutes = Router();

// Configuração web do Firebase para o painel montar a tela de login. Pública
// de propósito: estes valores identificam o projeto, não autorizam nada — quem
// autoriza é a marcação `operador` no token, conferida em requireOperator.
painelRoutes.get('/painel/config', (_req, res) => {
  res.status(200).json({
    apiKey: env.FIREBASE_API_KEY,
    authDomain: env.FIREBASE_AUTH_DOMAIN,
    projectId: env.FIREBASE_PROJECT_ID,
  });
});

// Visão geral do operador: resumo + lista de carteirinhas (§6).
painelRoutes.get('/painel/dashboard', requireOperator, obterDashboard);
