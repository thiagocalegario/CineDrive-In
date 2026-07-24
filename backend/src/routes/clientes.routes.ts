import { Router } from 'express';
import { buscarClientes } from '../controllers/clientes.controller.js';
import { requireOperator } from '../middleware/auth.js';

export const clientesRoutes = Router();

// Busca por nome, e-mail ou número de carteirinha — autenticado por operador (§8).
clientesRoutes.get('/clientes/buscar', requireOperator, buscarClientes);
