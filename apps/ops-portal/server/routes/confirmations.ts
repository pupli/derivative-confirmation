import { Router } from 'express';
import { query, param, validationResult } from 'express-validator';
import { AuthenticatedRequest, requirePermission } from '../middleware/auth';
import { ConfirmationService } from '../services/ConfirmationService';
import { ValidationError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

const router = Router();
const confirmationService = new ConfirmationService();

// Get all confirmations with filtering and pagination
router.get('/',
  requirePermission(['confirmations:read']),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['Pending', 'Generated', 'Sent', 'Delivered', 'Failed']),
    query('channel').optional().isIn(['Email', 'Portal', 'SWIFT', 'FTP']),
    query('format').optional().isIn(['PDF', 'XML', 'JSON']),
    query('trade_id').optional().isString(),
    query('from_date').optional().isISO8601(),
    query('to_date').optional().isISO8601(),
    query('sla_status').optional().isIn(['on_time', 'breached', 'at_risk']),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid query parameters', errors.array());
      }

      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const offset = (page - 1) * limit;

      const filters = {
        status: req.query.status as string,
        channel: req.query.channel as string,
        format: req.query.format as string,
        trade_id: req.query.trade_id as string,
        from_date: req.query.from_date as string,
        to_date: req.query.to_date as string,
        sla_status: req.query.sla_status as string,
      };

      const result = await confirmationService.getConfirmations(filters, limit, offset);

      logger.info('Confirmations retrieved', {
        userId: req.user?.id,
        page,
        limit,
        total: result.total,
        filters,
      });

      res.json({
        success: true,
        data: {
          confirmations: result.confirmations,
          pagination: {
            page,
            limit,
            total: result.total,
            pages: Math.ceil(result.total / limit),
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get confirmation by ID
router.get('/:confId',
  requirePermission(['confirmations:read']),
  [
    param('confId').isString().isLength({ min: 1 }),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid confirmation ID', errors.array());
      }

      const { confId } = req.params;
      const confirmation = await confirmationService.getConfirmationById(confId);

      if (!confirmation) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'Confirmation not found',
          },
        });
      }

      // Get related trade information
      const trade = await confirmationService.getRelatedTrade(confirmation.trade_id);

      logger.info('Confirmation details retrieved', {
        userId: req.user?.id,
        confId,
      });

      res.json({
        success: true,
        data: {
          confirmation,
          trade,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get confirmation delivery history
router.get('/:confId/delivery-history',
  requirePermission(['confirmations:read']),
  [
    param('confId').isString().isLength({ min: 1 }),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid confirmation ID', errors.array());
      }

      const { confId } = req.params;
      const history = await confirmationService.getDeliveryHistory(confId);

      res.json({
        success: true,
        data: history,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Retry confirmation delivery
router.post('/:confId/retry',
  requirePermission(['confirmations:write']),
  [
    param('confId').isString().isLength({ min: 1 }),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid confirmation ID', errors.array());
      }

      const { confId } = req.params;
      const userId = req.user!.id;

      const result = await confirmationService.retryDelivery(confId, userId);

      logger.info('Confirmation delivery retry initiated', {
        userId,
        confId,
      });

      res.json({
        success: true,
        data: result,
        message: 'Delivery retry initiated successfully',
      });
    } catch (error) {
      next(error);
    }
  }
);

// Download confirmation file
router.get('/:confId/download',
  requirePermission(['confirmations:read']),
  [
    param('confId').isString().isLength({ min: 1 }),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid confirmation ID', errors.array());
      }

      const { confId } = req.params;
      const fileData = await confirmationService.getConfirmationFile(confId);

      if (!fileData) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'Confirmation file not found',
          },
        });
      }

      logger.info('Confirmation file downloaded', {
        userId: req.user?.id,
        confId,
        filename: fileData.filename,
      });

      res.setHeader('Content-Type', fileData.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${fileData.filename}"`);
      res.send(fileData.buffer);
    } catch (error) {
      next(error);
    }
  }
);

// Get confirmation statistics
router.get('/stats/summary',
  requirePermission(['confirmations:read']),
  [
    query('period').optional().isIn(['today', '7days', '30days', '90days']),
    query('group_by').optional().isIn(['status', 'channel', 'format', 'sla_status']),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const period = req.query.period as string || '7days';
      const groupBy = req.query.group_by as string || 'status';

      const stats = await confirmationService.getConfirmationStatistics(period, groupBy);

      res.json({
        success: true,
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get SLA dashboard
router.get('/sla/dashboard',
  requirePermission(['confirmations:read']),
  [
    query('period').optional().isIn(['today', '7days', '30days', '90days']),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const period = req.query.period as string || '7days';
      const slaData = await confirmationService.getSLADashboard(period);

      res.json({
        success: true,
        data: slaData,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Export confirmations to CSV
router.get('/export/csv',
  requirePermission(['confirmations:read']),
  [
    query('status').optional().isIn(['Pending', 'Generated', 'Sent', 'Delivered', 'Failed']),
    query('from_date').optional().isISO8601(),
    query('to_date').optional().isISO8601(),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const filters = {
        status: req.query.status as string,
        from_date: req.query.from_date as string,
        to_date: req.query.to_date as string,
      };

      const csvData = await confirmationService.exportToCSV(filters);

      logger.info('Confirmations exported to CSV', {
        userId: req.user?.id,
        filters,
      });

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=confirmations_${new Date().toISOString().split('T')[0]}.csv`);
      res.send(csvData);
    } catch (error) {
      next(error);
    }
  }
);

export default router;