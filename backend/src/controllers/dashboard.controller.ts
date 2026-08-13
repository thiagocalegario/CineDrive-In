import { asyncHandler } from '../middleware/async-handler.js';
import * as dashboardService from '../services/dashboard.service.js';

export const obterDashboard = asyncHandler(async (_req, res) => {
  const dashboard = await dashboardService.obterDashboard();
  res.status(200).json(dashboard);
});
