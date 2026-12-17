import type {
  BotDifficulty,
  BotObservation,
  CharacterId,
  PlayerId,
  PublicPlayer,
} from '@taverna/shared';
import { CHARACTER_IDS } from '@taverna/shared';
import { copiesPerCharacter, GAME_CONFIG } from '@taverna/config';
import type { BotMemoryLike } from './types.js';

export interface CardCountReport {
  copiesPerChar: number;
  knownCounts: Record<CharacterId, number>;
  remainingCounts: Record<CharacterId, number>;
  totalUnknownCards: number;
}

/**
 * Conta exatamente quantas cópias de cada personagem são conhecidas pelo bot
 * (cartas reveladas na mesa + cartas ativas na própria mão do bot).
 * Estritamente baseado em BotObservation.
 */
export function computeCardCounts(obs: BotObservation): CardCountReport {
  const copies = copiesPerCharacter(obs.publicState.players.length);
  const knownCounts = {} as Record<CharacterId, number>;
  const remainingCounts = {} as Record<CharacterId, number>;

  for (const char of CHARACTER_IDS) {
    knownCounts[char] = 0;
  }

  // 1. Todas as cartas reveladas publicamente
  for (const p of obs.publicState.players) {
    for (const rev of p.revealedCards) {
      knownCounts[rev] += 1;
    }
  }

  // 2. Cartas ativas (não reveladas) na mão do próprio bot
  for (const card of obs.privateState.hand) {
    if (!card.revealed && card.character) {
      knownCounts[card.character] += 1;
    }
  }

  for (const char of CHARACTER_IDS) {
    remainingCounts[char] = Math.max(0, copies - knownCounts[char]);
  }

  let opponentHiddenCards = 0;
  for (const p of obs.publicState.players) {
    if (p.id !== obs.selfId && !p.eliminated) {
      opponentHiddenCards += p.influence;
    }
  }
  const totalUnknownCards = Math.max(1, obs.publicState.deckCount + opponentHiddenCards);

  return {
    copiesPerChar: copies,
    knownCounts,
    remainingCounts,
    totalUnknownCards,
  };
}

/**
 * Probabilidade hipergeométrica exata de um jogador com `handSize` cartas ocultas
 * possuir pelo menos 1 cópia dentre `availableCopies` num universo de `totalUnknown` cartas.
 */
export function hypergeometricAtLeastOne(
  totalUnknown: number,
  availableCopies: number,
  handSize: number,
): number {
  if (availableCopies <= 0 || handSize <= 0 || totalUnknown <= 0) return 0;
  if (availableCopies >= totalUnknown) return 1;
  if (totalUnknown - availableCopies < handSize) return 1;

  let probNone = 1;
  for (let i = 0; i < handSize; i++) {
    probNone *= (totalUnknown - availableCopies - i) / (totalUnknown - i);
  }
  return Math.max(0, Math.min(1, 1 - probNone));
}

/**
 * Estima a probabilidade condicional [0, 1] de `targetId` possuir `character`
 * usando contagem de cartas conhecidas, inferência Bayesiana sobre declarações ativas,
 * observações legítimas (Oráculo/Informação), histórico de blefes, suspeita e dificuldade.
 *
 * @param isActiveClaim Se true, aplica atualização Bayesiana condicionada ao fato de que
 *                      o jogador acabou de declarar este personagem agora.
 */
