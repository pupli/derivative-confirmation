import { Router, Request, Response } from 'express';
import { DatabaseService } from '../services/DatabaseService';
import { ConfirmationService } from '../services/ConfirmationService';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

let confirmationService: ConfirmationService;

// Initialize confirmation service for health checks
const initializeService = async () => {
  try {
    confirmationService = new ConfirmationService();
    await confirmationService.initialize();
  } catch (error) {
    console.error('Failed to initialize confirmation service for health checks:', error);
  }
};
initializeService();

// GET /health - Basic health check
router.get('/', asyncHandler(async (_req: Request, res: Response) => {
  const startTime = Date.now();
  const dbService = DatabaseService.getInstance();

  // Check database health
  const dbHealth = await dbService.healthCheck();
  const dbResponseTime = Date.now() - startTime;

  // Check confirmation service health
  let serviceHealth = { status: 'unhealthy' as const, checks: {} };
  if (confirmationService) {
    serviceHealth = await confirmationService.healthCheck();
  }

  const overallStatus =
    dbHealth.status === 'healthy' && serviceHealth.status === 'healthy'
      ? 'healthy' : 'unhealthy';

  const healthResponse = {
    status: overallStatus,
    service: 'confirmation-generator',
    version: process.env.npm_package_version || '1.0.0',
    timestamp: new Date().toISOString(),
    checks: {
      database: {
        status: dbHealth.status,
        message: dbHealth.message,
        response_time_ms: dbResponseTime,
      },
      confirmation_service: {
        status: serviceHealth.status,
        ...serviceHealth.checks,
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

  let serviceReady = false;
  if (confirmationService) {
    const serviceHealth = await confirmationService.healthCheck();
    serviceReady = serviceHealth.status === 'healthy';
  }

  if (dbHealth.status === 'healthy' && serviceReady) {
    res.status(200).json({
      status: 'ready',
      service: 'confirmation-generator',
      timestamp: new Date().toISOString(),
    });
  } else {
    res.status(503).json({
      status: 'not_ready',
      service: 'confirmation-generator',
      timestamp: new Date().toISOString(),
      reason: !serviceReady ? 'Confirmation service not ready' : 'Database not available',
    });
  }
}));

// GET /health/live - Liveness probe
router.get('/live', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'alive',
    service: 'confirmation-generator',
    timestamp: new Date().toISOString(),
    pid: process.pid,
    uptime: process.uptime(),
  });
});

// GET /health/metrics - Basic metrics
router.get('/metrics', asyncHandler(async (_req: Request, res: Response) => {
  const memUsage = process.memoryUsage();

  res.json({
    service: 'confirmation-generator',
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