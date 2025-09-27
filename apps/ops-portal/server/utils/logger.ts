import winston from 'winston';

const logLevel = process.env.LOG_LEVEL || 'info';
const environment = process.env.NODE_ENV || 'development';

// Custom format for structured logging
const logFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss.SSS'
  }),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, service, ...meta }) => {
    return JSON.stringify({
      timestamp,
      level,
      message,
      service: service || 'ops-portal',
      environment,
      ...meta
    });
  })
);

// Console format for development
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.simple(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
    return `${timestamp} [${level}]: ${message} ${metaStr}`;
  })
);

// Create logger instance
export const logger = winston.createLogger({
  level: logLevel,
  format: logFormat,
  defaultMeta: {
    service: 'ops-portal',
    environment
  },
  transports: [
    // Console transport
    new winston.transports.Console({
      format: environment === 'development' ? consoleFormat : logFormat
    }),

    // File transports
    new winston.transports.File({
      filename: 'logs/ops-portal-error.log',
      level: 'error'
    }),
    new winston.transports.File({
      filename: 'logs/ops-portal-combined.log'
    })
  ],

  // Handle uncaught exceptions
  exceptionHandlers: [
    new winston.transports.File({ filename: 'logs/ops-portal-exceptions.log' })
  ],

  // Handle unhandled rejections
  rejectionHandlers: [
    new winston.transports.File({ filename: 'logs/ops-portal-rejections.log' })
  ]
});

// Ensure logs directory exists
import fs from 'fs';
import path from 'path';

const logsDir = path.join(process.cwd(), 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

export default logger;