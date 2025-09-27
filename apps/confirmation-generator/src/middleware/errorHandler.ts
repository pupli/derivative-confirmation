import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

export interface AppError extends Error {
  statusCode?: number;
  code?: string;
  details?: Record<string, any>;
}

export class ValidationError extends Error implements AppError {
  statusCode = 400;
  code = 'VALIDATION_ERROR';
  details: Record<string, any>;

  constructor(message: string, details: Record<string, any> = {}) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}

export class TemplateError extends Error implements AppError {
  statusCode = 500;
  code = 'TEMPLATE_ERROR';
  details: Record<string, any>;

  constructor(message: string, details: Record<string, any> = {}) {
    super(message);
    this.name = 'TemplateError';
    this.details = details;
  }
}

export class GenerationError extends Error implements AppError {
  statusCode = 500;
  code = 'GENERATION_ERROR';
  details: Record<string, any>;

  constructor(message: string, details: Record<string, any> = {}) {
    super(message);
    this.name = 'GenerationError';
    this.details = details;
  }
}

export class DatabaseError extends Error implements AppError {
  statusCode = 500;
  code = 'DATABASE_ERROR';
  details: Record<string, any>;

  constructor(message: string, details: Record<string, any> = {}) {
    super(message);
    this.name = 'DatabaseError';
    this.details = details;
  }
}

export function errorHandler(
  error: AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode = error.statusCode || 500;
  const code = error.code || 'INTERNAL_SERVER_ERROR';

  // Log error
  logger.error('Request error', {
    error: error.message,
    stack: error.stack,
    statusCode,
    code,
    details: error.details,
    method: req.method,
    url: req.url,
    headers: req.headers,
    body: req.body,
    query: req.query,
    params: req.params,
  });

  // Send error response
  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message: error.message,
      details: error.details,
    },
    metadata: {
      timestamp: new Date().toISOString(),
      request_id: res.getHeader('x-request-id'),
    },
  });
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<any>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}