export function estimateCharacterProbability(
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  targetId: PlayerId,
  character: CharacterId,
  difficulty: BotDifficulty,
  counts?: CardCountReport,
  isActiveClaim = false,
): number {
  const target = obs.publicState.players.find((p) => p.id === targetId);
  if (!target || target.eliminated || target.influence <= 0) return 0;

  const cardCounts = counts ?? computeCardCounts(obs);
  const remaining = cardCounts.remainingCounts[character];

  // Prova determinística por contagem de cartas: todas as cópias estão reveladas ou na minha mão!
  if (remaining === 0) {
    if (difficulty === 'dificil' || difficulty === 'mestre') {
      return 0;
    }
    if (difficulty === 'normal') {
      return 0.08;
    }
    // Fácil não conta todas as cartas perfeitamente
    return 0.25;
  }

  let prob = hypergeometricAtLeastOne(
    cardCounts.totalUnknownCards,
    remaining,
    target.influence,
  );

  // Atualização Bayesiana quando o jogador acabou de declarar o personagem:
  // P(tem | declarou) = (P(tem) * P(declara | tem)) / (P(tem) * P(declara | tem) + P(~tem) * P(declara | ~tem))
  if (isActiveClaim) {
    const rec = memory?.getOpponent(targetId);
    const bluffRatePrior =
      0.11 +
      (target.suspicion / 100) * 0.25 +
      (rec ? Math.min(0.28, rec.bluffsCaught * 0.09) : 0);
    const pDeclareIfHas = 0.88;
    const num = prob * pDeclareIfHas;
    const den = num + (1 - prob) * Math.min(0.75, bluffRatePrior);
    prob = den > 0 ? num / den : prob;
  }

  // Fácil usa apenas aproximação grosseira
  if (difficulty === 'facil') {
    return Math.max(0.15, Math.min(0.85, prob * 0.7 + 0.15));
  }

  const rec = memory?.getOpponent(targetId);

  // Incorporar conhecimento privado legítimo (Oráculo / Comprar informação)
  if (rec && rec.observedCards.length > 0) {
    const matchingObs = rec.observedCards.filter((o) => o.character === character);
    if (matchingObs.length > 0) {
      const maxConf = Math.max(...matchingObs.map((o) => o.confidence));
      prob = prob + (1 - prob) * maxConf;
    } else if (difficulty === 'dificil' || difficulty === 'mestre') {
      // Se conhecemos quase todas as cartas do alvo com alta confiança e nenhuma é `character`
      const highConfOther = rec.observedCards.filter((o) => o.confidence >= 0.75);
      if (highConfOther.length >= target.influence) {
        prob *= 0.15;
      } else if (highConfOther.length > 0) {
        const remainingUnknownSlots = Math.max(0, target.influence - highConfOther.length);
        const reducedPrior = hypergeometricAtLeastOne(
          Math.max(1, cardCounts.totalUnknownCards - highConfOther.length),
          remaining,
          remainingUnknownSlots,
        );
        prob = isActiveClaim ? Math.min(prob, reducedPrior * 1.4) : reducedPrior;
      }
    }
  }

  // Incorporar histórico de declarações e padrões adversários
  if (rec) {
    const decl = rec.declaredCharacters[character];
    if (decl && !isActiveClaim) {
      prob = Math.min(0.95, prob + 0.12 * decl.confidence);
    }

    // Inconsistência: declarou mais personagens distintos do que sua influência sem trocar cartas
    const distinctDeclared = Object.keys(rec.declaredCharacters).length;
    if (distinctDeclared > target.influence && rec.knownSwaps === 0) {
      const excess = distinctDeclared - target.influence;
      prob *= Math.max(0.3, 1 - 0.2 * excess);
    }

    // Histórico de blefes pegos reduz credibilidade
    if (rec.bluffsCaught > 0 && !isActiveClaim) {
      prob *= Math.max(0.35, 1 - 0.12 * rec.bluffsCaught);
    }
    if (rec.truthfulProven > 0) {
      prob = Math.min(0.95, prob + 0.04 * Math.min(3, rec.truthfulProven));
    }
  }

  // Fator de suspeita pública (0..100)
  if (target.suspicion > 0 && !isActiveClaim) {
    const suspicionPenalty = (target.suspicion / 100) * (difficulty === 'normal' ? 0.25 : 0.35);
    prob *= Math.max(0.25, 1 - suspicionPenalty);
  }

  return Math.max(0, Math.min(1, prob));
}

/**
 * Avalia o nível de ameaça de um adversário (quanto maior, mais prioritário como alvo).
 */
