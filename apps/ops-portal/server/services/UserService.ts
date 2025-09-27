import sqlite3 from 'sqlite3';
import { promisify } from 'util';
import path from 'path';
import { logger } from '../utils/logger';

export interface User {
  id: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  role: 'admin' | 'operator' | 'viewer';
  permissions: string[];
  is_active: boolean;
  last_login?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface CreateUserData {
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  role: 'admin' | 'operator' | 'viewer';
  permissions: string[];
  is_active: boolean;
}

export class UserService {
  private db: sqlite3.Database;
  private dbPath: string;

  constructor() {
    this.dbPath = process.env.USER_DB_PATH || path.join(process.cwd(), 'data', 'portal_users.db');
    this.db = new sqlite3.Database(this.dbPath);
    this.initializeDatabase();
  }

  private async initializeDatabase(): Promise<void> {
    const runAsync = promisify(this.db.run.bind(this.db));

    try {
      // Create users table
      await runAsync(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          first_name TEXT NOT NULL,
          last_name TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('admin', 'operator', 'viewer')),
          permissions TEXT NOT NULL, -- JSON array
          is_active BOOLEAN DEFAULT 1,
          last_login DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      // Create sessions table for express-session
      await runAsync(`
        CREATE TABLE IF NOT EXISTS sessions (
          sid TEXT PRIMARY KEY,
          sess TEXT NOT NULL,
          expire INTEGER NOT NULL
        )
      `);

      // Create audit log table
      await runAsync(`
        CREATE TABLE IF NOT EXISTS user_audit_log (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          action TEXT NOT NULL,
          details TEXT, -- JSON
          ip_address TEXT,
          user_agent TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users (id)
        )
      `);

      logger.info('User database initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize user database', { error: error instanceof Error ? error.message : 'Unknown error' });
      throw error;
    }
  }

  async findById(id: string): Promise<User | null> {
    const getAsync = promisify(this.db.get.bind(this.db));

    try {
      const row = await getAsync('SELECT * FROM users WHERE id = ?', [id]) as any;

      if (!row) return null;

      return this.mapRowToUser(row);
    } catch (error) {
      logger.error('Failed to find user by ID', { error: error instanceof Error ? error.message : 'Unknown error', userId: id });
      throw error;
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    const getAsync = promisify(this.db.get.bind(this.db));

    try {
      const row = await getAsync('SELECT * FROM users WHERE email = ?', [email]) as any;

      if (!row) return null;

      return this.mapRowToUser(row);
    } catch (error) {
      logger.error('Failed to find user by email', { error: error instanceof Error ? error.message : 'Unknown error', email });
      throw error;
    }
  }

  async create(userData: CreateUserData): Promise<User> {
    const runAsync = promisify(this.db.run.bind(this.db));
    const { v4: uuidv4 } = require('uuid');

    const userId = uuidv4();
    const now = new Date().toISOString();

    try {
      await runAsync(`
        INSERT INTO users (
          id, email, password_hash, first_name, last_name, role, permissions, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        userId,
        userData.email,
        userData.password_hash,
        userData.first_name,
        userData.last_name,
        userData.role,
        JSON.stringify(userData.permissions),
        userData.is_active ? 1 : 0,
        now,
        now
      ]);

      const user = await this.findById(userId);
      if (!user) {
        throw new Error('Failed to create user');
      }

      logger.info('User created successfully', { userId, email: userData.email, role: userData.role });
      return user;
    } catch (error) {
      logger.error('Failed to create user', { error: error instanceof Error ? error.message : 'Unknown error', email: userData.email });
      throw error;
    }
  }

  async updateLastLogin(userId: string): Promise<void> {
    const runAsync = promisify(this.db.run.bind(this.db));

    try {
      await runAsync(
        'UPDATE users SET last_login = ?, updated_at = ? WHERE id = ?',
        [new Date().toISOString(), new Date().toISOString(), userId]
      );

      logger.info('User last login updated', { userId });
    } catch (error) {
      logger.error('Failed to update last login', { error: error instanceof Error ? error.message : 'Unknown error', userId });
      throw error;
    }
  }

  async listUsers(limit: number = 50, offset: number = 0): Promise<{ users: User[], total: number }> {
    const getAsync = promisify(this.db.get.bind(this.db));
    const allAsync = promisify(this.db.all.bind(this.db));

    try {
      const countResult = await getAsync('SELECT COUNT(*) as count FROM users') as any;
      const total = countResult.count;

      const rows = await allAsync(
        'SELECT * FROM users ORDER BY created_at DESC LIMIT ? OFFSET ?',
        [limit, offset]
      ) as any[];

      const users = rows.map(row => this.mapRowToUser(row));

      return { users, total };
    } catch (error) {
      logger.error('Failed to list users', { error: error instanceof Error ? error.message : 'Unknown error' });
      throw error;
    }
  }

  async updateUserStatus(userId: string, isActive: boolean): Promise<void> {
    const runAsync = promisify(this.db.run.bind(this.db));

    try {
      await runAsync(
        'UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?',
        [isActive ? 1 : 0, new Date().toISOString(), userId]
      );

      logger.info('User status updated', { userId, isActive });
    } catch (error) {
      logger.error('Failed to update user status', { error: error instanceof Error ? error.message : 'Unknown error', userId });
      throw error;
    }
  }

  getDefaultPermissions(role: string): string[] {
    const permissions: Record<string, string[]> = {
      admin: [
        'system:read',
        'system:write',
        'users:read',
        'users:write',
        'trades:read',
        'trades:write',
        'confirmations:read',
        'confirmations:write',
        'reports:read',
        'reports:write',
        'dashboard:read'
      ],
      operator: [
        'system:read',
        'trades:read',
        'trades:write',
        'confirmations:read',
        'confirmations:write',
        'reports:read',
        'dashboard:read'
      ],
      viewer: [
        'trades:read',
        'confirmations:read',
        'reports:read',
        'dashboard:read'
      ]
    };

    return permissions[role] || permissions.viewer;
  }

  private mapRowToUser(row: any): User {
    return {
      id: row.id,
      email: row.email,
      password_hash: row.password_hash,
      first_name: row.first_name,
      last_name: row.last_name,
      role: row.role,
      permissions: JSON.parse(row.permissions),
      is_active: Boolean(row.is_active),
      last_login: row.last_login ? new Date(row.last_login) : undefined,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }

  async close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) {
          logger.error('Failed to close user database', { error: err.message });
          reject(err);
        } else {
          logger.info('User database connection closed');
          resolve();
        }
      });
    });
  }
}