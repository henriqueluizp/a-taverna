import { copiesPerCharacter, GAME_CONFIG } from '@taverna/config';

export { createCryptoRng, createSeededRng, nextInt, pickRandom, sampleDistinct, shuffleInPlace } from './rng.js';
export { Deck, type DeckCard } from './deck.js';
export { ACTION_RULES, clampSuspicion, getActionCost, isValidBlockForAction, type ActionRule } from './rules.js';
export { applyTavernEvent, pickRandomTavernEvent, type AppliedEventResult, type EventTargetPlayer } from './events.js';
export { createGameEngine, TavernaGameEngine } from './engine.js';
export type {
  CommandOptions,
  CommandResult,
  EngineEvent,
  EnginePlayerConfig,
  GameEngine,
  GameEngineOptions,
} from './types.js';

export const ENGINE_META = {
  version: '0.2.0',
  phase: 'engine-complete',
  copiesPerCharacter,
  defaultStartCoins: GAME_CONFIG.start.coins,
} as const;
