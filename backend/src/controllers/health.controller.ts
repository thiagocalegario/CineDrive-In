import type { RequestHandler } from 'express';

// Healthcheck do Railway (§8) — público, sem auth e sem rate limit.
export const healthcheck: RequestHandler = (_req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
};
