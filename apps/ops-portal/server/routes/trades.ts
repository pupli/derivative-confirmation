import { Router } from 'express';
import { query, param, validationResult } from 'express-validator';
import { AuthenticatedRequest, requirePermission } from '../middleware/auth';
import { TradeService } from '../services/TradeService';
import { ValidationError } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

const router = Router();
const tradeService = new TradeService();

// Get all trades with filtering and pagination
router.get('/',
  requirePermission(['trades:read']),
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['Pending', 'Confirmed', 'Failed', 'Cancelled']),
    query('product_type').optional().isString(),
    query('currency').optional().isString(),
    query('from_date').optional().isISO8601(),
    query('to_date').optional().isISO8601(),
    query('search').optional().isString(),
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
        product_type: req.query.product_type as string,
        currency: req.query.currency as string,
        from_date: req.query.from_date as string,
        to_date: req.query.to_date as string,
        search: req.query.search as string,
      };

      const result = await tradeService.getTrades(filters, limit, offset);

      logger.info('Trades retrieved', {
        userId: req.user?.id,
        page,
        limit,
        total: result.total,
        filters,
      });

      res.json({
        success: true,
        data: {
          trades: result.trades,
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

// Get trade by ID
router.get('/:tradeId',
  requirePermission(['trades:read']),
  [
    param('tradeId').isString().isLength({ min: 1 }),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid trade ID', errors.array());
      }

      const { tradeId } = req.params;
      const trade = await tradeService.getTradeById(tradeId);

      if (!trade) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'Trade not found',
          },
        });
      }

      // Get related confirmations
      const confirmations = await tradeService.getTradeConfirmations(tradeId);

      logger.info('Trade details retrieved', {
        userId: req.user?.id,
        tradeId,
      });

      res.json({
        success: true,
        data: {
          trade,
          confirmations,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get trade history/audit trail
router.get('/:tradeId/history',
  requirePermission(['trades:read']),
  [
    param('tradeId').isString().isLength({ min: 1 }),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid trade ID', errors.array());
      }

      const { tradeId } = req.params;
      const history = await tradeService.getTradeHistory(tradeId);

      res.json({
        success: true,
        data: history,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Search trades
router.get('/search/:searchTerm',
  requirePermission(['trades:read']),
  [
    param('searchTerm').isString().isLength({ min: 2 }),
    query('limit').optional().isInt({ min: 1, max: 50 }),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid search parameters', errors.array());
      }

      const { searchTerm } = req.params;
      const limit = parseInt(req.query.limit as string) || 20;

      const results = await tradeService.searchTrades(searchTerm, limit);

      logger.info('Trade search performed', {
        userId: req.user?.id,
        searchTerm,
        resultCount: results.length,
      });

      res.json({
        success: true,
        data: results,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get trade statistics
router.get('/stats/summary',
  requirePermission(['trades:read']),
  [
    query('period').optional().isIn(['today', '7days', '30days', '90days']),
    query('group_by').optional().isIn(['status', 'product_type', 'currency', 'trader']),
  ],
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const period = req.query.period as string || '7days';
      const groupBy = req.query.group_by as string || 'status';

      const stats = await tradeService.getTradeStatistics(period, groupBy);

      res.json({
        success: true,
        data: stats,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Export trades to CSV
router.get('/export/csv',
  requirePermission(['trades:read']),
  [
    query('status').optional().isIn(['Pending', 'Confirmed', 'Failed', 'Cancelled']),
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

      const csvData = await tradeService.exportToCSV(filters);

      logger.info('Trades exported to CSV', {
        userId: req.user?.id,
        filters,
      });

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=trades_${new Date().toISOString().split('T')[0]}.csv`);
      res.send(csvData);
    } catch (error) {
      next(error);
    }
  }
);

export default router;