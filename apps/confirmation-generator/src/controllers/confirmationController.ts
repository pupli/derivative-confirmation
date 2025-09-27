import { Router, Request, Response } from 'express';
import { ConfirmationService } from '../services/ConfirmationService';
import { CreateConfirmationRequest } from '@tcp/types';
import { asyncHandler } from '../middleware/errorHandler';
import { logger } from '../utils/logger';

interface AuthenticatedRequest extends Request {
  source_system?: string;
  api_key_id?: string;
}

const router = Router();
const confirmationService = new ConfirmationService();

// Initialize service
confirmationService.initialize().catch(error => {
  logger.error('Failed to initialize confirmation service', {
    error: error instanceof Error ? error.message : 'Unknown error',
  });
});

// POST /api/v1/confirmations - Generate a new confirmation
router.post('/', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const requestId = (res.getHeader('x-request-id') as string) || 'unknown';
  const { trade_id, ...confirmationRequest } = req.body;

  if (!trade_id) {
    res.status(400).json({
      success: false,
      error: {
        code: 'MISSING_TRADE_ID',
        message: 'trade_id is required',
      },
    });
    return;
  }

  logger.info('Processing confirmation generation request', {
    request_id: requestId,
    trade_id,
    channel: confirmationRequest.channel,
    format: confirmationRequest.format,
    source_system: req.source_system,
  });

  // Validate request
  const validatedRequest: CreateConfirmationRequest = {
    channel: confirmationRequest.channel || 'Portal',
    format: confirmationRequest.format || 'PDF',
    template_id: confirmationRequest.template_id,
    recipient: {
      client_id: confirmationRequest.recipient?.client_id || 'unknown',
      contact_info: confirmationRequest.recipient?.contact_info,
      preferences: confirmationRequest.recipient?.preferences,
    },
    sla_deadline: confirmationRequest.sla_deadline,
    metadata: confirmationRequest.metadata,
  };

  const result = await confirmationService.createConfirmation(
    trade_id,
    validatedRequest,
    req.source_system
  );

  logger.info('Confirmation generated successfully', {
    request_id: requestId,
    trade_id,
    conf_id: result.confirmation.conf_id,
    channel: result.confirmation.channel,
    format: result.confirmation.format,
    payload_uri: result.confirmation.payload_uri,
  });

  res.status(201).json({
    success: true,
    data: {
      conf_id: result.confirmation.conf_id,
      trade_id: result.confirmation.trade_id,
      channel: result.confirmation.channel,
      format: result.confirmation.format,
      delivery_status: result.confirmation.delivery_status,
      payload_uri: result.confirmation.payload_uri,
      sla_deadline: result.confirmation.sla?.deadline,
      created_at: result.confirmation.created_at,
    },
    metadata: {
      timestamp: new Date().toISOString(),
      request_id: requestId,
      artifacts: {
        pdf_size: result.artifacts.pdf?.size,
        checksum: result.artifacts.metadata.checksum,
        generator_version: result.artifacts.metadata.generator_version,
      },
    },
  });
}));

// GET /api/v1/confirmations/:confId - Get confirmation by ID
router.get('/:confId', asyncHandler(async (req: Request, res: Response) => {
  const { confId } = req.params;
  const requestId = (res.getHeader('x-request-id') as string) || 'unknown';

  logger.info('Processing confirmation retrieval request', {
    request_id: requestId,
    conf_id: confId,
  });

  const confirmation = await confirmationService.findConfirmationById(confId || '');

  if (!confirmation) {
    logger.warn('Confirmation not found', {
      request_id: requestId,
      conf_id: confId,
    });

    res.status(404).json({
      success: false,
      error: {
        code: 'CONFIRMATION_NOT_FOUND',
        message: `Confirmation with ID ${confId} not found`,
      },
      metadata: {
        timestamp: new Date().toISOString(),
        request_id: requestId,
      },
    });
    return;
  }

  logger.info('Confirmation retrieved successfully', {
    request_id: requestId,
    conf_id: confId,
    trade_id: confirmation.trade_id,
    status: confirmation.delivery_status,
  });

  res.json({
    success: true,
    data: confirmation,
    metadata: {
      timestamp: new Date().toISOString(),
      request_id: requestId,
    },
  });
}));

