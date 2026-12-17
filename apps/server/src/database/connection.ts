import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { runMigrations, type AppliedMigration } from './migrations.js';
import { schema } from './schema.js';

export type TavernaDatabase = BetterSQLite3Database<typeof schema>;

export interface DatabaseHandle {
  readonly sqlite: Database.Database;
  readonly db: TavernaDatabase;
  readonly path: string;
  readonly appliedMigrations: AppliedMigration[];
  close(): void;
}

export function resolveDatabasePath(explicitPath?: string): string {
  const configured = explicitPath ?? process.env.DATABASE_PATH ?? './data/taverna.db';
  if (configured === ':memory:') return ':memory:';
  return path.resolve(configured);
}

/**
 * Abre o banco SQLite local, configura pragmas de integridade e aplica migrações pendentes.
 */
export function openDatabase(databasePath?: string): DatabaseHandle {
  const resolvedPath = resolveDatabasePath(databasePath);

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const sqlite = new Database(resolvedPath);
  sqlite.pragma('foreign_keys = ON');
  if (resolvedPath !== ':memory:') {
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('busy_timeout = 5000');
  }

  const appliedMigrations = runMigrations(sqlite);
  const db = drizzle(sqlite, { schema });

  return {
    sqlite,
    db,
    path: resolvedPath,
    appliedMigrations,
    close() {
      if (sqlite.open) {
        sqlite.close();
      }
    },
  };
}
