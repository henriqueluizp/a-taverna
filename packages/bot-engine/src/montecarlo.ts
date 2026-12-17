import type {
  BotObservation,
  BotPersonality,
  CharacterId,
  PlayerActionIntent,
  PlayerId,
  RandomGenerator,
  ReactionIntent,
} from '@taverna/shared';
import { CHARACTER_IDS } from '@taverna/shared';
import { DIFFICULTIES, GAME_CONFIG, PERSONALITIES } from '@taverna/config';
import { ACTION_RULES, getActionCost } from '@taverna/game-engine';
import type { BotMemoryLike, MonteCarloResult } from './types.js';
import {
  computeCardCounts,
  estimateCharacterProbability,
  evaluateThreat,
  type CardCountReport,
} from './inference.js';
import {
  getAliveOpponents,
  getOwnActiveCharacters,
  getSelfPlayer,
  scoreActions,
  scoreReactions,
} from './utility.js';

interface SampledWorld {
  hands: Map<PlayerId, CharacterId[]>;
}

/**
 * Amostra um estado oculto de mãos adversárias estritamente compatível com `BotObservation`
 * (usando apenas o pool de cartas desconhecidas restantes, crenças legítimas de memória e
 * condicionamento Bayesiano caso haja uma declaração ativa).
 */
function sampleCompatibleWorld(
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  counts: CardCountReport,
  rng: RandomGenerator,
  activeClaim?: { playerId: PlayerId; character: CharacterId; posteriorProb: number },
): SampledWorld {
  const pool: CharacterId[] = [];
  for (const char of CHARACTER_IDS) {
    const rem = counts.remainingCounts[char];
    for (let i = 0; i < rem; i++) {
      pool.push(char);
    }
  }

  // Fisher-Yates no pool
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }

  const hands = new Map<PlayerId, CharacterId[]>();
  const opponents = getAliveOpponents(obs);

  // 0. Se estamos avaliando uma reação a uma declaração ativa, condicionar a mão do declarante
  // pela probabilidade Bayesiana posterior (compatível com o pool restante!)
  if (activeClaim && counts.remainingCounts[activeClaim.character] > 0) {
    const claimer = opponents.find((o) => o.id === activeClaim.playerId);
    if (claimer && claimer.influence > 0 && rng() < activeClaim.posteriorProb) {
      const idx = pool.indexOf(activeClaim.character);
      if (idx !== -1) {
        hands.set(claimer.id, [pool.splice(idx, 1)[0]!]);
      }
    }
  }

  // 1. Alocar observações legítimas de alta confiança (Oráculo / Comprar informação)
  for (const opp of opponents) {
    const assigned = hands.get(opp.id) ?? [];
    const rec = memory?.getOpponent(opp.id);
    if (rec) {
      for (const belief of rec.observedCards) {
        if (assigned.length >= opp.influence) break;
        if (rng() <= belief.confidence) {
          const poolIdx = pool.indexOf(belief.character);
          if (poolIdx !== -1) {
            assigned.push(pool.splice(poolIdx, 1)[0]!);
          }
        }
      }
    }
    hands.set(opp.id, assigned);
  }

  // 2. Preencher os slots restantes dos adversários com o pool embaralhado
  let cursor = 0;
  for (const opp of opponents) {
    const assigned = hands.get(opp.id)!;
    while (assigned.length < opp.influence && cursor < pool.length) {
      const candidate = pool[cursor++]!;
      // Se o declarante foi sorteado como blefando neste mundo, evitar dar a carta declarada por acaso
      if (
        activeClaim &&
        opp.id === activeClaim.playerId &&
        assigned.length === 0 &&
        candidate === activeClaim.character &&
        activeClaim.posteriorProb < 0.99
      ) {
        continue;
      }
      assigned.push(candidate);
    }
    // Garantir tamanho exato da mão caso tenha pulado alguma carta
    while (assigned.length < opp.influence && pool.length > 0) {
      assigned.push(pool[pool.length - 1]!);
    }
  }

  return { hands };
}

