import type {
  BotDifficulty,
  BotObservation,
  BotPersonality,
  PlayerActionIntent,
  ReactionIntent,
} from '@taverna/shared';
import { DIFFICULTIES, PERSONALITIES } from '@taverna/config';

export interface BotDecisionContext {
  difficulty: BotDifficulty;
  personality: BotPersonality;
  observation: BotObservation;
}

/**
 * Contrato principal da IA clássica dos bots (implementação completa na Fase 3).
 * Opera estritamente sobre BotObservation (sem acesso a estado oculto).
 */
export interface BotAgent {
  decideAction(ctx: BotDecisionContext): PlayerActionIntent;
  decideReaction(ctx: BotDecisionContext): ReactionIntent;
  decideCards(ctx: BotDecisionContext, options: string[], mustPick: number): string[];
}

export const BOT_ENGINE_META = {
  version: '0.1.0',
  phase: 'skeleton',
  personalities: Object.keys(PERSONALITIES),
  difficulties: Object.keys(DIFFICULTIES),
} as const;
