import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { body, validationResult } from 'express-validator';
import { ValidationError, AuthenticationError } from '../middleware/errorHandler';
import { UserService } from '../services/UserService';
import { logger } from '../utils/logger';

const router = Router();
const userService = new UserService();

// Login endpoint
router.post('/login',
  [
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 6 }),
  ],
  async (req, res, next) => {
    try {
      // Validate request
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid input', errors.array());
      }

      const { email, password } = req.body;

      // Find user
      const user = await userService.findByEmail(email);
      if (!user) {
        throw new AuthenticationError('Invalid credentials');
      }

      // Verify password
      const isValidPassword = await bcrypt.compare(password, user.password_hash);
      if (!isValidPassword) {
        throw new AuthenticationError('Invalid credentials');
      }

      // Check if user is active
      if (!user.is_active) {
        throw new AuthenticationError('Account is disabled');
      }

      // Generate JWT token
      const token = jwt.sign(
        {
          id: user.id,
          email: user.email,
          role: user.role,
          permissions: user.permissions,
        },
        process.env.JWT_SECRET || 'your-secret-key',
        { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
      );

      // Update last login
      await userService.updateLastLogin(user.id);

      logger.info('User logged in successfully', {
        userId: user.id,
        email: user.email,
        role: user.role,
      });

      res.json({
        success: true,
        data: {
          token,
          user: {
            id: user.id,
            email: user.email,
            first_name: user.first_name,
            last_name: user.last_name,
            role: user.role,
            permissions: user.permissions,
            last_login: user.last_login,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Register endpoint (admin only in production)
router.post('/register',
  [
    body('email').isEmail().normalizeEmail(),
    body('password').isLength({ min: 8 }).matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/),
    body('first_name').isLength({ min: 2 }),
    body('last_name').isLength({ min: 2 }),
    body('role').isIn(['admin', 'operator', 'viewer']),
  ],
  async (req, res, next) => {
    try {
      // In production, only allow admin registration through seeded admin account
      if (process.env.NODE_ENV === 'production') {
        // This would typically require admin authentication
        // For now, we'll allow registration for setup purposes
      }

      // Validate request
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        throw new ValidationError('Invalid input', errors.array());
      }

      const { email, password, first_name, last_name, role } = req.body;

      // Check if user already exists
      const existingUser = await userService.findByEmail(email);
      if (existingUser) {
        throw new ValidationError('User already exists');
      }

      // Hash password
      const saltRounds = 12;
      const password_hash = await bcrypt.hash(password, saltRounds);

      // Create user
      const user = await userService.create({
        email,
        password_hash,
        first_name,
        last_name,
        role,
        is_active: true,
        permissions: userService.getDefaultPermissions(role),
      });

      logger.info('New user registered', {
        userId: user.id,
        email: user.email,
        role: user.role,
      });

      res.status(201).json({
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email,
            first_name: user.first_name,
            last_name: user.last_name,
            role: user.role,
            permissions: user.permissions,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// Logout endpoint
router.post('/logout', (req, res) => {
  // In a more complex setup, you might maintain a blacklist of tokens
  // For now, we'll rely on client-side token removal

  logger.info('User logged out', {
    sessionId: req.sessionID,
  });

  res.json({
    success: true,
    message: 'Logged out successfully',
  });
});

// Refresh token endpoint
router.post('/refresh', async (req, res, next) => {
  try {
    const { token } = req.body;

    if (!token) {
      throw new AuthenticationError('Refresh token required');
    }

    // Verify current token (even if expired)
    const secret = process.env.JWT_SECRET || 'your-secret-key';
    const decoded = jwt.verify(token, secret, { ignoreExpiration: true }) as any;

    // Get fresh user data
    const user = await userService.findById(decoded.id);
    if (!user || !user.is_active) {
      throw new AuthenticationError('User not found or inactive');
    }

    // Generate new token
    const newToken = jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        permissions: user.permissions,
      },
      secret,
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );

    res.json({
      success: true,
      data: {
        token: newToken,
        user: {
          id: user.id,
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role,
          permissions: user.permissions,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

// Get current user profile
router.get('/profile', async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      throw new AuthenticationError('Access token required');
    }

    const secret = process.env.JWT_SECRET || 'your-secret-key';
    const decoded = jwt.verify(token, secret) as any;

    const user = await userService.findById(decoded.id);
    if (!user) {
      throw new AuthenticationError('User not found');
    }

    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role,
          permissions: user.permissions,
          last_login: user.last_login,
          created_at: user.created_at,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;