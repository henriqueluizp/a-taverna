import type { MatchStats, PlayerId, RandomGenerator, TavernEventId } from '@taverna/shared';
import { EVENT_ORDER, GAME_CONFIG } from '@taverna/config';
import { TAVERN_EVENTS } from '@taverna/game-content';
import { pickRandom } from './rng.js';

export interface EventTargetPlayer {
  id: PlayerId;
  nickname: string;
  coins: number;
  luckToken: boolean;
  eliminated: boolean;
}

export interface AppliedEventResult {
  eventId: TavernEventId;
  name: string;
  description: string;
  /** Evento que permanece ativo durante a próxima rodada (null se imediato). */
  persistentEvent: TavernEventId | null;
  summaryText: string;
}

export function pickRandomTavernEvent(rng: RandomGenerator): TavernEventId {
  return pickRandom(EVENT_ORDER, rng);
}

export function applyTavernEvent(
  eventId: TavernEventId,
  players: readonly EventTargetPlayer[],
  stats: Record<PlayerId, MatchStats>,
  rng: RandomGenerator,
): AppliedEventResult {
  const def = TAVERN_EVENTS[eventId];
  const activePlayers = players.filter((p) => !p.eliminated);

  switch (eventId) {
    case 'rodada_cerveja': {
      for (const p of activePlayers) {
        p.coins += GAME_CONFIG.events.cervejaCoins;
        const st = stats[p.id];
        if (st) st.goldEarned += GAME_CONFIG.events.cervejaCoins;
      }
      return {
        eventId,
        name: def.name,
        description: def.description,
        persistentEvent: null,
        summaryText: `Evento da Taverna — ${def.name}: ${def.description}`,
      };
    }

    case 'fiscal_reino': {
      for (const p of activePlayers) {
        p.coins = Math.max(0, p.coins - GAME_CONFIG.events.fiscalLoss);
      }
      return {
        eventId,
        name: def.name,
        description: def.description,
        persistentEvent: null,
        summaryText: `Evento da Taverna — ${def.name}: ${def.description}`,
      };
    }

    case 'sorte_viajante': {
      for (const p of activePlayers) {
        p.luckToken = true;
      }
      return {
        eventId,
        name: def.name,
        description: def.description,
        persistentEvent: null,
        summaryText: `Evento da Taverna — ${def.name}: ${def.description}`,
      };
    }

    case 'cofre_perdido': {
      let summary = `Evento da Taverna — ${def.name}: ${def.description}`;
      if (activePlayers.length > 0) {
        const minCoins = Math.min(...activePlayers.map((p) => p.coins));
        const tied = activePlayers.filter((p) => p.coins === minCoins);
        const winner = pickRandom(tied, rng);
        winner.coins += GAME_CONFIG.events.cofreCoins;
        const st = stats[winner.id];
        if (st) st.goldEarned += GAME_CONFIG.events.cofreCoins;
        summary = `Evento da Taverna — ${def.name}: ${winner.nickname} recebeu ${GAME_CONFIG.events.cofreCoins} moedas.`;
      }
      return {
        eventId,
        name: def.name,
        description: def.description,
        persistentEvent: null,
        summaryText: summary,
      };
    }

    case 'noite_tempestade':
    case 'festival_medieval':
    case 'cacadores_recompensa': {
      return {
        eventId,
        name: def.name,
        description: def.description,
        persistentEvent: eventId,
        summaryText: `Evento da Taverna — ${def.name}: ${def.description}`,
      };
    }
  }
}
