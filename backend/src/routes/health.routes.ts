import { Router } from 'express';
import { healthcheck } from '../controllers/health.controller.js';

export const healthRoutes = Router();

healthRoutes.get('/health', healthcheck);
