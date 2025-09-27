import sqlite3 from 'sqlite3';
import path from 'path';
import { logger } from '../utils/logger';
import { DatabaseError } from '../middleware/errorHandler';

export class DatabaseService {
  private static instance: DatabaseService;
  private db: sqlite3.Database | null = null;
  private readonly dbPath: string;

  private constructor() {
    this.dbPath = process.env.DB_PATH || path.join(process.cwd(), '../../data/trade_confirmation.db');
  }

  public static getInstance(): DatabaseService {
    if (!DatabaseService.instance) {
      DatabaseService.instance = new DatabaseService();
    }
    return DatabaseService.instance;
  }

  public async initialize(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(this.dbPath, (err) => {
        if (err) {
          logger.error('Failed to connect to database', {
            error: err.message,
            dbPath: this.dbPath,
          });
          reject(new DatabaseError('Failed to connect to database', { error: err.message }));
        } else {
          logger.info('Connected to SQLite database', {
            dbPath: this.dbPath,
          });

          // Enable foreign keys
          this.db!.run('PRAGMA foreign_keys = ON', (err) => {
            if (err) {
              reject(new DatabaseError('Failed to enable foreign keys', { error: err.message }));
            } else {
              resolve();
            }
          });
        }
      });
    });
  }

  public async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new DatabaseError('Database not initialized'));
        return;
      }

      this.db.all(sql, params, (err, rows) => {
        if (err) {
          logger.error('Database query failed', {
            error: err.message,
            sql,
            params,
          });
          reject(new DatabaseError('Database query failed', { error: err.message, sql }));
        } else {
          resolve(rows as T[]);
        }
      });
    });
  }

  public async run(sql: string, params: any[] = []): Promise<{ lastID?: number; changes: number }> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new DatabaseError('Database not initialized'));
        return;
      }

      this.db.run(sql, params, function(err) {
        if (err) {
          logger.error('Database run failed', {
            error: err.message,
            sql,
            params,
          });
          reject(new DatabaseError('Database operation failed', { error: err.message, sql }));
        } else {
          resolve({
            lastID: this.lastID,
            changes: this.changes,
          });
        }
      });
    });
  }

  public async get<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new DatabaseError('Database not initialized'));
        return;
      }

      this.db.get(sql, params, (err, row) => {
        if (err) {
          logger.error('Database get failed', {
            error: err.message,
            sql,
            params,
          });
          reject(new DatabaseError('Database query failed', { error: err.message, sql }));
        } else {
          resolve(row as T);
        }
      });
    });
  }

  public async beginTransaction(): Promise<void> {
    await this.run('BEGIN TRANSACTION');
  }

  public async commit(): Promise<void> {
    await this.run('COMMIT');
  }

  public async rollback(): Promise<void> {
    await this.run('ROLLBACK');
  }

  public async close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.db) {
        this.db.close((err) => {
          if (err) {
            logger.error('Error closing database', { error: err.message });
          } else {
            logger.info('Database connection closed');
          }
          this.db = null;
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  public async healthCheck(): Promise<{ status: 'healthy' | 'unhealthy'; message?: string }> {
    try {
      await this.query('SELECT 1 as health_check');
      return { status: 'healthy' };
    } catch (error) {
      return {
        status: 'unhealthy',
        message: error instanceof Error ? error.message : 'Unknown database error',
      };
    }
  }
}