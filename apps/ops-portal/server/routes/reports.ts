import { Router } from 'express';
import { query, validationResult } from 'express-validator';
import { AuthenticatedRequest, requirePermission } from '../middleware/auth';
import { ReportService } from '../services/ReportService';
import { ValidationError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

const router = Router();
const reportService = new ReportService();

// Get available report types
router.get('/types',
  requirePermission(['reports:read']),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const reportTypes = await reportService.getAvailableReports();

      res.json({
        success: true,
        data: reportTypes,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Generate trade volume report
router.get('/trade-volume',
  requirePermission(['reports:read']),
  [
    query('from_date').isISO8601(),
    query('to_date').isISO8601(),
    query('format').optional().isIn(['json', 'csv', 'pdf']),
    query('group_by').optional().isIn(['day', 'week', 'month']),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid report parameters', errors.array());
      }

      const params = {
        from_date: req.query.from_date as string,
        to_date: req.query.to_date as string,
        format: req.query.format as string || 'json',
        group_by: req.query.group_by as string || 'day',
      };

      const report = await reportService.generateTradeVolumeReport(params);

      logger.info('Trade volume report generated', {
        userId: req.user?.id,
        params,
      });

      if (params.format === 'csv') {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=trade_volume_${params.from_date}_${params.to_date}.csv`);
        res.send(report);
      } else {
        res.json({
          success: true,
          data: report,
        });
      }
    } catch (error) {
      next(error);
    }
  }
);

// Generate SLA compliance report
router.get('/sla-compliance',
  requirePermission(['reports:read']),
  [
    query('from_date').isISO8601(),
    query('to_date').isISO8601(),
    query('format').optional().isIn(['json', 'csv', 'pdf']),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid report parameters', errors.array());
      }

      const params = {
        from_date: req.query.from_date as string,
        to_date: req.query.to_date as string,
        format: req.query.format as string || 'json',
      };

      const report = await reportService.generateSLAComplianceReport(params);

      logger.info('SLA compliance report generated', {
        userId: req.user?.id,
        params,
      });

      if (params.format === 'csv') {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=sla_compliance_${params.from_date}_${params.to_date}.csv`);
        res.send(report);
      } else {
        res.json({
          success: true,
          data: report,
        });
      }
    } catch (error) {
      next(error);
    }
  }
);

// Generate delivery performance report
router.get('/delivery-performance',
  requirePermission(['reports:read']),
  [
    query('from_date').isISO8601(),
    query('to_date').isISO8601(),
    query('format').optional().isIn(['json', 'csv', 'pdf']),
    query('channel').optional().isIn(['Email', 'Portal', 'SWIFT', 'FTP']),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid report parameters', errors.array());
      }

      const params = {
        from_date: req.query.from_date as string,
        to_date: req.query.to_date as string,
        format: req.query.format as string || 'json',
        channel: req.query.channel as string,
      };

      const report = await reportService.generateDeliveryPerformanceReport(params);

      logger.info('Delivery performance report generated', {
        userId: req.user?.id,
        params,
      });

      if (params.format === 'csv') {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=delivery_performance_${params.from_date}_${params.to_date}.csv`);
        res.send(report);
      } else {
        res.json({
          success: true,
          data: report,
        });
      }
    } catch (error) {
      next(error);
    }
  }
);

export default router;