import type {
  ActionType,
  BotDifficulty,
  BotObservation,
  BotPersonality,
  CardId,
  CharacterId,
  PlayerActionIntent,
  PublicPlayer,
  RandomGenerator,
  ReactionIntent,
} from '@taverna/shared';
import { DIFFICULTIES, GAME_CONFIG, PERSONALITIES } from '@taverna/config';
import { ACTION_RULES, getActionCost } from '@taverna/game-engine';
import type { BotMemoryLike } from './types.js';
import {
  computeCardCounts,
  estimateBlockProbability,
  estimateChallengeRisk,
  estimateCharacterProbability,
  evaluateThreat,
  type CardCountReport,
} from './inference.js';

const ALL_ACTION_TYPES: readonly ActionType[] = [
  'trabalhar',
  'explorar',
  'contratar_mercenario',
  'comprar_informacao',
  'apostar_sorte',
  'habilidade_mercador',
  'habilidade_ladina',
  'habilidade_guardiao',
  'habilidade_assassina',
  'habilidade_alquimista',
  'habilidade_oraculo',
  'habilidade_barbaro',
  'habilidade_ilusionista',
];

export interface ScoredChoice<T> {
  choice: T;
  score: number;
}

export function getSelfPlayer(obs: BotObservation): PublicPlayer {
  const self = obs.publicState.players.find((p) => p.id === obs.selfId);
  if (!self) {
    throw new Error(`Bot ${obs.selfId} não encontrado no estado público.`);
  }
  return self;
}

export function getAliveOpponents(obs: BotObservation): PublicPlayer[] {
  return obs.publicState.players.filter((p) => !p.eliminated && p.id !== obs.selfId);
}

export function getOwnActiveCharacters(obs: BotObservation): CharacterId[] {
  const chars: CharacterId[] = [];
  for (const card of obs.privateState.hand) {
    if (!card.revealed && card.character) {
      chars.push(card.character);
    }
  }
  return chars;
}

/**
 * Gera estritamente todas as ações válidas para o bot na fase `action_declaration`.
 */
export function getValidActions(obs: BotObservation): PlayerActionIntent[] {
  const self = getSelfPlayer(obs);
  const opponents = getAliveOpponents(obs);
  if (self.eliminated || opponents.length === 0) return [];

  // Regra obrigatória: com 10+ moedas deve contratar mercenário
  if (self.coins >= GAME_CONFIG.mercenaryMandatoryCoins) {
    return opponents.map((opp) => ({
      playerId: self.id,
      type: 'contratar_mercenario',
      target: opp.id,
    }));
  }

  const actions: PlayerActionIntent[] = [];
  const activeEvent = obs.publicState.activeEvent;

  for (const type of ALL_ACTION_TYPES) {
    if (type === 'comprar_informacao' && activeEvent === 'noite_tempestade') {
      continue;
    }
    if (type === 'apostar_sorte' && !self.luckToken) {
      continue;
    }
    const cost = getActionCost(type, activeEvent);
    if (self.coins < cost) {
      continue;
    }

    const rule = ACTION_RULES[type];
    if (rule.requiresTarget) {
      for (const opp of opponents) {
        actions.push({ playerId: self.id, type, target: opp.id });
      }
    } else {
      actions.push({ playerId: self.id, type });
    }
  }

  return actions;
}

/**
 * Gera estritamente todas as reações válidas para o bot na janela de reação atual.
 */
