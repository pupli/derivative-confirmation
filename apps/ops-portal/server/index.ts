import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import session from 'express-session';
import ConnectSQLite from 'connect-sqlite3';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import path from 'path';
import dotenv from 'dotenv';
import { logger } from './utils/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';
import { authenticateToken } from './middleware/auth';

// Import routes
import authRoutes from './routes/auth';
import dashboardRoutes from './routes/dashboard';
import tradesRoutes from './routes/trades';
import confirmationsRoutes from './routes/confirmations';
import systemRoutes from './routes/system';
import reportsRoutes from './routes/reports';

// Load environment variables
dotenv.config();

const app = express();
const httpServer = createServer(app);
const port = process.env.PORT || 3006;

// WebSocket server for real-time updates
const wss = new WebSocketServer({
  server: httpServer,
  path: '/ws'
});

// Session store using SQLite
const SQLiteStore = ConnectSQLite(session);

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "fonts.googleapis.com"],
      fontSrc: ["'self'", "fonts.gstatic.com"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "ws:", "wss:"],
    },
  },
}));

// CORS configuration
app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? process.env.ALLOWED_ORIGINS?.split(',')
    : ['http://localhost:3000', 'http://localhost:3006'],
  credentials: true,
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// Session configuration
app.use(session({
  store: new SQLiteStore({
    db: 'sessions.db',
    dir: process.env.SESSION_DIR || './data',
  }),
  secret: process.env.SESSION_SECRET || 'tcp-portal-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
  },
}));

// Body parsing middleware
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging middleware
app.use(requestLogger);

// Health check endpoint (no auth required)
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'ops-portal',
    version: '1.0.0'
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', authenticateToken, dashboardRoutes);
app.use('/api/trades', authenticateToken, tradesRoutes);
app.use('/api/confirmations', authenticateToken, confirmationsRoutes);
app.use('/api/system', authenticateToken, systemRoutes);
app.use('/api/reports', authenticateToken, reportsRoutes);

// Serve static files from React build (in production)
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../client/build')));

  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../client/build/index.html'));
  });
}

// Error handling middleware
app.use(notFoundHandler);
app.use(errorHandler);

// WebSocket connection handling
wss.on('connection', (ws, req) => {
  logger.info('New WebSocket connection established', {
    userAgent: req.headers['user-agent'],
    ip: req.socket.remoteAddress,
  });

  // Send initial connection message
  ws.send(JSON.stringify({
    type: 'connection',
    message: 'Connected to Trade Confirmation Portal',
    timestamp: new Date().toISOString(),
  }));

  // Handle client messages
  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString());
      logger.info('WebSocket message received', { type: message.type });

      // Handle different message types
      switch (message.type) {
        case 'subscribe':
          // Subscribe to real-time updates
          ws.send(JSON.stringify({
            type: 'subscribed',
            channel: message.channel,
            timestamp: new Date().toISOString(),
          }));
          break;
        case 'ping':
          ws.send(JSON.stringify({
            type: 'pong',
            timestamp: new Date().toISOString(),
          }));
          break;
        default:
          logger.warn('Unknown WebSocket message type', { type: message.type });
      }
    } catch (error) {
      logger.error('Error parsing WebSocket message', { error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  ws.on('close', () => {
    logger.info('WebSocket connection closed');
  });

  ws.on('error', (error) => {
    logger.error('WebSocket error', { error: error.message });
  });
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  httpServer.close(() => {
    logger.info('Process terminated');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  httpServer.close(() => {
    logger.info('Process terminated');
    process.exit(0);
  });
});

// Start server
httpServer.listen(port, () => {
  logger.info(`Trade Confirmation Portal running on port ${port}`, {
    environment: process.env.NODE_ENV || 'development',
    port,
  });
});

export { app, wss };