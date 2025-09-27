import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

interface AuthenticatedRequest extends Request {
  source_system?: string;
  api_key_id?: string;
}

// Simple API key validation for MVP
const VALID_API_KEYS = new Map([
  ['confirmation_service_key_123', { system: 'CONFIRMATION_SERVICE', name: 'Confirmation Service' }],
  ['workflow_engine_key_456', { system: 'WORKFLOW_ENGINE', name: 'Workflow Engine' }],
  ['test_key_000', { system: 'TEST_SYSTEM', name: 'Test System' }],
  ['ops_portal_key_789', { system: 'OPS_PORTAL', name: 'Operations Portal' }],
]);

export function validateApiKey(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const apiKey = req.header('x-api-key') || req.header('authorization')?.replace('Bearer ', '');

  if (!apiKey) {
    logger.warn('Missing API key', {
      method: req.method,
      url: req.url,
      ip: req.ip,
      user_agent: req.get('User-Agent'),
    });

    res.status(401).json({
      success: false,
      error: {
        code: 'MISSING_API_KEY',
        message: 'API key is required. Provide it in x-api-key header or Authorization header',
      },
    });
    return;
  }

  const keyInfo = VALID_API_KEYS.get(apiKey);
  if (!keyInfo) {
    logger.warn('Invalid API key', {
      method: req.method,
      url: req.url,
      ip: req.ip,
      user_agent: req.get('User-Agent'),
      api_key_prefix: apiKey.substring(0, 8) + '...',
    });

    res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_API_KEY',
        message: 'Invalid API key provided',
      },
    });
    return;
  }

  // Add source system info to request
  req.source_system = keyInfo.system;
  req.api_key_id = apiKey;

  logger.debug('API key validated', {
    source_system: keyInfo.system,
    api_key_prefix: apiKey.substring(0, 8) + '...',
    method: req.method,
    url: req.url,
  });

  next();
}