/**
 * Estima o valor esperado de uma ação dentro de um mundo oculto amostrado (rollout rápido de 1 turno
 * com adaptação ao histórico de desafios/bloqueios dos adversários).
 */
function simulateActionInWorld(
  action: PlayerActionIntent,
  world: SampledWorld,
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  personality: BotPersonality,
  counts: CardCountReport,
  rng: RandomGenerator,
): number {
  const self = getSelfPlayer(obs);
  const opponents = getAliveOpponents(obs);
  const ownChars = getOwnActiveCharacters(obs);
  const rule = ACTION_RULES[action.type];
  const profile = PERSONALITIES[personality];
  const target = action.target ? opponents.find((o) => o.id === action.target) : undefined;
  const activeEvent = obs.publicState.activeEvent;

  let myCoinsDelta = -getActionCost(action.type, activeEvent);
  let myInfluenceDelta = 0;
  let targetInfluenceDelta = 0;
  let targetCoinsDelta = 0;
  let strategicBonus = 0;

  // 1. Simular janela de desafio da ação
  if (rule.challengeable && rule.claimedCharacter) {
    const iHaveCard = ownChars.includes(rule.claimedCharacter);
    let someoneChallenges = false;

    for (const opp of opponents) {
      const oppHand = world.hands.get(opp.id) ?? [];
      const oppCopiesOfClaimed = oppHand.filter((c) => c === rule.claimedCharacter).length;
      const rec = memory?.getOpponent(opp.id);

      // Se o adversário tem muitas cópias da carta que eu declarei (ou revelou tudo), ele desafia!
      let pChallenge = 0.05 + (self.suspicion / 100) * 0.22;
      if (oppCopiesOfClaimed >= counts.remainingCounts[rule.claimedCharacter] && oppCopiesOfClaimed > 0) {
        pChallenge = 0.85;
      } else if (oppCopiesOfClaimed > 0) {
        pChallenge += 0.22 * oppCopiesOfClaimed;
      }
      if (rec && rec.challengesMade > 0) {
        pChallenge += Math.min(0.25, rec.challengesMade * 0.05);
      }
      if (opp.id === action.target && action.type === 'habilidade_assassina') {
        pChallenge += 0.15;
      }
      if (opp.influence === 1) {
        pChallenge *= 0.65;
      }

      if (rng() < Math.min(0.95, pChallenge)) {
        someoneChallenges = true;
        if (iHaveCard) {
          // Ganho o desafio: adversário perde 1 influência e eu continuo a ação!
          targetInfluenceDelta -= opp.id === target?.id ? 1 : 0.7;
          strategicBonus += 5.5;
        } else {
          // Perco o desafio: perco 1 influência e ação é cancelada!
          myInfluenceDelta -= 1;
          return evaluateWorldOutcome(
            self,
            target,
            myCoinsDelta,
            myInfluenceDelta,
            0,
            0,
            -3.0,
            obs,
            memory,
            profile,
          );
        }
        break;
      }
    }

    if (someoneChallenges && !iHaveCard) {
      return -20;
    }
  }

  // 2. Simular janela de bloqueio
  if (rule.blockableBy.length > 0) {
    const eligibleBlockers = rule.blockTargetOnly
      ? target
        ? [target]
        : []
      : opponents;

    let blocked = false;
    for (const opp of eligibleBlockers) {
      const oppHand = world.hands.get(opp.id) ?? [];
      const hasBlocker = rule.blockableBy.some((b) => oppHand.includes(b));
      const pBlock = hasBlocker
        ? 0.9
        : action.type === 'habilidade_assassina' && opp.influence === 1
          ? 0.45
          : 0.08;

      if (rng() < pBlock) {
        blocked = true;
        break;
      }
    }

    if (blocked) {
      return evaluateWorldOutcome(
        self,
        target,
        myCoinsDelta,
        myInfluenceDelta,
        targetInfluenceDelta,
        targetCoinsDelta,
        strategicBonus - 1.5,
        obs,
        memory,
        profile,
      );
    }
  }

  // 3. Resolver efeito da ação
  switch (action.type) {
    case 'trabalhar':
      myCoinsDelta +=
        activeEvent === 'festival_medieval'
          ? GAME_CONFIG.rewards.festivalTrabalhar
          : GAME_CONFIG.rewards.trabalhar;
      break;
    case 'explorar':
      myCoinsDelta += GAME_CONFIG.rewards.explorar;
      break;
    case 'contratar_mercenario':
      targetInfluenceDelta -= 1;
      break;
    case 'comprar_informacao':
      strategicBonus += 2.2;
      break;
    case 'apostar_sorte':
      myCoinsDelta += 1.4; // EV exato
      break;
    case 'habilidade_mercador':
      myCoinsDelta += GAME_CONFIG.rewards.mercador;
      break;
    case 'habilidade_ladina':
      if (target) {
        const stolen = Math.min(GAME_CONFIG.rewards.ladinaSteal, target.coins);
        myCoinsDelta += stolen;
        targetCoinsDelta -= stolen;
      }
      break;
    case 'habilidade_guardiao':
      myCoinsDelta += GAME_CONFIG.rewards.guardiao;
      strategicBonus += opponents.length > 1 ? 0.5 : -0.3;
      break;
    case 'habilidade_assassina':
      if (target && !target.protectedFromAssassin) {
        targetInfluenceDelta -= 1;
      } else {
        strategicBonus -= 6.0;
      }
      break;
    case 'habilidade_alquimista':
      strategicBonus += obs.publicState.deckCount >= 2 ? 3.2 : -4.0;
      break;
    case 'habilidade_oraculo':
      strategicBonus += 3.5;
      break;
    case 'habilidade_barbaro':
      if (target) {
        const destroyed = Math.min(GAME_CONFIG.rewards.barbaroDestroy, target.coins);
        targetCoinsDelta -= destroyed;
        if (target.coins >= 7 && target.coins - destroyed < 7) {
          strategicBonus += 3.8;
        }
      }
      break;
    case 'habilidade_ilusionista':
      strategicBonus += 2.6;
      break;
  }

  return evaluateWorldOutcome(
    self,
    target,
    myCoinsDelta,
    myInfluenceDelta,
    targetInfluenceDelta,
    targetCoinsDelta,
    strategicBonus,
    obs,
    memory,
    profile,
  );
}

