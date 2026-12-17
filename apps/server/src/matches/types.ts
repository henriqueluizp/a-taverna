import type { EngineEvent, EnginePlayerConfig } from '@taverna/game-engine';
import type { MatchStats, PlayerId, RoomCode } from '@taverna/shared';

/**
 * Hooks opcionais para a Fase 7 plugar persistência SQLite/Drizzle sem alterar o fluxo do servidor.
 */
export interface MatchPersistenceHooks {
  onMatchStarted?(info: {
    roomCode: RoomCode;
    players: EnginePlayerConfig[];
    startedAt: number;
  }): void | Promise<void>;
  onMatchEvent?(info: { roomCode: RoomCode; event: EngineEvent }): void | Promise<void>;
  onMatchFinished?(info: {
    roomCode: RoomCode;
    winner: PlayerId;
    durationSeconds: number;
    stats: Record<PlayerId, MatchStats>;
    players: EnginePlayerConfig[];
  }): void | Promise<void>;
}