export function getValidReactions(obs: BotObservation): ReactionIntent[] {
  const selfId = obs.selfId;
  const phase = obs.publicState.phase;
  const pending = obs.publicState.pendingAction;
  const window = obs.publicState.reactionWindow;

  const reactions: ReactionIntent[] = [{ kind: 'pass', playerId: selfId }];

  if (!window || !pending || !window.eligible.includes(selfId) || window.passed.includes(selfId)) {
    return reactions;
  }

  if (phase === 'action_challenge_window' || phase === 'block_challenge_window') {
    reactions.push({ kind: 'challenge', playerId: selfId });
    return reactions;
  }

  if (phase === 'block_window') {
    const rule = ACTION_RULES[pending.type];
    if (rule.blockType && rule.blockableBy.length > 0) {
      for (const char of rule.blockableBy) {
        reactions.push({
          kind: 'block',
          playerId: selfId,
          blockType: rule.blockType,
          claimedCharacter: char,
        });
      }
    }
  }

  return reactions;
}

/**
 * Pontua todas as ações válidas via Utility AI + Probabilidade Condicional + Personalidade.
 */
export function scoreActions(
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  personality: BotPersonality,
  difficulty: BotDifficulty,
  rng: RandomGenerator,
  counts?: CardCountReport,
): ScoredChoice<PlayerActionIntent>[] {
  const valid = getValidActions(obs);
  if (valid.length === 0) return [];

  const self = getSelfPlayer(obs);
  const opponents = getAliveOpponents(obs);
  const ownChars = getOwnActiveCharacters(obs);
  const profile = PERSONALITIES[personality];
  const diffProfile = DIFFICULTIES[difficulty];
  const cardCounts = counts ?? computeCardCounts(obs);
  const activeEvent = obs.publicState.activeEvent;

  // Mapa de ameaça por adversário
  const threatMap = new Map<string, number>();
  let maxThreat = 1;
  for (const opp of opponents) {
    const t = evaluateThreat(obs, memory, opp);
    threatMap.set(opp.id, t);
    if (t > maxThreat) maxThreat = t;
  }

  const scored: ScoredChoice<PlayerActionIntent>[] = [];

  for (const action of valid) {
    const rule = ACTION_RULES[action.type];
    const target = action.target
      ? opponents.find((o) => o.id === action.target)
      : undefined;
    const targetThreatNorm = target ? (threatMap.get(target.id) ?? 1) / maxThreat : 0;
    const isBluff =
      rule.claimedCharacter !== undefined && !ownChars.includes(rule.claimedCharacter);

    let score = 0;

    // 1. Valor base da ação (ganho esperado de recursos, dano de influência, informação)
    switch (action.type) {
      case 'trabalhar': {
        const gain =
          activeEvent === 'festival_medieval'
            ? GAME_CONFIG.rewards.festivalTrabalhar
            : GAME_CONFIG.rewards.trabalhar;
        score = gain * 2.2 + profile.caution * 1.4;
        break;
      }
      case 'explorar': {
        const pBlock = estimateBlockProbability(
          obs,
          memory,
          rule.blockableBy,
          rule.blockTargetOnly,
          undefined,
          difficulty,
          cardCounts,
        );
        const expectedCoins = GAME_CONFIG.rewards.explorar * (1 - pBlock);
        score = expectedCoins * 2.25 + profile.caution * 0.4;
        break;
      }
      case 'contratar_mercenario': {
        // Irrefutável e imbloqueável — remove 1 influência do alvo mais perigoso
        const killBonus = target && target.influence === 1 ? 5.5 : 0;
        const mandatoryBonus = self.coins >= GAME_CONFIG.mercenaryMandatoryCoins ? 20 : 0;
        score =
          9.5 +
          targetThreatNorm * 4.5 +
          killBonus +
          profile.aggression * 3.5 +
          mandatoryBonus;
        break;
      }
      case 'comprar_informacao': {
        const knownAlready = target
          ? (memory?.getOpponent(target.id)?.observedCards.length ?? 0)
          : 0;
        const infoValue = knownAlready === 0 ? 3.2 : 1.0;
        const detectiveBonus = personality === 'detetive' ? 3.2 : 0;
        // Só vale gastar 3 moedas se sobrarem recursos ou for detetive
        const affordabilityPenalty = self.coins < 5 ? -2.0 : 0;
        score =
          infoValue +
          targetThreatNorm * 1.2 +
          detectiveBonus +
          affordabilityPenalty -
          profile.aggression * 0.8;
        break;
      }
      case 'apostar_sorte': {
        // EV = 0.4*3 + 0.3*2 + 0.2*(-1) + 0.1*(-2) = +1.4 moedas, sem risco de desafio/bloqueio!
        const coinNeed = self.coins < 7 ? 1.5 : 0.4;
        score = 3.4 + coinNeed + (1 - profile.caution) * 1.2;
        break;
      }
      case 'habilidade_mercador': {
        score = GAME_CONFIG.rewards.mercador * 2.4 + (self.coins < 7 ? 1.4 : 0.2);
        break;
      }
      case 'habilidade_ladina': {
        const stealable = target ? Math.min(GAME_CONFIG.rewards.ladinaSteal, target.coins) : 0;
        if (stealable === 0) {
          score = -5.0; // Roubar de quem tem 0 moedas é inútil
        } else {
          const pBlock = estimateBlockProbability(
            obs,
            memory,
            rule.blockableBy,
            rule.blockTargetOnly,
            target?.id,
            difficulty,
            cardCounts,
          );
          // Ganho líquido = moedas ganhas + moedas tiradas do alvo
          const swing = stealable * 2.1 * (1 - pBlock);
          score = swing + targetThreatNorm * 2.2 + profile.aggression * 1.4;
        }
        break;
      }
      case 'habilidade_guardiao': {
        // Ganha 1 moeda + protege outro jogador da Assassina
        // Em 2 jogadores, proteger o único adversário só ajuda se você não vai assassiná-lo
        const protectValue = opponents.length > 1 ? 0.6 : -0.4;
        score = 2.0 + protectValue + profile.caution * 1.2;
        break;
      }
      case 'habilidade_assassina': {
        if (target?.protectedFromAssassin) {
          score = -8.0; // Alvo protegido pelo Guardião desperdiça 3 moedas!
        } else {
          const cost = getActionCost('habilidade_assassina', activeEvent);
          const pBlock = estimateBlockProbability(
            obs,
            memory,
            rule.blockableBy,
            rule.blockTargetOnly,
            target?.id,
            difficulty,
            cardCounts,
          );
          const killBonus = target && target.influence === 1 ? 5.0 : 0;
          const expectedImpact = (10.0 + killBonus + targetThreatNorm * 4.2) * (1 - pBlock);
          score = expectedImpact - cost * 0.9 + profile.aggression * 3.8;
        }
        break;
      }
      case 'habilidade_alquimista': {
        // Útil quando a mão atual tem cartas fracas ou duplicadas ou poucas opções ofensivas
        const hasStrongCard =
          ownChars.includes('mercador') ||
          ownChars.includes('assassina') ||
          ownChars.includes('ladina');
        const dupPenalty = new Set(ownChars).size < ownChars.length ? 2.0 : 0;
        const deckOk = obs.publicState.deckCount >= 2 ? 0 : -6.0;
        score = (hasStrongCard ? 2.1 : 4.2) + dupPenalty + deckOk + profile.caution * 0.8;
        break;
      }
      case 'habilidade_oraculo': {
        const knownAlready = target
          ? (memory?.getOpponent(target.id)?.observedCards.length ?? 0)
          : 0;
        const detectiveBonus = personality === 'detetive' ? 3.5 : 0;
        score =
          (knownAlready === 0 ? 4.4 : 1.6) +
          targetThreatNorm * 1.5 +
          detectiveBonus +
          (personality === 'estrategista' ? 1.2 : 0);
        break;
      }
      case 'habilidade_barbaro': {
        const destroyable = target
          ? Math.min(GAME_CONFIG.rewards.barbaroDestroy, target.coins)
          : 0;
        if (destroyable <= 1) {
          score = -3.5; // Gastar 2 moedas para destruir 0 ou 1 moeda é ruim
        } else {
          const stopMercenaryBonus =
            target && target.coins >= 7 && target.coins - destroyable < 7 ? 4.5 : 0;
          score =
            destroyable * 1.6 -
            GAME_CONFIG.costs.barbaro * 1.1 +
            stopMercenaryBonus +
            targetThreatNorm * 2.0 +
            profile.aggression * 2.4;
        }
        break;
      }
      case 'habilidade_ilusionista': {
        const hasWeakHand = !ownChars.includes('mercador') && !ownChars.includes('assassina');
        score = (hasWeakHand ? 3.8 : 1.8) + targetThreatNorm * 1.4 + profile.bluff * 0.9;
        break;
      }
    }

    // 2. Ajuste de blefe vs verdade para habilidades de personagem
    if (rule.claimedCharacter) {
      if (isBluff) {
        const pChallenged = estimateChallengeRisk(obs, memory, rule.claimedCharacter, cardCounts);
        const remainingCopies = cardCounts.remainingCounts[rule.claimedCharacter];

        // Se todas as cópias já estão reveladas, blefar é suicídio em níveis altos
        const impossiblePenalty =
          remainingCopies === 0
            ? difficulty === 'dificil' || difficulty === 'mestre'
              ? 14.0
              : difficulty === 'normal'
                ? 7.0
                : 2.0
            : 0;

        // Se estamos em mesa cheia (4+ vivos), evitar blefar cedo sem necessidade protege nossa influência
        const tableSizePenalty = opponents.length >= 3 && self.influence <= 2 ? 1.5 : 0;
        const difficultyDiscipline =
          difficulty === 'mestre' ? 1.8 : difficulty === 'dificil' ? 1.2 : 0;

        // Custo de perder influência se pego no blefe (muito maior quando só tem 1 carta!)
        const deathMultiplier = self.influence === 1 ? 2.4 : 1.25;
        const bluffPenalty =
          pChallenged * 10.5 * deathMultiplier * (1.25 - profile.bluff * 0.85) +
          profile.caution * 3.2 +
          tableSizePenalty +
          difficultyDiscipline +
          impossiblePenalty;

        // Personalidade mentirosa gosta de blefar quando o risco é razoável
        const liarBonus = personality === 'mentiroso' ? 2.6 : profile.bluff * 1.2;
        score = score - bluffPenalty + liarBonus;
      } else {
        // Possuir a carta de verdade dá bônus de segurança (e até pode induzir desafio adversário!)
        score += 2.2;
      }
    }

    // 3. Personalidade caótica e ruído de dificuldade (erro intencional)
    if (profile.randomness > 0) {
      score += (rng() - 0.5) * profile.randomness * 8.0;
    }
    if (diffProfile.mistakeRate > 0) {
      score += (rng() - 0.5) * diffProfile.mistakeRate * 10.0;
    }

    // Desempate determinístico leve
    score += rng() * 0.01;
    scored.push({ choice: action, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

/**
 * Pontua todas as reações válidas (passar, desafiar, bloquear).
 */
export function scoreReactions(
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  personality: BotPersonality,
  difficulty: BotDifficulty,
  rng: RandomGenerator,
  counts?: CardCountReport,
): ScoredChoice<ReactionIntent>[] {
  const valid = getValidReactions(obs);
  if (valid.length <= 1) {
    return valid.map((choice) => ({ choice, score: 0 }));
  }

  const self = getSelfPlayer(obs);
  const ownChars = getOwnActiveCharacters(obs);
  const profile = PERSONALITIES[personality];
  const diffProfile = DIFFICULTIES[difficulty];
  const cardCounts = counts ?? computeCardCounts(obs);
  const pending = obs.publicState.pendingAction;
  const phase = obs.publicState.phase;

  const scored: ScoredChoice<ReactionIntent>[] = [];

  for (const reaction of valid) {
    let score = 0;

    if (reaction.kind === 'pass') {
      // Baseline de segurança
      score = 1.6 + profile.caution * 1.0;

      // Se estamos sendo assassinados sem proteção e temos 1 influência, passar significa eliminação!
      if (
        pending &&
        pending.type === 'habilidade_assassina' &&
        pending.target === self.id &&
        !self.protectedFromAssassin
      ) {
        if (phase === 'block_window') {
          score -= self.influence === 1 ? 12.0 : 5.0;
        } else if (phase === 'action_challenge_window' && self.influence === 1) {
          score -= 1.5;
        }
      }
    } else if (reaction.kind === 'challenge' && pending) {
      const isBlockChallenge = phase === 'block_challenge_window' && pending.block !== undefined;
      const challengedId = isBlockChallenge ? pending.block!.by : pending.actor;
      const claimedChar = isBlockChallenge
        ? pending.block!.claimedCharacter
        : pending.claimedCharacter;

      if (!claimedChar) {
        score = -100;
      } else {
        const pTruthful = estimateCharacterProbability(
          obs,
          memory,
          challengedId,
          claimedChar,
          difficulty,
          cardCounts,
          true,
        );
        const pBluff = 1 - pTruthful;

        // Prova absoluta de blefe (0 cópias disponíveis)!
        if (pTruthful === 0 && (difficulty === 'dificil' || difficulty === 'mestre')) {
          score = 25.0;
        } else {
          // Ganho se vencer desafio: adversário perde 1 influência + ganhamos 1 moeda + cancela ação
          const isTargetedAtSelf = pending.target === self.id;
          const winValue = 7.5 + (isTargetedAtSelf ? 3.5 : 0);
          // Perda se errar desafio: perdemos 1 influência (crítico se temos apenas 1 carta!)
          const loseCost = self.influence === 1 ? 15.0 : 10.5;

          const ev = pBluff * winValue - pTruthful * loseCost;
          const personalityShift =
            (profile.challenge - 0.5) * 3.8 - (profile.caution - 0.4) * 2.0;
          score = ev + personalityShift;
        }
      }
    } else if (reaction.kind === 'block' && pending) {
      const hasCard = ownChars.includes(reaction.claimedCharacter);
      const isAssassin = pending.type === 'habilidade_assassina';
      const isSteal = pending.type === 'habilidade_ladina';
      const isExplore = pending.type === 'explorar';

      let blockBenefit = 0;
      if (isAssassin && pending.target === self.id) {
        blockBenefit = self.influence === 1 ? 14.0 : 9.0;
      } else if (isSteal && pending.target === self.id) {
        blockBenefit = Math.min(2, self.coins) * 2.5 + 1.5;
      } else if (isExplore) {
        const actor = obs.publicState.players.find((p) => p.id === pending.actor);
        const actorThreat = actor ? evaluateThreat(obs, memory, actor) : 2;
        blockBenefit = 2.0 + Math.min(3.0, actorThreat * 0.25);
      }

      if (hasCard) {
        score = blockBenefit + 3.5;
      } else {
        const pChallenged = estimateChallengeRisk(
          obs,
          memory,
          reaction.claimedCharacter,
          cardCounts,
        );
        const remaining = cardCounts.remainingCounts[reaction.claimedCharacter];
        const impossiblePenalty =
          remaining === 0 && (difficulty === 'dificil' || difficulty === 'mestre') ? 14.0 : 0;

        // Se é assassinato com 1 carta restante, blefar Guardião é melhor que morrer de graça!
        const desperationBonus =
          isAssassin && pending.target === self.id && self.influence === 1 ? 7.5 : 0;
        const bluffCost =
          pChallenged * (self.influence === 1 ? 12.0 : 8.5) * (1.2 - profile.bluff * 0.7) +
          profile.caution * 3.0 +
          impossiblePenalty;

        score = blockBenefit - bluffCost + profile.bluff * 2.5 + desperationBonus;
      }
    }

    if (profile.randomness > 0) {
      score += (rng() - 0.5) * profile.randomness * 6.0;
    }
    if (diffProfile.mistakeRate > 0) {
      score += (rng() - 0.5) * diffProfile.mistakeRate * 8.0;
    }

    score += rng() * 0.01;
    scored.push({ choice: reaction, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

/**
 * Avalia o valor estratégico de manter uma carta específica na mão do bot.
 */
export function evaluateCardKeepValue(
  character: CharacterId,
  obs: BotObservation,
  personality: BotPersonality,
): number {
  const self = getSelfPlayer(obs);
  const profile = PERSONALITIES[personality];
  const aliveCount = obs.publicState.players.filter((p) => !p.eliminated).length;

  const baseValues: Record<CharacterId, number> = {
    mercador: 8.5, // Economia forte (+3) + bloqueia roubo
    assassina: 8.0 + profile.aggression * 2.0, // Eliminação barata (3 moedas)
    guardiao: 7.4 + profile.caution * 2.0, // Defesa contra Assassina e bloqueia Explorar
    ladina: 7.2 + profile.aggression * 1.2, // Roubo + bloqueia roubo
    oraculo: 6.0 + (personality === 'detetive' ? 2.5 : 0),
    alquimista: 5.8 + (obs.publicState.deckCount >= 2 ? 0.8 : -2.0),
    barbaro: 5.5 + profile.aggression * 1.5,
    ilusionista: 5.2 + profile.bluff * 1.2,
  };

  let val = baseValues[character];

  // No endgame (2-3 jogadores), cartas ofensivas e defensivas (Assassina/Guardião/Ladina) valem mais
  if (aliveCount <= 3) {
    if (character === 'assassina' || character === 'guardiao' || character === 'ladina') {
      val += 1.5;
    }
  }

  // Se temos poucas moedas, Mercador é ouro puro
  if (self.coins < 4 && character === 'mercador') {
    val += 1.8;
  }

  return val;
}

/**
 * Seleciona cartas válidas para perda de influência, devolução do Alquimista ou troca do Ilusionista.
 * Em todos os três casos, o jogador quer ENTREGAR/DESCARTAR/DEVOLVER as cartas de MENOR valor estratégico.
 */
export function selectCardsByUtility(
  obs: BotObservation,
  options: CardId[],
  mustPick: number,
  personality: BotPersonality,
  difficulty: BotDifficulty,
  rng: RandomGenerator,
): CardId[] {
  if (options.length <= mustPick) {
    return options.slice(0, mustPick);
  }

  const diffProfile = DIFFICULTIES[difficulty];
  const cardById = new Map(obs.privateState.hand.map((c) => [c.id, c]));

  // Contar duplicatas para preferir descartar cópia redundante quando tudo mais for igual
  const charFreq = new Map<CharacterId, number>();
  for (const id of options) {
    const char = cardById.get(id)?.character;
    if (char) {
      charFreq.set(char, (charFreq.get(char) ?? 0) + 1);
    }
  }

  const ranked = options.map((id) => {
    const char = cardById.get(id)?.character;
    let keepVal = char ? evaluateCardKeepValue(char, obs, personality) : 5.0;
    if (char && (charFreq.get(char) ?? 0) > 1) {
      keepVal -= 1.2; // Duplicata tem menor utilidade marginal
    }
    if (diffProfile.mistakeRate > 0) {
      keepVal += (rng() - 0.5) * diffProfile.mistakeRate * 10.0;
    }
    keepVal += rng() * 0.01;
    return { id, keepVal };
  });

  // Ordenar da MENOR utilidade para a MAIOR (descartar/devolver/trocar as piores)
  ranked.sort((a, b) => a.keepVal - b.keepVal);
  return ranked.slice(0, mustPick).map((r) => r.id);
}
