import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const requestId = uuidv4();
  const startTime = Date.now();

  // Add request ID to headers
  res.setHeader('x-request-id', requestId);

  // Log incoming request
  logger.info('Incoming request', {
    request_id: requestId,
    method: req.method,
    url: req.url,
    user_agent: req.get('User-Agent'),
    ip: req.ip,
    content_length: req.get('Content-Length'),
  });

  // Override res.end to log response
  const originalEnd = res.end;
  res.end = function(chunk?: any, encoding?: any): any {
    const duration = Date.now() - startTime;

    logger.info('Request completed', {
      request_id: requestId,
      method: req.method,
      url: req.url,
      status_code: res.statusCode,
      duration_ms: duration,
      content_length: res.get('Content-Length'),
    });

    return originalEnd.call(this, chunk, encoding);
  };

  next();
}