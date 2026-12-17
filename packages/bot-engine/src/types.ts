import type {
  BotDifficulty,
  BotObservation,
  BotPersonality,
  CardId,
  CharacterId,
  PlayerActionIntent,
  PlayerId,
  RandomGenerator,
  ReactionIntent,
} from '@taverna/shared';
import type { BotPhraseContext } from '@taverna/game-content';

export interface BotDecisionContext {
  difficulty: BotDifficulty;
  personality: BotPersonality;
  observation: BotObservation;
  memory?: BotMemoryLike;
  rng?: RandomGenerator;
  /** Sobrescreve o orçamento padrão de CPU da dificuldade (ms). */
  cpuBudgetMs?: number;
  /** Sobrescreve a quantidade de amostras Monte Carlo (nível Mestre). */
  monteCarloSamples?: number;
}

export interface DeclaredCharacterRecord {
  count: number;
  lastRound: number;
  confidence: number;
}

export interface ObservedCardBelief {
  character: CharacterId;
  confidence: number;
  observedAt: number;
  observedRound: number;
}

export interface OpponentMemoryRecord {
  playerId: PlayerId;
  nickname: string;
  declaredCharacters: Partial<Record<CharacterId, DeclaredCharacterRecord>>;
  revealedCards: CharacterId[];
  observedCards: ObservedCardBelief[];
  bluffsCaught: number;
  truthfulProven: number;
  challengesMade: number;
  challengesWon: number;
  challengesLost: number;
  attacksMade: number;
  attacksAgainstSelf: number;
  blocksMade: number;
  coins: number;
  influence: number;
  suspicion: number;
  knownSwaps: number;
  lastSeenRound: number;
}

export interface BotMemorySnapshot {
  selfId: PlayerId;
  difficulty: BotDifficulty;
  lastProcessedSeq: number;
  lastKnownKnowledgeCount: number;
  lastRound: number;
  rememberedEventCount: number;
  opponents: Record<PlayerId, OpponentMemoryRecord>;
}

export interface BotMemoryLike {
  update(observation: BotObservation): void;
  getOpponent(playerId: PlayerId): OpponentMemoryRecord | undefined;
  getAllOpponents(): OpponentMemoryRecord[];
  toSnapshot(): BotMemorySnapshot;
}

export interface BotChatState {
  lastSpokeAt: number;
  lastSpokeRound: number;
  recentPhrases: string[];
  totalMessages: number;
}

export interface MaybeSpeakContext {
  observation: BotObservation;
  trigger: BotPhraseContext;
  personality: BotPersonality;
  chatState: BotChatState;
  now?: number;
  rng?: RandomGenerator;
  /** Cooldown mínimo em ms entre falas do mesmo bot (padrão: 8000ms). */
  minCooldownMs?: number;
  /** Máximo de frases recentes guardadas para evitar repetição. */
  maxRecentPhrases?: number;
}

export interface MonteCarloResult<T> {
  choice: T;
  samplesEvaluated: number;
  elapsedMs: number;
  budgetExceeded: boolean;
}

/**
 * Contrato principal da IA clássica dos bots.
 * Opera estritamente sobre BotObservation (sem acesso a estado oculto).
 */
export interface BotAgent {
  readonly id: PlayerId;
  readonly difficulty: BotDifficulty;
  readonly personality: BotPersonality;
  decideAction(ctx: BotDecisionContext): PlayerActionIntent;
  decideReaction(ctx: BotDecisionContext): ReactionIntent;
  decideCards(ctx: BotDecisionContext, options: CardId[], mustPick: number): CardId[];
  maybeSpeak(trigger: BotPhraseContext, observation: BotObservation, now?: number): string | null;
}

/**
 * Extrai estritamente os campos públicos e privados autorizados de BotObservation,
 * descartando quaisquer propriedades extras que porventura existam em runtime.
 */
export function sanitizeObservation(obs: BotObservation): BotObservation {
  return {
    selfId: obs.selfId,
    publicState: {
      roomCode: obs.publicState.roomCode,
      stateVersion: obs.publicState.stateVersion,
      phase: obs.publicState.phase,
      round: obs.publicState.round,
      turnPlayer: obs.publicState.turnPlayer,
      players: obs.publicState.players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        avatar: p.avatar,
        isBot: p.isBot,
        botDifficulty: p.botDifficulty,
        botPersonality: p.botPersonality,
        connected: p.connected,
        coins: p.coins,
        luckToken: p.luckToken,
        suspicion: p.suspicion,
        influence: p.influence,
        revealedCards: [...p.revealedCards],
        eliminated: p.eliminated,
        protectedFromAssassin: p.protectedFromAssassin,
        seat: p.seat,
      })),
      pendingAction: obs.publicState.pendingAction
        ? {
            actor: obs.publicState.pendingAction.actor,
            type: obs.publicState.pendingAction.type,
            target: obs.publicState.pendingAction.target,
            claimedCharacter: obs.publicState.pendingAction.claimedCharacter,
            block: obs.publicState.pendingAction.block
              ? { ...obs.publicState.pendingAction.block }
              : undefined,
          }
        : null,
      reactionWindow: obs.publicState.reactionWindow
        ? {
            kind: obs.publicState.reactionWindow.kind,
            eligible: [...obs.publicState.reactionWindow.eligible],
            passed: [...obs.publicState.reactionWindow.passed],
            deadline: obs.publicState.reactionWindow.deadline,
          }
        : null,
      deckCount: obs.publicState.deckCount,
      activeEvent: obs.publicState.activeEvent,
      history: obs.publicState.history.map((h) => ({
        seq: h.seq,
        at: h.at,
        kind: h.kind,
        text: h.text,
      })),
      winner: obs.publicState.winner,
      turnDeadline: obs.publicState.turnDeadline,
    },
    privateState: {
      playerId: obs.privateState.playerId,
      stateVersion: obs.privateState.stateVersion,
      hand: obs.privateState.hand.map((c) => ({
        id: c.id,
        character: c.character,
        revealed: c.revealed,
      })),
      knowledge: obs.privateState.knowledge.map((k) => ({
        about: k.about,
        character: k.character,
        at: k.at,
      })),
      pendingChoice: obs.privateState.pendingChoice
        ? {
            kind: obs.privateState.pendingChoice.kind,
            options: [...obs.privateState.pendingChoice.options],
            mustPick: obs.privateState.pendingChoice.mustPick,
          }
        : null,
    },
  };
}
