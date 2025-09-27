import { Router, Request, Response } from 'express';
import { DatabaseService } from '../database/DatabaseService';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

// GET /health - Basic health check
router.get('/', asyncHandler(async (_req: Request, res: Response) => {
  const startTime = Date.now();
  const dbService = DatabaseService.getInstance();

  // Check database health
  const dbHealth = await dbService.healthCheck();
  const dbResponseTime = Date.now() - startTime;

  const overallStatus = dbHealth.status === 'healthy' ? 'healthy' : 'unhealthy';

  const healthResponse = {
    status: overallStatus,
    service: 'ingestion-api',
    version: process.env.npm_package_version || '1.0.0',
    timestamp: new Date().toISOString(),
    checks: {
      database: {
        status: dbHealth.status,
        message: dbHealth.message,
        response_time_ms: dbResponseTime,
      },
      memory: {
        status: 'healthy' as const,
        usage: process.memoryUsage(),
      },
      uptime: {
        status: 'healthy' as const,
        uptime_seconds: process.uptime(),
      },
    },
  };

  const statusCode = overallStatus === 'healthy' ? 200 : 503;
  res.status(statusCode).json(healthResponse);
}));

// GET /health/ready - Readiness probe
router.get('/ready', asyncHandler(async (_req: Request, res: Response) => {
  const dbService = DatabaseService.getInstance();
  const dbHealth = await dbService.healthCheck();

  if (dbHealth.status === 'healthy') {
    res.status(200).json({
      status: 'ready',
      service: 'ingestion-api',
      timestamp: new Date().toISOString(),
    });
  } else {
    res.status(503).json({
      status: 'not_ready',
      service: 'ingestion-api',
      timestamp: new Date().toISOString(),
      reason: 'Database not available',
    });
  }
}));

// GET /health/live - Liveness probe
router.get('/live', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'alive',
    service: 'ingestion-api',
    timestamp: new Date().toISOString(),
    pid: process.pid,
    uptime: process.uptime(),
  });
});

// GET /health/metrics - Basic metrics
router.get('/metrics', asyncHandler(async (_req: Request, res: Response) => {
  const memUsage = process.memoryUsage();

  res.json({
    service: 'ingestion-api',
    timestamp: new Date().toISOString(),
    metrics: {
      memory_usage_mb: {
        value: Math.round(memUsage.rss / 1024 / 1024),
        unit: 'MB',
        labels: { type: 'rss' },
      },
      memory_heap_used_mb: {
        value: Math.round(memUsage.heapUsed / 1024 / 1024),
        unit: 'MB',
        labels: { type: 'heap_used' },
      },
      memory_heap_total_mb: {
        value: Math.round(memUsage.heapTotal / 1024 / 1024),
        unit: 'MB',
        labels: { type: 'heap_total' },
      },
      uptime_seconds: {
        value: Math.round(process.uptime()),
        unit: 'seconds',
      },
      nodejs_version: {
        value: 1,
        labels: { version: process.version },
      },
    },
  });
}));

export { router as healthRoutes };