function evaluateWorldOutcome(
  self: ReturnType<typeof getSelfPlayer>,
  target: ReturnType<typeof getSelfPlayer> | undefined,
  myCoinsDelta: number,
  myInfluenceDelta: number,
  targetInfluenceDelta: number,
  targetCoinsDelta: number,
  strategicBonus: number,
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  profile: (typeof PERSONALITIES)[BotPersonality],
): number {
  const newMyInf = self.influence + myInfluenceDelta;
  if (newMyInf <= 0) {
    return -50; // Eliminação própria é o pior desfecho
  }

  let val = 0;
  val += myCoinsDelta * 2.1;
  val += myInfluenceDelta * (self.influence === 1 ? 18 : 11);

  if (target) {
    const threatWeight = 1 + Math.min(1.5, evaluateThreat(obs, memory, target) / 15);
    val += -targetInfluenceDelta * (9.5 * threatWeight + profile.aggression * 2.5);
    if (target.influence + targetInfluenceDelta <= 0) {
      val += 6.0; // Bônus de eliminação
    }
    val += -targetCoinsDelta * 1.4;
  }

  // Bônus por alcançar 7 moedas (ameaça de mercenário no próximo turno)
  if (self.coins < 7 && self.coins + myCoinsDelta >= 7) {
    val += 2.5;
  }

  val += strategicBonus;
  return val;
}

/**
 * Executa simulação Monte Carlo limitada por orçamento de CPU (`cpuBudgetMs`) para escolha de ação
 * no nível Mestre. Sempre garante fallback para a melhor ação válida encontrada pela Utility AI.
 */
