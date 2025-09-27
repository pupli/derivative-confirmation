import { Router, Request, Response } from 'express';
import { TradeService } from '../services/TradeService';
import { validateTradeRequest, validateBusinessRules } from '../validators/tradeValidator';
import { asyncHandler } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

interface AuthenticatedRequest extends Request {
  source_system?: string;
  api_key_id?: string;
}

const router = Router();
const tradeService = new TradeService();

// POST /api/v1/trades - Create a new trade
router.post('/', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const requestId = (res.getHeader('x-request-id') as string) || 'unknown';

  logger.info('Processing trade creation request', {
    request_id: requestId,
    source_system: req.source_system,
    body_size: JSON.stringify(req.body).length,
  });

  // Validate request payload
  const validatedTrade = validateTradeRequest(req.body);

  // Validate business rules
  validateBusinessRules(validatedTrade);

  // Create trade
  const createdTrade = await tradeService.createTrade(
    validatedTrade,
    req.source_system || 'unknown'
  );

  logger.info('Trade created successfully', {
    request_id: requestId,
    trade_id: createdTrade.trade_id,
    source_system: req.source_system,
    product_type: createdTrade.product_type,
  });

  res.status(201).json({
    success: true,
    data: {
      trade_id: createdTrade.trade_id,
      status: createdTrade.status,
      version: createdTrade.version,
      created_at: createdTrade.created_at,
    },
    metadata: {
      timestamp: new Date().toISOString(),
      request_id: requestId,
    },
  });
}));

// GET /api/v1/trades/:tradeId - Get trade by ID
router.get('/:tradeId', asyncHandler(async (req: Request, res: Response) => {
  const { tradeId } = req.params;
  const requestId = (res.getHeader('x-request-id') as string) || 'unknown';

  logger.info('Processing trade retrieval request', {
    request_id: requestId,
    trade_id: tradeId,
  });

  const trade = await tradeService.findById(tradeId || '');

  if (!trade) {
    logger.warn('Trade not found', {
      request_id: requestId,
      trade_id: tradeId,
    });

    res.status(404).json({
      success: false,
      error: {
        code: 'TRADE_NOT_FOUND',
        message: `Trade with ID ${tradeId} not found`,
      },
      metadata: {
        timestamp: new Date().toISOString(),
        request_id: requestId,
      },
    });
    return;
  }

  logger.info('Trade retrieved successfully', {
    request_id: requestId,
    trade_id: tradeId,
    status: trade.status,
  });

  res.json({
    success: true,
    data: trade,
    metadata: {
      timestamp: new Date().toISOString(),
      request_id: requestId,
    },
  });
}));

// PUT /api/v1/trades/:tradeId/status - Update trade status
router.put('/:tradeId/status', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { tradeId } = req.params;
  const { status, reason } = req.body;
  const requestId = (res.getHeader('x-request-id') as string) || 'unknown';

  if (!status || !['Pending', 'Confirmed', 'Rejected', 'Cancelled', 'Amended'].includes(status)) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_STATUS',
        message: 'Valid status is required (Pending, Confirmed, Rejected, Cancelled, Amended)',
      },
    });
    return;
  }

  logger.info('Processing trade status update', {
    request_id: requestId,
    trade_id: tradeId,
    new_status: status,
    reason,
    source_system: req.source_system,
  });

  // Check if trade exists
  const existingTrade = await tradeService.findById(tradeId || '');
  if (!existingTrade) {
    res.status(404).json({
      success: false,
      error: {
        code: 'TRADE_NOT_FOUND',
        message: `Trade with ID ${tradeId} not found`,
      },
    });
    return;
  }

  await tradeService.updateTradeStatus(tradeId || '', status, req.source_system || 'unknown', reason);

  logger.info('Trade status updated successfully', {
    request_id: requestId,
    trade_id: tradeId,
    previous_status: existingTrade.status,
    new_status: status,
  });

  res.json({
    success: true,
    data: {
      trade_id: tradeId,
      previous_status: existingTrade.status,
      new_status: status,
      updated_at: new Date().toISOString(),
    },
    metadata: {
      timestamp: new Date().toISOString(),
      request_id: requestId,
    },
  });
}));

// POST /api/v1/trades/batch - Batch trade creation
router.post('/batch', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { trades } = req.body;
  const requestId = (res.getHeader('x-request-id') as string) || 'unknown';

  if (!Array.isArray(trades) || trades.length === 0) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_BATCH_REQUEST',
        message: 'trades array is required and must not be empty',
      },
    });
    return;
  }

  if (trades.length > 100) {
    res.status(400).json({
      success: false,
      error: {
        code: 'BATCH_SIZE_EXCEEDED',
        message: 'Maximum batch size is 100 trades',
      },
    });
    return;
  }

  logger.info('Processing batch trade creation', {
    request_id: requestId,
    source_system: req.source_system,
    batch_size: trades.length,
  });

  const results = [];
  const errors = [];

  for (let i = 0; i < trades.length; i++) {
    try {
      const validatedTrade = validateTradeRequest(trades[i]);
      validateBusinessRules(validatedTrade);

      const createdTrade = await tradeService.createTrade(
        validatedTrade,
        req.source_system || 'unknown'
      );

      results.push({
        index: i,
        success: true,
        trade_id: createdTrade.trade_id,
        status: createdTrade.status,
      });
    } catch (error) {
      errors.push({
        index: i,
        success: false,
        error: {
          code: error instanceof Error ? error.constructor.name : 'UNKNOWN_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error',
        },
      });
    }
  }

  const successCount = results.length;
  const errorCount = errors.length;

  logger.info('Batch trade creation completed', {
    request_id: requestId,
    total_trades: trades.length,
    success_count: successCount,
    error_count: errorCount,
  });

  res.status(successCount > 0 ? 201 : 400).json({
    success: errorCount === 0,
    data: {
      total_processed: trades.length,
      successful: successCount,
      failed: errorCount,
      results: results,
      errors: errors,
    },
    metadata: {
      timestamp: new Date().toISOString(),
      request_id: requestId,
    },
  });
}));

export { router as tradeRoutes };