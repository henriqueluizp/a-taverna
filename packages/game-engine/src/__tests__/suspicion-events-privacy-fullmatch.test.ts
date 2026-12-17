import { describe, expect, it } from 'vitest';
import { TavernaError, type MatchStats, type TavernEventId } from '@taverna/shared';
import { EVENT_ORDER } from '@taverna/config';
import {
  applyTavernEvent,
  createGameEngine,
  createSeededRng,
  type EventTargetPlayer,
  type TavernaGameEngine,
} from '../index.js';

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Jogador ${i + 1}`,
    avatar: 'aventureiro',
    isBot: i > 0,
  }));
}

describe('Suspeita, Eventos da Taverna, Privacidade e Partida Completa', () => {
  it('aplica todos os 7 eventos da taverna corretamente', () => {
    const basePlayers = (): EventTargetPlayer[] => [
      { id: 'p1', nickname: 'A', coins: 0, luckToken: false, eliminated: false },
      { id: 'p2', nickname: 'B', coins: 2, luckToken: true, eliminated: false },
      { id: 'p3', nickname: 'C', coins: 5, luckToken: false, eliminated: true },
    ];
    const baseStats = (): Record<string, MatchStats> => ({
      p1: { bluffs: 0, bluffsSucceeded: 0, challengesCorrect: 0, challengesWrong: 0, goldEarned: 0, eliminations: 0 },
      p2: { bluffs: 0, bluffsSucceeded: 0, challengesCorrect: 0, challengesWrong: 0, goldEarned: 0, eliminations: 0 },
      p3: { bluffs: 0, bluffsSucceeded: 0, challengesCorrect: 0, challengesWrong: 0, goldEarned: 0, eliminations: 0 },
    });

    // 1. rodada_cerveja
    {
      const ps = basePlayers();
      const st = baseStats();
      const res = applyTavernEvent('rodada_cerveja', ps, st, createSeededRng(1));
      expect(res.persistentEvent).toBeNull();
      expect(ps[0]!.coins).toBe(2);
      expect(ps[1]!.coins).toBe(4);
      expect(ps[2]!.coins).toBe(5); // eliminado não recebe
    }

    // 2. fiscal_reino (nunca negativo)
    {
      const ps = basePlayers();
      const st = baseStats();
      applyTavernEvent('fiscal_reino', ps, st, createSeededRng(1));
      expect(ps[0]!.coins).toBe(0);
      expect(ps[1]!.coins).toBe(1);
    }

    // 3. noite_tempestade
    {
      const res = applyTavernEvent('noite_tempestade', basePlayers(), baseStats(), createSeededRng(1));
      expect(res.persistentEvent).toBe('noite_tempestade');
    }

    // 4. festival_medieval
    {
      const res = applyTavernEvent('festival_medieval', basePlayers(), baseStats(), createSeededRng(1));
      expect(res.persistentEvent).toBe('festival_medieval');
    }

    // 5. cacadores_recompensa
    {
      const res = applyTavernEvent('cacadores_recompensa', basePlayers(), baseStats(), createSeededRng(1));
      expect(res.persistentEvent).toBe('cacadores_recompensa');
    }

    // 6. sorte_viajante (recupera ficha, limite 1)
    {
      const ps = basePlayers();
      applyTavernEvent('sorte_viajante', ps, baseStats(), createSeededRng(1));
      expect(ps[0]!.luckToken).toBe(true);
      expect(ps[1]!.luckToken).toBe(true);
      expect(ps[2]!.luckToken).toBe(false); // eliminado
    }

    // 7. cofre_perdido (menor saldo recebe +3)
    {
      const ps = basePlayers();
      applyTavernEvent('cofre_perdido', ps, baseStats(), createSeededRng(1));
      expect(ps[0]!.coins).toBe(3);
      expect(ps[1]!.coins).toBe(2);
    }
  });

  it('dispara evento da taverna a cada 3 rodadas completas e aplica efeitos temporários por 1 rodada', () => {
    const triggered = new Set<TavernEventId>();

    // Testa múltiplas seeds para observar disparo automático na rodada 3 -> 4 e efeitos de 1 rodada
    for (let seed = 1; seed <= 40; seed++) {
      const engine = createGameEngine({
        roomCode: 'EVT001',
        players: makePlayers(2),
        rng: createSeededRng(seed),
        randomEvents: true,
      });

      let eventId: TavernEventId | null = null;
      // 3 rodadas completas de 2 jogadores = 6 turnos
      for (let t = 0; t < 6; t++) {
        const turn = engine.getPublicState().turnPlayer!;
        const res = engine.declareAction({ playerId: turn, type: 'trabalhar' });
        const ev = res.events.find((e) => e.kind === 'event-triggered');
        if (ev && ev.kind === 'event-triggered') {
          eventId = ev.eventId;
        }
      }

      expect(eventId).not.toBeNull();
      triggered.add(eventId!);

      if (eventId === 'noite_tempestade') {
        expect(engine.getPublicState().activeEvent).toBe('noite_tempestade');
        expect(() =>
          engine.declareAction({ playerId: 'p1', type: 'comprar_informacao', target: 'p2' }),
        ).toThrow(TavernaError);
      } else if (eventId === 'festival_medieval') {
        const coinsBefore = engine.getPublicState().players[0]!.coins;
        engine.declareAction({ playerId: 'p1', type: 'trabalhar' });
        expect(engine.getPublicState().players[0]!.coins).toBe(coinsBefore + 2);
      } else if (eventId === 'cacadores_recompensa') {
        const coinsBefore = engine.getPublicState().players[0]!.coins;
        engine.declareAction({ playerId: 'p1', type: 'habilidade_assassina', target: 'p2' });
        expect(engine.getPublicState().players[0]!.coins).toBe(coinsBefore - 2);
      }

      engine.assertInvariants();
    }

    // Todas os 7 eventos devem ter aparecido na amostragem
    for (const id of EVENT_ORDER) {
      expect(triggered.has(id)).toBe(true);
    }
  });

  it('reduz suspeita em 5 pontos a cada rodada completa respeitando limite mínimo 0', () => {
    let seed = 1;
    let engine = createGameEngine({
      roomCode: 'SUS001',
      players: makePlayers(2),
      rng: createSeededRng(seed),
      randomEvents: false,
    });
    while (engine.getPrivateState('p1').hand.some((c) => c.character === 'mercador')) {
      seed += 1;
      engine = createGameEngine({
        roomCode: 'SUS001',
        players: makePlayers(2),
        rng: createSeededRng(seed),
        randomEvents: false,
      });
    }

    // p1 blefa Mercador e é desmascarado -> +25 suspeita
    engine.declareAction({ playerId: 'p1', type: 'habilidade_mercador' });
    engine.submitReaction({ kind: 'challenge', playerId: 'p2' });
    engine.chooseCards('p1', [engine.getPrivateState('p1').pendingChoice!.options[0]!]);
    expect(engine.getPublicState().players[0]!.suspicion).toBe(25);

    // p2 fecha a rodada 1 -> rodada completa -> suspeita cai para 20
    engine.declareAction({ playerId: 'p2', type: 'trabalhar' });
    expect(engine.getPublicState().players[0]!.suspicion).toBe(20);
    expect(engine.getPublicState().players[1]!.suspicion).toBe(0);
    engine.assertInvariants();
  });

  it('garante privacidade estrita em getPublicState, getPrivateState e getBotObservation', () => {
    const engine = createGameEngine({
      roomCode: 'PRV001',
      players: makePlayers(4),
      rng: createSeededRng(88),
    });

    const pub = engine.getPublicState();
    expect(pub.roomCode).toBe('PRV001');
    expect(pub.deckCount).toBeGreaterThan(0);

    // Estado público não expõe nenhuma propriedade de mão ou baralho
    const pubJson = JSON.stringify(pub);
    expect(pubJson).not.toContain('"hand"');
    expect(pubJson).not.toContain('"knowledge"');
    expect(pubJson).not.toContain('"pendingChoice"');

    for (const p of pub.players) {
      const priv = engine.getPrivateState(p.id);
      expect(priv.playerId).toBe(p.id);
      expect(priv.hand).toHaveLength(3);

      // IDs de cartas privadas não aparecem no estado público
      for (const card of priv.hand) {
        expect(pubJson).not.toContain(card.id);
      }

      // BotObservation contém apenas dados públicos e privados do próprio jogador
      const obs = engine.getBotObservation(p.id);
      expect(obs.selfId).toBe(p.id);
      expect(obs.privateState.playerId).toBe(p.id);
      expect(Object.keys(obs).sort()).toEqual(['privateState', 'publicState', 'selfId']);

      // Nenhum ID de carta de adversários aparece no PrivateGameState do jogador
      const otherIds = pub.players.filter((o) => o.id !== p.id).map((o) => o.id);
      const privJson = JSON.stringify(priv);
      for (const otherId of otherIds) {
        const otherHand = engine.getPrivateState(otherId).hand;
        for (const card of otherHand) {
          expect(privJson).not.toContain(card.id);
        }
      }
    }
  });

  it('executa partida completa determinística de 4 jogadores até a vitória sem UI nem rede', () => {
    const runFullMatch = (seed: number): TavernaGameEngine => {
      const engine = createGameEngine({
        roomCode: 'FUL001',
        players: makePlayers(4),
        rng: createSeededRng(seed),
        randomEvents: true,
      });

      let safetySteps = 0;
      while (engine.getPublicState().phase !== 'finished' && safetySteps < 2000) {
        safetySteps += 1;
        const pub = engine.getPublicState();

        if (pub.phase === 'action_declaration' && pub.turnPlayer) {
          const actor = pub.players.find((p) => p.id === pub.turnPlayer)!;
          const aliveTargets = pub.players.filter((p) => !p.eliminated && p.id !== actor.id);
          const target = aliveTargets[0]!.id;

          if (actor.coins >= 7) {
            engine.declareAction({ playerId: actor.id, type: 'contratar_mercenario', target });
          } else if (actor.coins >= 3 && safetySteps % 3 === 0) {
            engine.declareAction({ playerId: actor.id, type: 'habilidade_assassina', target });
          } else {
            engine.declareAction({ playerId: actor.id, type: 'habilidade_mercador' });
          }
        } else if (pub.reactionWindow) {
          const responder = pub.reactionWindow.eligible.find(
            (id) => !pub.reactionWindow!.passed.includes(id),
          );
          if (responder) {
            engine.submitReaction({ kind: 'pass', playerId: responder });
          }
        } else if (pub.phase === 'choose_card') {
          for (const p of pub.players) {
            const priv = engine.getPrivateState(p.id);
            if (priv.pendingChoice) {
              const pick = priv.pendingChoice.options.slice(0, priv.pendingChoice.mustPick);
              engine.chooseCards(p.id, pick);
              break;
            }
          }
        }

        engine.assertInvariants();
      }

      return engine;
    };

    const e1 = runFullMatch(12345);
    const e2 = runFullMatch(12345);

    const pub1 = e1.getPublicState();
    const pub2 = e2.getPublicState();

    expect(pub1.phase).toBe('finished');
    expect(pub1.winner).not.toBeNull();
    expect(pub1.winner).toBe(pub2.winner);
    expect(pub1.players.filter((p) => !p.eliminated)).toHaveLength(1);
    expect(pub1.players.find((p) => !p.eliminated)!.id).toBe(pub1.winner);

    const stats = e1.getMatchStats();
    const totalEliminations = Object.values(stats).reduce((sum, s) => sum + s.eliminations, 0);
    expect(totalEliminations).toBe(3);
  });

  it('resolve empate por limite de duração (D-06) escolhendo o vencedor pelos critérios determinísticos', () => {
    let clock = 1_000_000;
    const engine = createGameEngine({
      roomCode: 'LIM001',
      players: makePlayers(2),
      rng: createSeededRng(77),
      now: () => clock,
      maxDurationMinutes: 5,
      randomEvents: false,
    });

    // p1 ganha mais moedas que p2
    engine.declareAction({ playerId: 'p1', type: 'explorar' });
    engine.submitReaction({ kind: 'pass', playerId: 'p2' });
    expect(engine.getPublicState().players[0]!.coins).toBe(5);

    // Avança o relógio além do limite de 5 minutos
    clock += 6 * 60_000;
    engine.declareAction({ playerId: 'p2', type: 'trabalhar' });

    const pub = engine.getPublicState();
    expect(pub.phase).toBe('finished');
    // Mesma influência (3), mas p1 tem 5 moedas vs 4 de p2 -> p1 vence!
    expect(pub.winner).toBe('p1');
    engine.assertInvariants();
  });
});
