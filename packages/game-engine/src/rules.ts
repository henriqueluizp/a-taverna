import type { ActionType, BlockType, CharacterId, TavernEventId } from '@taverna/shared';
import { GAME_CONFIG } from '@taverna/config';

export interface ActionRule {
  readonly type: ActionType;
  readonly requiresTarget: boolean;
  readonly claimedCharacter?: CharacterId;
  readonly challengeable: boolean;
  readonly blockType?: BlockType;
  readonly blockableBy: readonly CharacterId[];
  /** Se true, apenas o alvo pode bloquear; se false, qualquer adversário ativo pode bloquear. */
  readonly blockTargetOnly: boolean;
}

export const ACTION_RULES: Record<ActionType, ActionRule> = {
  trabalhar: {
    type: 'trabalhar',
    requiresTarget: false,
    challengeable: false,
    blockableBy: [],
    blockTargetOnly: false,
  },
  explorar: {
    type: 'explorar',
    requiresTarget: false,
    challengeable: false,
    blockType: 'bloquear_explorar',
    blockableBy: ['guardiao'],
    blockTargetOnly: false,
  },
  contratar_mercenario: {
    type: 'contratar_mercenario',
    requiresTarget: true,
    challengeable: false,
    blockableBy: [],
    blockTargetOnly: false,
  },
  comprar_informacao: {
    type: 'comprar_informacao',
    requiresTarget: true,
    challengeable: false,
    blockableBy: [],
    blockTargetOnly: false,
  },
  apostar_sorte: {
    type: 'apostar_sorte',
    requiresTarget: false,
    challengeable: false,
    blockableBy: [],
    blockTargetOnly: false,
  },
  habilidade_mercador: {
    type: 'habilidade_mercador',
    requiresTarget: false,
    claimedCharacter: 'mercador',
    challengeable: true,
    blockableBy: [],
    blockTargetOnly: false,
  },
  habilidade_ladina: {
    type: 'habilidade_ladina',
    requiresTarget: true,
    claimedCharacter: 'ladina',
    challengeable: true,
    blockType: 'bloquear_roubo',
    blockableBy: ['mercador', 'ladina'],
    blockTargetOnly: true,
  },
  habilidade_guardiao: {
    type: 'habilidade_guardiao',
    requiresTarget: true,
    claimedCharacter: 'guardiao',
    challengeable: true,
    blockableBy: [],
    blockTargetOnly: false,
  },
  habilidade_assassina: {
    type: 'habilidade_assassina',
    requiresTarget: true,
    claimedCharacter: 'assassina',
    challengeable: true,
    blockType: 'bloquear_assassinato',
    blockableBy: ['guardiao'],
    blockTargetOnly: true,
  },
  habilidade_alquimista: {
    type: 'habilidade_alquimista',
    requiresTarget: false,
    claimedCharacter: 'alquimista',
    challengeable: true,
    blockableBy: [],
    blockTargetOnly: false,
  },
  habilidade_oraculo: {
    type: 'habilidade_oraculo',
    requiresTarget: true,
    claimedCharacter: 'oraculo',
    challengeable: true,
    blockableBy: [],
    blockTargetOnly: false,
  },
  habilidade_barbaro: {
    type: 'habilidade_barbaro',
    requiresTarget: true,
    claimedCharacter: 'barbaro',
    challengeable: true,
    blockableBy: [],
    blockTargetOnly: false,
  },
  habilidade_ilusionista: {
    type: 'habilidade_ilusionista',
    requiresTarget: true,
    claimedCharacter: 'ilusionista',
    challengeable: true,
    blockableBy: [],
    blockTargetOnly: false,
  },
};

export function getActionCost(type: ActionType, activeEvent: TavernEventId | null): number {
  switch (type) {
    case 'contratar_mercenario':
      return GAME_CONFIG.costs.mercenario;
    case 'comprar_informacao':
      return GAME_CONFIG.costs.comprarInformacao;
    case 'habilidade_assassina':
      return activeEvent === 'cacadores_recompensa'
        ? GAME_CONFIG.costs.assassinaComCacadores
        : GAME_CONFIG.costs.assassina;
    case 'habilidade_barbaro':
      return GAME_CONFIG.costs.barbaro;
    default:
      return 0;
  }
}

export function isValidBlockForAction(
  actionType: ActionType,
  blockType: BlockType,
  claimedCharacter: CharacterId,
): boolean {
  const rule = ACTION_RULES[actionType];
  if (!rule.blockType || rule.blockType !== blockType) {
    return false;
  }
  return rule.blockableBy.includes(claimedCharacter);
}

export function clampSuspicion(value: number): number {
  return Math.max(GAME_CONFIG.suspicion.min, Math.min(GAME_CONFIG.suspicion.max, value));
}
