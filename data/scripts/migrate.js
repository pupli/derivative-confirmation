const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'trade_confirmation.db');
const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

class DatabaseMigrator {
  constructor() {
    this.db = new sqlite3.Database(DB_PATH, (err) => {
      if (err) {
        console.error('Error opening database:', err.message);
        process.exit(1);
      }
      console.log('Connected to SQLite database:', DB_PATH);
    });
  }

  async initialize() {
    return new Promise((resolve, reject) => {
      const createMigrationsTable = `
        CREATE TABLE IF NOT EXISTS migrations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          filename TEXT UNIQUE NOT NULL,
          executed_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `;

      this.db.run(createMigrationsTable, (err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  async getExecutedMigrations() {
    return new Promise((resolve, reject) => {
      this.db.all('SELECT filename FROM migrations ORDER BY id', (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve(rows.map(row => row.filename));
        }
      });
    });
  }

  async executeMigration(filename, sql) {
    return new Promise((resolve, reject) => {
      this.db.serialize(() => {
        this.db.run('BEGIN TRANSACTION');

        this.db.exec(sql, (err) => {
          if (err) {
            this.db.run('ROLLBACK');
            reject(new Error(`Migration ${filename} failed: ${err.message}`));
            return;
          }

          this.db.run(
            'INSERT INTO migrations (filename) VALUES (?)',
            [filename],
            (err) => {
              if (err) {
                this.db.run('ROLLBACK');
                reject(new Error(`Failed to record migration ${filename}: ${err.message}`));
                return;
              }

              this.db.run('COMMIT', (err) => {
                if (err) {
                  reject(err);
                } else {
                  console.log(`✓ Migration ${filename} executed successfully`);
                  resolve();
                }
              });
            }
          );
        });
      });
    });
  }

  async runMigrations() {
    try {
      await this.initialize();

      const executedMigrations = await this.getExecutedMigrations();
      const migrationFiles = fs.readdirSync(MIGRATIONS_DIR)
        .filter(file => file.endsWith('.sql'))
        .sort();

      console.log(`Found ${migrationFiles.length} migration files`);
      console.log(`${executedMigrations.length} migrations already executed`);

      let executed = 0;
      for (const filename of migrationFiles) {
        if (executedMigrations.includes(filename)) {
          console.log(`⏭  Skipping ${filename} (already executed)`);
          continue;
        }

        const filePath = path.join(MIGRATIONS_DIR, filename);
        const sql = fs.readFileSync(filePath, 'utf8');

        console.log(`🔄 Executing migration: ${filename}`);
        await this.executeMigration(filename, sql);
        executed++;
      }

      console.log(`\n✅ Migration complete! ${executed} new migrations executed.`);
    } catch (error) {
      console.error('❌ Migration failed:', error.message);
      process.exit(1);
    }
  }

  close() {
    this.db.close((err) => {
      if (err) {
        console.error('Error closing database:', err.message);
      } else {
        console.log('Database connection closed.');
      }
    });
  }
}

// Run migrations if this script is executed directly
if (require.main === module) {
  const migrator = new DatabaseMigrator();

  migrator.runMigrations().finally(() => {
    migrator.close();
  });
}

module.exports = DatabaseMigrator;