// GET /api/v1/confirmations/trade/:tradeId - Get confirmations by trade ID
router.get('/trade/:tradeId', asyncHandler(async (req: Request, res: Response) => {
  const { tradeId } = req.params;
  const requestId = (res.getHeader('x-request-id') as string) || 'unknown';

  logger.info('Processing confirmations retrieval by trade ID', {
    request_id: requestId,
    trade_id: tradeId,
  });

  const confirmations = await confirmationService.findConfirmationsByTradeId(tradeId || '');

  logger.info('Confirmations retrieved successfully', {
    request_id: requestId,
    trade_id: tradeId,
    count: confirmations.length,
  });

  res.json({
    success: true,
    data: {
      trade_id: tradeId,
      confirmations,
      count: confirmations.length,
    },
    metadata: {
      timestamp: new Date().toISOString(),
      request_id: requestId,
    },
  });
}));

// PUT /api/v1/confirmations/:confId/delivery-status - Update delivery status
router.put('/:confId/delivery-status', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { confId } = req.params;
  const { status, error_message } = req.body;
  const requestId = (res.getHeader('x-request-id') as string) || 'unknown';

  if (!status || !['Pending', 'Sent', 'Delivered', 'Failed', 'Rejected'].includes(status)) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_STATUS',
        message: 'Valid delivery status is required (Pending, Sent, Delivered, Failed, Rejected)',
      },
    });
    return;
  }

  logger.info('Processing delivery status update', {
    request_id: requestId,
    conf_id: confId,
    new_status: status,
    source_system: req.source_system,
  });

  await confirmationService.updateDeliveryStatus(
    confId || '',
    status,
    new Date(),
    error_message
  );

  logger.info('Delivery status updated successfully', {
    request_id: requestId,
    conf_id: confId,
    new_status: status,
  });

  res.json({
    success: true,
    data: {
      conf_id: confId,
      new_status: status,
      updated_at: new Date().toISOString(),
    },
    metadata: {
      timestamp: new Date().toISOString(),
      request_id: requestId,
    },
  });
}));

// POST /api/v1/confirmations/batch - Batch confirmation generation
router.post('/batch', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { confirmations } = req.body;
  const requestId = (res.getHeader('x-request-id') as string) || 'unknown';

  if (!Array.isArray(confirmations) || confirmations.length === 0) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_BATCH_REQUEST',
        message: 'confirmations array is required and must not be empty',
      },
    });
    return;
  }

  if (confirmations.length > 50) {
    res.status(400).json({
      success: false,
      error: {
        code: 'BATCH_SIZE_EXCEEDED',
        message: 'Maximum batch size is 50 confirmations',
      },
    });
    return;
  }

  logger.info('Processing batch confirmation generation', {
    request_id: requestId,
    source_system: req.source_system,
    batch_size: confirmations.length,
  });

  const results = [];
  const errors = [];

  for (let i = 0; i < confirmations.length; i++) {
    try {
      const { trade_id, ...confirmationRequest } = confirmations[i];

      const validatedRequest: CreateConfirmationRequest = {
        channel: confirmationRequest.channel || 'Portal',
        format: confirmationRequest.format || 'PDF',
        template_id: confirmationRequest.template_id,
        recipient: {
          client_id: confirmationRequest.recipient?.client_id || 'unknown',
          contact_info: confirmationRequest.recipient?.contact_info,
          preferences: confirmationRequest.recipient?.preferences,
        },
        sla_deadline: confirmationRequest.sla_deadline,
        metadata: confirmationRequest.metadata,
      };

      const result = await confirmationService.createConfirmation(
        trade_id,
        validatedRequest,
        req.source_system
      );

      results.push({
        index: i,
        success: true,
        conf_id: result.confirmation.conf_id,
        trade_id: result.confirmation.trade_id,
        delivery_status: result.confirmation.delivery_status,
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

  logger.info('Batch confirmation generation completed', {
    request_id: requestId,
    total_confirmations: confirmations.length,
    success_count: successCount,
    error_count: errorCount,
  });

  res.status(successCount > 0 ? 201 : 400).json({
    success: errorCount === 0,
    data: {
      total_processed: confirmations.length,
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

export { router as confirmationRoutes };