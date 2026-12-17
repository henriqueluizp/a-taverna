import type { ActionType, BlockType, CharacterId, PublicGameState } from '@taverna/shared';
import { GAME_CONFIG } from '@taverna/config';

export interface ClientActionRule {
  type: ActionType;
  requiresTarget: boolean;
  claimedCharacter?: CharacterId;
  blockType?: BlockType;
  blockableBy: CharacterId[];
}

export const CLIENT_ACTION_RULES: Record<ActionType, ClientActionRule> = {
  trabalhar: { type: 'trabalhar', requiresTarget: false, blockableBy: [] },
  explorar: {
    type: 'explorar',
    requiresTarget: false,
    blockType: 'bloquear_explorar',
    blockableBy: ['guardiao'],
  },
  contratar_mercenario: { type: 'contratar_mercenario', requiresTarget: true, blockableBy: [] },
  comprar_informacao: { type: 'comprar_informacao', requiresTarget: true, blockableBy: [] },
  apostar_sorte: { type: 'apostar_sorte', requiresTarget: false, blockableBy: [] },
  habilidade_mercador: {
    type: 'habilidade_mercador',
    requiresTarget: false,
    claimedCharacter: 'mercador',
    blockableBy: [],
  },
  habilidade_ladina: {
    type: 'habilidade_ladina',
    requiresTarget: true,
    claimedCharacter: 'ladina',
    blockType: 'bloquear_roubo',
    blockableBy: ['mercador', 'ladina'],
  },
  habilidade_guardiao: {
    type: 'habilidade_guardiao',
    requiresTarget: true,
    claimedCharacter: 'guardiao',
    blockableBy: [],
  },
  habilidade_assassina: {
    type: 'habilidade_assassina',
    requiresTarget: true,
    claimedCharacter: 'assassina',
    blockType: 'bloquear_assassinato',
    blockableBy: ['guardiao'],
  },
  habilidade_alquimista: {
    type: 'habilidade_alquimista',
    requiresTarget: false,
    claimedCharacter: 'alquimista',
    blockableBy: [],
  },
  habilidade_oraculo: {
    type: 'habilidade_oraculo',
    requiresTarget: true,
    claimedCharacter: 'oraculo',
    blockableBy: [],
  },
  habilidade_barbaro: {
    type: 'habilidade_barbaro',
    requiresTarget: true,
    claimedCharacter: 'barbaro',
    blockableBy: [],
  },
  habilidade_ilusionista: {
    type: 'habilidade_ilusionista',
    requiresTarget: true,
    claimedCharacter: 'ilusionista',
    blockableBy: [],
  },
};

export function getClientActionCost(
  type: ActionType,
  activeEvent: PublicGameState['activeEvent'],
): number {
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
