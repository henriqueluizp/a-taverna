import type {
  ActionType,
  BlockType,
  BotDifficulty,
  BotObservation,
  BotPersonality,
  CardId,
  CharacterId,
  MatchStats,
  PlayerActionIntent,
  PlayerId,
  PrivateGameState,
  PublicGameState,
  RandomGenerator,
  ReactionIntent,
  RoomCode,
  TavernEventId,
} from '@taverna/shared';

export interface EnginePlayerConfig {
  id: PlayerId;
  nickname: string;
  avatar: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  botPersonality?: BotPersonality;
  connected?: boolean;
}

export interface GameEngineOptions {
  roomCode: RoomCode;
  players: EnginePlayerConfig[];
  randomEvents?: boolean;
  /** Intervalo de rodadas completas entre eventos da taverna (padrão: 3). */
  eventIntervalRounds?: number;
  /** Quantidade inicial de moedas por jogador (padrão: 3). */
  initialCoins?: number;
  rng?: RandomGenerator;
  /** Relógio injetável em ms para testes determinísticos. */
  now?: () => number;
  turnSeconds?: number;
  reactionSeconds?: number;
  maxDurationMinutes?: number;
  /** Limite opcional de turnos totais (útil em simulações). */
  maxTurns?: number;
}

export interface CommandOptions {
  actionId?: string;
  expectedStateVersion?: number;
}

export type EngineEvent =
  | { kind: 'turn-started'; stateVersion: number; playerId: PlayerId; deadline: number }
  | {
      kind: 'action-declared';
      stateVersion: number;
      actor: PlayerId;
      type: ActionType;
      target?: PlayerId;
      claimedCharacter?: CharacterId;
    }
  | {
      kind: 'reaction-window';
      stateVersion: number;
      windowKind: 'challenge_action' | 'block' | 'challenge_block';
      eligible: PlayerId[];
      deadline: number;
    }
  | {
      kind: 'challenge-result';
      stateVersion: number;
      challenger: PlayerId;
      challenged: PlayerId;
      truthful: boolean;
      revealedCharacter?: CharacterId;
    }
  | {
      kind: 'block-result';
      stateVersion: number;
      blocker: PlayerId;
      blockType: BlockType;
      succeeded: boolean;
    }
  | { kind: 'card-revealed'; stateVersion: number; playerId: PlayerId; character: CharacterId }
  | { kind: 'player-eliminated'; stateVersion: number; playerId: PlayerId }
  | {
      kind: 'event-triggered';
      stateVersion: number;
      eventId: TavernEventId;
      name: string;
      description: string;
    }
  | {
      kind: 'game-finished';
      stateVersion: number;
      winner: PlayerId;
      durationSeconds: number;
      stats: Record<PlayerId, MatchStats>;
    };

export interface CommandResult {
  ok: true;
  stateVersion: number;
  duplicate: boolean;
  events: EngineEvent[];
}

/**
 * Contrato principal do motor de regras de A Taverna.
 * Totalmente independente de UI, rede e banco de dados.
 */
export interface GameEngine {
  readonly stateVersion: number;
  getPublicState(): PublicGameState;
  getPrivateState(playerId: PlayerId): PrivateGameState;
  getBotObservation(playerId: PlayerId): BotObservation;
  getMatchStats(): Record<PlayerId, MatchStats>;
  declareAction(intent: PlayerActionIntent, options?: CommandOptions): CommandResult;
  submitReaction(intent: ReactionIntent, options?: CommandOptions): CommandResult;
  chooseCards(playerId: PlayerId, cardIds: CardId[], options?: CommandOptions): CommandResult;
  handleTimeout(): CommandResult;
  assertInvariants(): void;
}