export function runMonteCarloAction(
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  personality: BotPersonality,
  rng: RandomGenerator,
  cpuBudgetMs?: number,
  maxSamples?: number,
): MonteCarloResult<PlayerActionIntent> {
  const start = performance.now();
  const budget = cpuBudgetMs ?? DIFFICULTIES.mestre.cpuBudgetMs;
  const targetSamples = maxSamples ?? DIFFICULTIES.mestre.monteCarloSamples;
  const counts = computeCardCounts(obs);

  // 1. Utility AI fornece ordenação inicial e fallback garantido
  const heuristicRanked = scoreActions(obs, memory, personality, 'mestre', rng, counts);
  if (heuristicRanked.length === 0) {
    throw new Error('Nenhuma ação válida disponível para Monte Carlo.');
  }

  const fallbackChoice = heuristicRanked[0]!.choice;
  if (heuristicRanked.length === 1 || targetSamples <= 0 || budget <= 0) {
    return {
      choice: fallbackChoice,
      samplesEvaluated: 0,
      elapsedMs: performance.now() - start,
      budgetExceeded: budget <= 0,
    };
  }

  // Avaliar os top K candidatos para concentrar o orçamento de CPU nas melhores opções
  const candidates = heuristicRanked.slice(0, Math.min(8, heuristicRanked.length));
  const totals = new Array<number>(candidates.length).fill(0);
  let samplesEvaluated = 0;
  let budgetExceeded = false;

  for (let s = 0; s < targetSamples; s++) {
    if (performance.now() - start >= budget) {
      budgetExceeded = true;
      break;
    }

    const world = sampleCompatibleWorld(obs, memory, counts, rng);
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i]!;
      const ev = simulateActionInWorld(cand.choice, world, obs, memory, personality, counts, rng);
      totals[i] = totals[i]! + ev;
    }
    samplesEvaluated += 1;
  }

  if (samplesEvaluated === 0) {
    return {
      choice: fallbackChoice,
      samplesEvaluated: 0,
      elapsedMs: performance.now() - start,
      budgetExceeded,
    };
  }

  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const mcAvg = totals[i]! / samplesEvaluated;
    // Combina utilidade esperada Monte Carlo (80%) com heurística estratégica (20%)
    const combined = mcAvg * 0.8 + candidates[i]!.score * 0.2;
    if (combined > bestScore) {
      bestScore = combined;
      bestIdx = i;
    }
  }

  return {
    choice: candidates[bestIdx]!.choice,
    samplesEvaluated,
    elapsedMs: performance.now() - start,
    budgetExceeded,
  };
}

/**
 * Executa simulação Monte Carlo limitada por orçamento de CPU (`cpuBudgetMs`) para escolha de reação
 * no nível Mestre.
 */
