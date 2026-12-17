import type {
  BotDifficulty,
  BotObservation,
  BotPersonality,
  CardId,
  PlayerActionIntent,
  PlayerId,
  RandomGenerator,
  ReactionIntent,
} from '@taverna/shared';
import type { BotPhraseContext } from '@taverna/game-content';
import { DIFFICULTIES } from '@taverna/config';
import type { BotAgent, BotChatState, BotDecisionContext } from './types.js';
import { sanitizeObservation } from './types.js';
import { BotMemory } from './memory.js';
import { scoreActions, scoreReactions, selectCardsByUtility } from './utility.js';
import { runMonteCarloAction, runMonteCarloReaction } from './montecarlo.js';
import { createInitialChatState, maybeSpeak } from './chat.js';

/**
 * Escolhe uma ação válida para o turno atual operando estritamente sobre `BotObservation`.
 */
export function chooseAction(ctx: BotDecisionContext): PlayerActionIntent {
  const obs = sanitizeObservation(ctx.observation);
  const rng = ctx.rng ?? Math.random;
  const memory = ctx.memory;
  if (memory) {
    memory.update(obs);
  }

  if (ctx.difficulty === 'mestre') {
    const mc = runMonteCarloAction(
      obs,
      memory,
      ctx.personality,
      rng,
      ctx.cpuBudgetMs,
      ctx.monteCarloSamples,
    );
    return mc.choice;
  }

  const scored = scoreActions(obs, memory, ctx.personality, ctx.difficulty, rng);
  if (scored.length === 0) {
    throw new Error(`Nenhuma ação válida disponível para o bot ${obs.selfId}.`);
  }

  // Erros intencionais de avaliação (Fácil 30%, Normal 10%, Difícil 3%, Mestre 0%)
  const mistakeRate = DIFFICULTIES[ctx.difficulty].mistakeRate;
  if (mistakeRate > 0 && scored.length > 1 && rng() < mistakeRate) {
    const maxSpread = ctx.difficulty === 'facil' ? scored.length - 1 : Math.min(3, scored.length - 1);
    const pickIdx = Math.min(scored.length - 1, 1 + Math.floor(rng() * maxSpread));
    return scored[pickIdx]!.choice;
  }

  return scored[0]!.choice;
}

/**
 * Escolhe uma reação válida (passar, desafiar ou bloquear) operando estritamente sobre `BotObservation`.
 */
export function chooseReaction(ctx: BotDecisionContext): ReactionIntent {
  const obs = sanitizeObservation(ctx.observation);
  const rng = ctx.rng ?? Math.random;
  const memory = ctx.memory;
  if (memory) {
    memory.update(obs);
  }

  if (ctx.difficulty === 'mestre') {
    const mc = runMonteCarloReaction(
      obs,
      memory,
      ctx.personality,
      rng,
      ctx.cpuBudgetMs,
      ctx.monteCarloSamples,
    );
    return mc.choice;
  }

  const scored = scoreReactions(obs, memory, ctx.personality, ctx.difficulty, rng);
  if (scored.length === 0) {
    return { kind: 'pass', playerId: obs.selfId };
  }

  // Em dificuldades mais baixas, erros intencionais também ocorrem em reações (ex: deixar passar bloqueio ou desafiar mal)
  const mistakeRate = DIFFICULTIES[ctx.difficulty].mistakeRate;
  if (mistakeRate > 0 && scored.length > 1 && rng() < mistakeRate * 0.65) {
    const pickIdx = 1 + Math.floor(rng() * (scored.length - 1));
    return scored[pickIdx]!.choice;
  }

  return scored[0]!.choice;
}

/**
 * Escolhe `mustPick` cartas válidas (perda de influência, devolução do Alquimista ou troca do Ilusionista)
 * operando estritamente sobre `BotObservation`.
 */
export function chooseCard(
  ctx: BotDecisionContext,
  options: CardId[],
  mustPick: number,
): CardId[] {
  const obs = sanitizeObservation(ctx.observation);
  const rng = ctx.rng ?? Math.random;
  if (ctx.memory) {
    ctx.memory.update(obs);
  }
  return selectCardsByUtility(obs, options, mustPick, ctx.personality, ctx.difficulty, rng);
}

export interface CreateBotOptions {
  id: PlayerId;
  difficulty: BotDifficulty;
  personality: BotPersonality;
  rng?: RandomGenerator;
  cpuBudgetMs?: number;
  monteCarloSamples?: number;
}

/**
 * Agente de bot completo com memória episódica e estado de chat próprios.
 */
export class TavernaBot implements BotAgent {
  readonly id: PlayerId;
  readonly difficulty: BotDifficulty;
  readonly personality: BotPersonality;
  readonly memory: BotMemory;
  readonly chatState: BotChatState;
  private readonly rng: RandomGenerator;
  private readonly cpuBudgetMs?: number;
  private readonly monteCarloSamples?: number;

  constructor(options: CreateBotOptions) {
    this.id = options.id;
    this.difficulty = options.difficulty;
    this.personality = options.personality;
    this.rng = options.rng ?? Math.random;
    this.cpuBudgetMs = options.cpuBudgetMs;
    this.monteCarloSamples = options.monteCarloSamples;
    this.memory = new BotMemory(options.id, options.difficulty);
    this.chatState = createInitialChatState();
  }

  decideAction(ctx: BotDecisionContext): PlayerActionIntent {
    return chooseAction({
      ...ctx,
      difficulty: ctx.difficulty ?? this.difficulty,
      personality: ctx.personality ?? this.personality,
      memory: ctx.memory ?? this.memory,
      rng: ctx.rng ?? this.rng,
      cpuBudgetMs: ctx.cpuBudgetMs ?? this.cpuBudgetMs,
      monteCarloSamples: ctx.monteCarloSamples ?? this.monteCarloSamples,
    });
  }

  decideReaction(ctx: BotDecisionContext): ReactionIntent {
    return chooseReaction({
      ...ctx,
      difficulty: ctx.difficulty ?? this.difficulty,
      personality: ctx.personality ?? this.personality,
      memory: ctx.memory ?? this.memory,
      rng: ctx.rng ?? this.rng,
      cpuBudgetMs: ctx.cpuBudgetMs ?? this.cpuBudgetMs,
      monteCarloSamples: ctx.monteCarloSamples ?? this.monteCarloSamples,
    });
  }

  decideCards(ctx: BotDecisionContext, options: CardId[], mustPick: number): CardId[] {
    return chooseCard(
      {
        ...ctx,
        difficulty: ctx.difficulty ?? this.difficulty,
        personality: ctx.personality ?? this.personality,
        memory: ctx.memory ?? this.memory,
        rng: ctx.rng ?? this.rng,
      },
      options,
      mustPick,
    );
  }

  maybeSpeak(trigger: BotPhraseContext, observation: BotObservation, now?: number): string | null {
    const obs = sanitizeObservation(observation);
    this.memory.update(obs);
    return maybeSpeak({
      observation: obs,
      trigger,
      personality: this.personality,
      chatState: this.chatState,
      now,
      rng: this.rng,
    });
  }
}

export function createBotAgent(options: CreateBotOptions): TavernaBot {
  return new TavernaBot(options);
}
