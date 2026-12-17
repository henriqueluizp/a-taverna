import type { BotDifficulty, BotPersonality, RandomGenerator } from '@taverna/shared';
import { DIFFICULTIES } from '@taverna/config';
import { BOT_PHRASES, type BotPhraseContext } from '@taverna/game-content';
import type { BotChatState, MaybeSpeakContext } from './types.js';

const DEFAULT_COOLDOWN_MS = 8000;
const DEFAULT_MAX_RECENT = 6;

const SPEAK_CHANCE_BY_PERSONALITY: Record<BotPersonality, number> = {
  agressivo: 0.45,
  medroso: 0.25,
  mentiroso: 0.5,
  detetive: 0.4,
  estrategista: 0.3,
  caotico: 0.55,
};

const ALWAYS_SPEAK_TRIGGERS: ReadonlySet<BotPhraseContext> = new Set([
  'victory',
  'eliminated',
  'greeting',
]);

export function createInitialChatState(): BotChatState {
  return {
    lastSpokeAt: -Infinity,
    lastSpokeRound: -1,
    recentPhrases: [],
    totalMessages: 0,
  };
}

/**
 * Decide se o bot envia uma frase curta contextual no chat local,
 * com cooldown anti-spam e controle anti-repetição.
 * Recebe exclusivamente `BotObservation` (nunca estado oculto).
 */
export function maybeSpeak(ctx: MaybeSpeakContext): string | null {
  const {
    observation,
    trigger,
    personality,
    chatState,
    now = Date.now(),
    rng = Math.random,
    minCooldownMs = DEFAULT_COOLDOWN_MS,
    maxRecentPhrases = DEFAULT_MAX_RECENT,
  } = ctx;

  const self = observation.publicState.players.find((p) => p.id === observation.selfId);
  if (!self) return null;

  // Anti-spam por cooldown temporal (exceto eventos terminais de vitória/eliminação)
  const isTerminal = trigger === 'victory' || trigger === 'eliminated';
  if (!isTerminal && now - chatState.lastSpokeAt < minCooldownMs) {
    return null;
  }

  // Probabilidade de falar por personalidade (evita chat barulhento)
  if (!ALWAYS_SPEAK_TRIGGERS.has(trigger)) {
    const chance = SPEAK_CHANCE_BY_PERSONALITY[personality];
    if (rng() > chance) {
      return null;
    }
  }

  const pool = BOT_PHRASES[trigger];
  if (!pool || pool.length === 0) return null;

  // Anti-repetição: prioriza frases que não estão no histórico recente
  const unseen = pool.filter((phrase) => !chatState.recentPhrases.includes(phrase));
  const candidates = unseen.length > 0 ? unseen : pool;
  const chosen = candidates[Math.floor(rng() * candidates.length)] ?? candidates[0]!;

  chatState.lastSpokeAt = now;
  chatState.lastSpokeRound = observation.publicState.round;
  chatState.totalMessages += 1;
  chatState.recentPhrases.push(chosen);
  if (chatState.recentPhrases.length > maxRecentPhrases) {
    chatState.recentPhrases.shift();
  }

  return chosen;
}

/**
 * Calcula o tempo artificial de reação (ms) para humanizar os bots no servidor (Fase 4).
 * Não é usado no simulador headless.
 */
export function computeReactionDelayMs(
  difficulty: BotDifficulty,
  rng: RandomGenerator = Math.random,
): number {
  const { min, max } = DIFFICULTIES[difficulty].reactionMs;
  if (max <= min) return min;
  return Math.round(min + rng() * (max - min));
}
