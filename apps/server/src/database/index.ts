export { openDatabase, resolveDatabasePath, type DatabaseHandle, type TavernaDatabase } from './connection.js';
export { MIGRATIONS, runMigrations, type AppliedMigration, type MigrationDefinition } from './migrations.js';
export {
  achievements,
  matchEvents,
  matchPlayers,
  matches,
  playerStatistics,
  players,
  schema,
  sessions,
} from './schema.js';
