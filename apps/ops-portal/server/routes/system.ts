import { Router } from 'express';
import { AuthenticatedRequest, requirePermission } from '../middleware/auth';
import { SystemService } from '../services/SystemService';
import { logger } from '../utils/logger';

const router = Router();
const systemService = new SystemService();

// Get system health status
router.get('/health',
  requirePermission(['system:read']),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const health = await systemService.getSystemHealth();

      res.json({
        success: true,
        data: health,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get system metrics
router.get('/metrics',
  requirePermission(['system:read']),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const metrics = await systemService.getSystemMetrics();

      res.json({
        success: true,
        data: metrics,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get service statuses
router.get('/services',
  requirePermission(['system:read']),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const services = await systemService.getServiceStatuses();

      res.json({
        success: true,
        data: services,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get system logs
router.get('/logs',
  requirePermission(['system:read']),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { level, service, limit, offset } = req.query;

      const logs = await systemService.getLogs({
        level: level as string,
        service: service as string,
        limit: parseInt(limit as string) || 100,
        offset: parseInt(offset as string) || 0,
      });

      res.json({
        success: true,
        data: logs,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;