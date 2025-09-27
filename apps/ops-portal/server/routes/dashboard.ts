import { Router } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { DashboardService } from '../services/DashboardService';
import { logger } from '../utils/logger';

const router = Router();
const dashboardService = new DashboardService();

// Get dashboard overview metrics
router.get('/overview', async (req: AuthenticatedRequest, res, next) => {
  try {
    const metrics = await dashboardService.getOverviewMetrics();

    logger.info('Dashboard overview requested', {
      userId: req.user?.id,
      metrics: Object.keys(metrics)
    });

    res.json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    next(error);
  }
});

// Get real-time system metrics
router.get('/metrics', async (req: AuthenticatedRequest, res, next) => {
  try {
    const metrics = await dashboardService.getSystemMetrics();

    res.json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    next(error);
  }
});

// Get trade statistics
router.get('/trades/stats', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { period } = req.query;
    const validPeriods = ['today', '7days', '30days', '90days'];
    const selectedPeriod = validPeriods.includes(period as string) ? period as string : '7days';

    const stats = await dashboardService.getTradeStatistics(selectedPeriod);

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    next(error);
  }
});

// Get confirmation statistics
router.get('/confirmations/stats', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { period } = req.query;
    const validPeriods = ['today', '7days', '30days', '90days'];
    const selectedPeriod = validPeriods.includes(period as string) ? period as string : '7days';

    const stats = await dashboardService.getConfirmationStatistics(selectedPeriod);

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    next(error);
  }
});

// Get SLA performance metrics
router.get('/sla/performance', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { period } = req.query;
    const validPeriods = ['today', '7days', '30days', '90days'];
    const selectedPeriod = validPeriods.includes(period as string) ? period as string : '7days';

    const performance = await dashboardService.getSLAPerformance(selectedPeriod);

    res.json({
      success: true,
      data: performance,
    });
  } catch (error) {
    next(error);
  }
});

// Get recent activities
router.get('/activities', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { limit } = req.query;
    const maxLimit = Math.min(parseInt(limit as string) || 20, 100);

    const activities = await dashboardService.getRecentActivities(maxLimit);

    res.json({
      success: true,
      data: activities,
    });
  } catch (error) {
    next(error);
  }
});

// Get alerts and notifications
router.get('/alerts', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { status, type } = req.query;

    const alerts = await dashboardService.getAlerts({
      status: status as string,
      type: type as string,
    });

    res.json({
      success: true,
      data: alerts,
    });
  } catch (error) {
    next(error);
  }
});

// Acknowledge alert
router.post('/alerts/:alertId/acknowledge', async (req: AuthenticatedRequest, res, next) => {
  try {
    const { alertId } = req.params;
    const userId = req.user!.id;

    await dashboardService.acknowledgeAlert(alertId, userId);

    logger.info('Alert acknowledged', {
      alertId,
      userId,
    });

    res.json({
      success: true,
      message: 'Alert acknowledged successfully',
    });
  } catch (error) {
    next(error);
  }
});

export default router;