export function evaluateThreat(
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  opponent: PublicPlayer,
): number {
  if (opponent.eliminated || opponent.id === obs.selfId) return -1;

  let threat = 0;

  // Influência restante (jogador com mais cartas vivas é o maior candidato à vitória!)
  threat += opponent.influence * 4.2;

  // Moedas: 7+ pode contratar mercenário, 10+ é obrigado, 3+ pode assassinar
  threat += opponent.coins * 0.7;
  if (opponent.coins >= GAME_CONFIG.mercenaryMandatoryCoins) {
    threat += 4.5;
  } else if (opponent.coins >= GAME_CONFIG.costs.mercenario) {
    threat += 3.0;
  } else if (opponent.coins >= GAME_CONFIG.costs.assassina) {
    threat += 1.0;
  }

  // Jogador com apenas 1 influência restante é alvo valioso para eliminação direta
  if (opponent.influence === 1) {
    threat += 1.8;
  }

  // Histórico de ataques (peso moderado para não causar gang-up artificial contra o líder tático)
  const rec = memory?.getOpponent(opponent.id);
  if (rec) {
    threat += Math.min(3.0, rec.attacksAgainstSelf * 0.9);
  }

  return threat;
}

/**
 * Estima a probabilidade agregada de algum adversário bloquear uma ação bloqueável.
 */
export function estimateBlockProbability(
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  blockers: readonly CharacterId[],
  targetOnly: boolean,
  targetId: PlayerId | undefined,
  difficulty: BotDifficulty,
  counts?: CardCountReport,
): number {
  if (blockers.length === 0) return 0;

  const eligible = obs.publicState.players.filter((p) => {
    if (p.eliminated || p.id === obs.selfId) return false;
    if (targetOnly) return p.id === targetId;
    return true;
  });

  if (eligible.length === 0) return 0;

  let probNoBlock = 1;
  for (const opp of eligible) {
    let pOppHasAny = 0;
    for (const char of blockers) {
      const pChar = estimateCharacterProbability(obs, memory, opp.id, char, difficulty, counts);
      pOppHasAny = 1 - (1 - pOppHasAny) * (1 - pChar);
    }
    // Mesmo sem a carta, adversário pode blefar bloqueio (especialmente contra assassinato)
    const bluffBlockFloor = targetOnly ? 0.12 : 0.04;
    const pOppBlocks = Math.min(0.95, Math.max(pOppHasAny, bluffBlockFloor));
    probNoBlock *= 1 - pOppBlocks;
  }

  return Math.max(0, Math.min(1, 1 - probNoBlock));
}

/**
 * Estima a probabilidade de ser desafiado caso o bot declare `claimedCharacter`.
 */
export function estimateChallengeRisk(
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  claimedCharacter: CharacterId,
  counts?: CardCountReport,
): number {
  const self = obs.publicState.players.find((p) => p.id === obs.selfId);
  if (!self) return 0.3;

  const cardCounts = counts ?? computeCardCounts(obs);
  const aliveOpponents = obs.publicState.players.filter(
    (p) => !p.eliminated && p.id !== obs.selfId,
  );
  if (aliveOpponents.length === 0) return 0;

  // Quanto mais cópias já foram reveladas, maior a chance de um adversário perceber blefe
  let revealedOfChar = 0;
  for (const p of obs.publicState.players) {
    for (const c of p.revealedCards) {
      if (c === claimedCharacter) revealedOfChar += 1;
    }
  }
  const scarcityRatio = revealedOfChar / Math.max(1, cardCounts.copiesPerChar);

  const basePerOpponent = 0.08 + (self.suspicion / 100) * 0.25 + scarcityRatio * 0.35;

  let probNoChallenge = 1;
  for (const opp of aliveOpponents) {
    let oppRate = basePerOpponent;
    const rec = memory?.getOpponent(opp.id);
    if (rec && rec.challengesMade > 0) {
      oppRate += Math.min(0.2, rec.challengesMade * 0.04);
    }
    if (opp.influence === 1) {
      oppRate *= 0.7; // Adversários com 1 carta são mais cautelosos ao desafiar
    }
    probNoChallenge *= 1 - Math.min(0.85, oppRate);
  }

  return Math.max(0, Math.min(0.95, 1 - probNoChallenge));
}
