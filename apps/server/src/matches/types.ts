import type { EngineEvent, EnginePlayerConfig } from '@taverna/game-engine';
import type { GameMode, MatchStats, PlayerId, PublicGameState, RoomCode } from '@taverna/shared';

/**
 * Hooks para persistência SQLite/Drizzle (Fase 7) sem alterar o fluxo do motor.
 */
export interface MatchPersistenceHooks {
  onMatchStarted?(info: {
    roomCode: RoomCode;
    mode?: GameMode;
    players: EnginePlayerConfig[];
    startedAt: number;
  }): void | Promise<void>;
  onMatchEvent?(info: {
    roomCode: RoomCode;
    event: EngineEvent;
    publicState?: PublicGameState;
  }): void | Promise<void>;
  onMatchFinished?(info: {
    roomCode: RoomCode;
    winner: PlayerId;
    durationSeconds: number;
    stats: Record<PlayerId, MatchStats>;
    players: EnginePlayerConfig[];
    publicState?: PublicGameState;
    finishedAt?: number;
  }): void | Promise<void>;
}