export function runMonteCarloReaction(
  obs: BotObservation,
  memory: BotMemoryLike | undefined,
  personality: BotPersonality,
  rng: RandomGenerator,
  cpuBudgetMs?: number,
  maxSamples?: number,
): MonteCarloResult<ReactionIntent> {
  const start = performance.now();
  const budget = cpuBudgetMs ?? DIFFICULTIES.mestre.cpuBudgetMs;
  const targetSamples = Math.min(
    maxSamples ?? DIFFICULTIES.mestre.monteCarloSamples,
    120,
  );
  const counts = computeCardCounts(obs);

  const heuristicRanked = scoreReactions(obs, memory, personality, 'mestre', rng, counts);
  const fallbackChoice = heuristicRanked[0]?.choice ?? { kind: 'pass', playerId: obs.selfId };

  if (heuristicRanked.length <= 1 || targetSamples <= 0 || budget <= 0) {
    return {
      choice: fallbackChoice,
      samplesEvaluated: 0,
      elapsedMs: performance.now() - start,
      budgetExceeded: budget <= 0,
    };
  }

  const pending = obs.publicState.pendingAction;
  const phase = obs.publicState.phase;
  const self = getSelfPlayer(obs);
  const ownChars = getOwnActiveCharacters(obs);

  const totals = new Array<number>(heuristicRanked.length).fill(0);
  let samplesEvaluated = 0;
  let budgetExceeded = false;

  // Calcular probabilidade Bayesiana posterior da declaração ativa (se houver)
  let activeClaim: { playerId: PlayerId; character: CharacterId; posteriorProb: number } | undefined;
  if (pending) {
    const isBlock = phase === 'block_challenge_window' && pending.block !== undefined;
    const claimerId = isBlock ? pending.block!.by : pending.actor;
    const claimedChar = isBlock ? pending.block!.claimedCharacter : pending.claimedCharacter;
    if (claimedChar) {
      const posteriorProb = estimateCharacterProbability(
        obs,
        memory,
        claimerId,
        claimedChar,
        'mestre',
        counts,
        true,
      );
      activeClaim = { playerId: claimerId, character: claimedChar, posteriorProb };
    }
  }

  for (let s = 0; s < targetSamples; s++) {
    if (performance.now() - start >= budget) {
      budgetExceeded = true;
      break;
    }

    const world = sampleCompatibleWorld(obs, memory, counts, rng, activeClaim);

    for (let i = 0; i < heuristicRanked.length; i++) {
      const react = heuristicRanked[i]!.choice;
      let val = 0;

      if (react.kind === 'pass') {
        val = 0.5;
        if (
          pending &&
          pending.type === 'habilidade_assassina' &&
          pending.target === self.id &&
          !self.protectedFromAssassin &&
          phase === 'block_window'
        ) {
          val = self.influence === 1 ? -18 : -9;
        }
      } else if (react.kind === 'challenge' && pending) {
        const isBlock = phase === 'block_challenge_window' && pending.block !== undefined;
        const challengedId = isBlock ? pending.block!.by : pending.actor;
        const claimed = isBlock ? pending.block!.claimedCharacter : pending.claimedCharacter;
        const oppHand = world.hands.get(challengedId) ?? [];
        const hasCard = claimed !== undefined && oppHand.includes(claimed);

        if (hasCard) {
          val = self.influence === 1 ? -16 : -9;
        } else {
          val = pending.target === self.id ? 12 : 8.5;
        }
      } else if (react.kind === 'block' && pending) {
        const iHaveCard = ownChars.includes(react.claimedCharacter);
        const benefit =
          pending.type === 'habilidade_assassina' && pending.target === self.id
            ? self.influence === 1
              ? 16
              : 10
            : pending.type === 'habilidade_ladina' && pending.target === self.id
              ? 4.5
              : 2.5;

        if (iHaveCard) {
          val = benefit + 2.5;
        } else {
          // Em blefe de bloqueio, checar se o ator tem cópias do bloqueador no mundo amostrado
          const actorHand = world.hands.get(pending.actor) ?? [];
          const actorKnowsBluff = actorHand.filter((c) => c === react.claimedCharacter).length;
          const pChallenged = Math.min(0.85, 0.15 + actorKnowsBluff * 0.35 + (self.suspicion / 100) * 0.2);
          val = rng() < pChallenged ? (self.influence === 1 ? -15 : -9) : benefit;
        }
      }

      totals[i] = totals[i]! + val;
    }

    samplesEvaluated += 1;
  }

  if (samplesEvaluated === 0) {
    return {
      choice: fallbackChoice,
      samplesEvaluated: 0,
      elapsedMs: performance.now() - start,
      budgetExceeded,
    };
  }

  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < heuristicRanked.length; i++) {
    const combined = (totals[i]! / samplesEvaluated) * 0.75 + heuristicRanked[i]!.score * 0.25;
    if (combined > bestScore) {
      bestScore = combined;
      bestIdx = i;
    }
  }

  return {
    choice: heuristicRanked[bestIdx]!.choice,
    samplesEvaluated,
    elapsedMs: performance.now() - start,
    budgetExceeded,
  };
}
