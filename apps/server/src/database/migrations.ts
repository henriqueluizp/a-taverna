import type Database from 'better-sqlite3';

export interface MigrationDefinition {
  version: string;
  name: string;
  sql: string;
}

/**
 * Migrações SQL versionadas de A Taverna (espelhadas em src/database/migrations/*.sql).
 * Embutidas no bundle para funcionar tanto em desenvolvimento quanto em produção (tsup/Docker)
 * sem depender do diretório de trabalho.
 */
export const MIGRATIONS: readonly MigrationDefinition[] = [
  {
    version: '0001',
    name: 'initial_schema',
    sql: `
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY NOT NULL,
  device_token_hash TEXT NOT NULL UNIQUE,
  nickname TEXT NOT NULL,
  avatar TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  room_code TEXT,
  last_seen INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_player_id ON sessions(player_id);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY NOT NULL,
  room_code TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'classico',
  is_competitive INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL,
  winner_player_id TEXT NOT NULL,
  winner_nickname TEXT NOT NULL,
  winner_is_bot INTEGER NOT NULL DEFAULT 0,
  total_rounds INTEGER NOT NULL DEFAULT 1,
  player_count INTEGER NOT NULL,
  human_count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_matches_finished_at ON matches(finished_at);
CREATE INDEX IF NOT EXISTS idx_matches_is_competitive ON matches(is_competitive);

CREATE TABLE IF NOT EXISTS match_players (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  nickname TEXT NOT NULL,
  avatar TEXT NOT NULL,
  is_bot INTEGER NOT NULL,
  bot_difficulty TEXT,
  bot_personality TEXT,
  placement INTEGER NOT NULL,
  won INTEGER NOT NULL,
  bluffs INTEGER NOT NULL DEFAULT 0,
  bluffs_succeeded INTEGER NOT NULL DEFAULT 0,
  challenges_correct INTEGER NOT NULL DEFAULT 0,
  challenges_wrong INTEGER NOT NULL DEFAULT 0,
  gold_earned INTEGER NOT NULL DEFAULT 0,
  eliminations INTEGER NOT NULL DEFAULT 0,
  final_influence INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_match_players_match_id ON match_players(match_id);
CREATE INDEX IF NOT EXISTS idx_match_players_player_id ON match_players(player_id);

CREATE TABLE IF NOT EXISTS match_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_match_events_match_id ON match_events(match_id);

CREATE TABLE IF NOT EXISTS player_statistics (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  bluffs INTEGER NOT NULL DEFAULT 0,
  bluffs_succeeded INTEGER NOT NULL DEFAULT 0,
  challenges_correct INTEGER NOT NULL DEFAULT 0,
  challenges_wrong INTEGER NOT NULL DEFAULT 0,
  current_streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  gold_earned INTEGER NOT NULL DEFAULT 0,
  eliminations INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_player_statistics_player_category
  ON player_statistics(player_id, category);
CREATE INDEX IF NOT EXISTS idx_player_statistics_category_wins
  ON player_statistics(category, wins);

CREATE TABLE IF NOT EXISTS achievements (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL,
  match_id TEXT REFERENCES matches(id) ON DELETE SET NULL,
  unlocked_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_achievements_player_achievement
  ON achievements(player_id, achievement_id);
CREATE INDEX IF NOT EXISTS idx_achievements_player_id
  ON achievements(player_id);
`,
  },
];

export interface AppliedMigration {
  version: string;
  name: string;
  appliedAt: number;
}

/**
 * Aplica automaticamente migrações SQLite pendentes em ordem de versão,
 * registrando o histórico na tabela `schema_migrations`.
 */
export function runMigrations(sqlite: Database.Database): AppliedMigration[] {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = sqlite
    .prepare('SELECT version FROM schema_migrations')
    .all() as Array<{ version: string }>;
  const appliedSet = new Set(appliedRows.map((r) => r.version));

  const newlyApplied: AppliedMigration[] = [];

  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) continue;

    const appliedAt = Date.now();
    const runTx = sqlite.transaction(() => {
      sqlite.exec(migration.sql);
      sqlite
        .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(migration.version, migration.name, appliedAt);
    });
    runTx();

    newlyApplied.push({
      version: migration.version,
      name: migration.name,
      appliedAt,
    });
  }

  return newlyApplied;
}
