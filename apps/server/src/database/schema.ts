import { integer, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const players = sqliteTable(
  'players',
  {
    id: text('id').primaryKey(),
    deviceTokenHash: text('device_token_hash').notNull(),
    nickname: text('nickname').notNull(),
    avatar: text('avatar').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [uniqueIndex('idx_players_device_token_hash').on(table.deviceTokenHash)],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    playerId: text('player_id')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    roomCode: text('room_code'),
    lastSeen: integer('last_seen').notNull(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_sessions_token_hash').on(table.tokenHash),
    index('idx_sessions_player_id').on(table.playerId),
  ],
);

export const matches = sqliteTable(
  'matches',
  {
    id: text('id').primaryKey(),
    roomCode: text('room_code').notNull(),
    mode: text('mode').notNull().default('classico'),
    isCompetitive: integer('is_competitive', { mode: 'boolean' }).notNull(),
    startedAt: integer('started_at').notNull(),
    finishedAt: integer('finished_at').notNull(),
    durationSeconds: integer('duration_seconds').notNull(),
    winnerPlayerId: text('winner_player_id').notNull(),
    winnerNickname: text('winner_nickname').notNull(),
    winnerIsBot: integer('winner_is_bot', { mode: 'boolean' }).notNull().default(false),
    totalRounds: integer('total_rounds').notNull().default(1),
    playerCount: integer('player_count').notNull(),
    humanCount: integer('human_count').notNull(),
  },
  (table) => [
    index('idx_matches_finished_at').on(table.finishedAt),
    index('idx_matches_is_competitive').on(table.isCompetitive),
  ],
);

export const matchPlayers = sqliteTable(
  'match_players',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    playerId: text('player_id').notNull(),
    nickname: text('nickname').notNull(),
    avatar: text('avatar').notNull(),
    isBot: integer('is_bot', { mode: 'boolean' }).notNull(),
    botDifficulty: text('bot_difficulty'),
    botPersonality: text('bot_personality'),
    placement: integer('placement').notNull(),
    won: integer('won', { mode: 'boolean' }).notNull(),
    bluffs: integer('bluffs').notNull().default(0),
    bluffsSucceeded: integer('bluffs_succeeded').notNull().default(0),
    challengesCorrect: integer('challenges_correct').notNull().default(0),
    challengesWrong: integer('challenges_wrong').notNull().default(0),
    goldEarned: integer('gold_earned').notNull().default(0),
    eliminations: integer('eliminations').notNull().default(0),
    finalInfluence: integer('final_influence').notNull().default(0),
  },
  (table) => [
    index('idx_match_players_match_id').on(table.matchId),
    index('idx_match_players_player_id').on(table.playerId),
  ],
);

export const matchEvents = sqliteTable(
  'match_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    kind: text('kind').notNull(),
    stateVersion: integer('state_version').notNull(),
    payloadJson: text('payload_json').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('idx_match_events_match_id').on(table.matchId)],
);

export const playerStatistics = sqliteTable(
  'player_statistics',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    playerId: text('player_id')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    category: text('category').notNull(), // 'competitive' | 'bots'
    matchesPlayed: integer('matches_played').notNull().default(0),
    wins: integer('wins').notNull().default(0),
    bluffs: integer('bluffs').notNull().default(0),
    bluffsSucceeded: integer('bluffs_succeeded').notNull().default(0),
    challengesCorrect: integer('challenges_correct').notNull().default(0),
    challengesWrong: integer('challenges_wrong').notNull().default(0),
    currentStreak: integer('current_streak').notNull().default(0),
    bestStreak: integer('best_streak').notNull().default(0),
    goldEarned: integer('gold_earned').notNull().default(0),
    eliminations: integer('eliminations').notNull().default(0),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_player_statistics_player_category').on(table.playerId, table.category),
    index('idx_player_statistics_category_wins').on(table.category, table.wins),
  ],
);

export const achievements = sqliteTable(
  'achievements',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    playerId: text('player_id')
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    achievementId: text('achievement_id').notNull(),
    matchId: text('match_id').references(() => matches.id, { onDelete: 'set null' }),
    unlockedAt: integer('unlocked_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_achievements_player_achievement').on(table.playerId, table.achievementId),
    index('idx_achievements_player_id').on(table.playerId),
  ],
);

export const schema = {
  players,
  sessions,
  matches,
  matchPlayers,
  matchEvents,
  playerStatistics,
  achievements,
};
