import { DIFFICULTIES, PERSONALITIES } from '@taverna/config';

export {
  sanitizeObservation,
  type BotAgent,
  type BotChatState,
  type BotDecisionContext,
  type BotMemoryLike,
  type BotMemorySnapshot,
  type DeclaredCharacterRecord,
  type MaybeSpeakContext,
  type MonteCarloResult,
  type ObservedCardBelief,
  type OpponentMemoryRecord,
} from './types.js';

export { BotMemory } from './memory.js';

export {
  computeCardCounts,
  estimateBlockProbability,
  estimateChallengeRisk,
  estimateCharacterProbability,
  evaluateThreat,
  hypergeometricAtLeastOne,
  type CardCountReport,
} from './inference.js';

export {
  evaluateCardKeepValue,
  getAliveOpponents,
  getOwnActiveCharacters,
  getSelfPlayer,
  getValidActions,
  getValidReactions,
  scoreActions,
  scoreReactions,
  selectCardsByUtility,
  type ScoredChoice,
} from './utility.js';

export { runMonteCarloAction, runMonteCarloReaction } from './montecarlo.js';

export { computeReactionDelayMs, createInitialChatState, maybeSpeak } from './chat.js';

export {
  chooseAction,
  chooseCard,
  chooseReaction,
  createBotAgent,
  TavernaBot,
  type CreateBotOptions,
} from './bot.js';

export {
  decideActionInWorker,
  decideReactionInWorker,
  executeWorkerRequestSync,
  type BotWorkerRequest,
  type BotWorkerResponse,
} from './worker.js';

export const BOT_ENGINE_META = {
  version: '0.3.0',
  phase: 'bots-complete',
  personalities: Object.keys(PERSONALITIES),
  difficulties: Object.keys(DIFFICULTIES),
} as const;
