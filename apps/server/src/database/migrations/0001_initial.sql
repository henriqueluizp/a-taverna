-- Migração 0001: Schema inicial de A Taverna (Seção 18)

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
