import type {
  PlayerActionIntent,
  PlayerId,
  PrivateGameState,
  PublicGameState,
  RandomGenerator,
  ReactionIntent,
  RoomCode,
} from '@taverna/shared';
import { copiesPerCharacter, GAME_CONFIG } from '@taverna/config';

export interface GameEngineOptions {
  roomCode: RoomCode;
  players: { id: PlayerId; nickname: string; avatar: string; isBot: boolean }[];
  randomEvents?: boolean;
  rng?: RandomGenerator;
}

/**
 * Contrato principal do motor de regras (implementação completa na Fase 2).
 * Completamente independente de UI, rede e banco de dados.
 */
export interface GameEngine {
  readonly stateVersion: number;
  getPublicState(): PublicGameState;
  getPrivateState(playerId: PlayerId): PrivateGameState;
  declareAction(intent: PlayerActionIntent): void;
  submitReaction(intent: ReactionIntent): void;
  chooseCards(playerId: PlayerId, cardIds: string[]): void;
}

export const ENGINE_META = {
  version: '0.1.0',
  phase: 'skeleton',
  copiesPerCharacter,
  defaultStartCoins: GAME_CONFIG.start.coins,
} as const;
