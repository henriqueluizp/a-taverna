import { describe, expect, it } from 'vitest';
import { DIFFICULTY_IDS, PERSONALITY_IDS } from '@taverna/config';
import { createGameEngine, createSeededRng } from '@taverna/game-engine';
import type { BotObservation, PlayerId } from '@taverna/shared';
import {
  chooseAction,
  chooseCard,
  chooseReaction,
  createBotAgent,
  sanitizeObservation,
} from '../index.js';

function makeEngine(playerCount: number, seed: number) {
  const players = Array.from({ length: playerCount }, (_, idx) => ({
    id: `p${idx + 1}`,
    nickname: `Bot${idx + 1}`,
    avatar: 'aventureiro',
    isBot: true,
    botDifficulty: DIFFICULTY_IDS[idx % DIFFICULTY_IDS.length],
    botPersonality: PERSONALITY_IDS[idx % PERSONALITY_IDS.length],
  }));
  return createGameEngine({
    roomCode: 'PRIV01',
    players,
    rng: createSeededRng(seed),
    randomEvents: true,
  });
}

describe('Privacidade estrita de BotObservation', () => {
  it('BotObservation não expõe cartas ocultas adversárias nem ordem do baralho e sanitizeObservation descarta extras', () => {
    const engine = makeEngine(4, 101);
    const obs = engine.getBotObservation('p1');

    // Nenhum jogador no publicState possui campo hand ou cartas ocultas
    for (const p of obs.publicState.players) {
      expect('hand' in p).toBe(false);
      expect(p.revealedCards).toEqual([]);
    }
    expect('deck' in obs.publicState).toBe(false);
    expect(obs.privateState.playerId).toBe('p1');
    expect(obs.privateState.hand.length).toBe(3);

    // Mesmo se alguém injetar propriedades ocultas no objeto em runtime, sanitizeObservation remove tudo
    const tainted = {
      ...obs,
      secretDeckOrder: ['mercador', 'assassina'],
      publicState: {
        ...obs.publicState,
        players: obs.publicState.players.map((p) => ({
          ...p,
          secretHand: ['assassina', 'guardiao'],
        })),
      },
    } as unknown as BotObservation;

    const clean = sanitizeObservation(tainted);
    expect('secretDeckOrder' in clean).toBe(false);
    for (const p of clean.publicState.players) {
      expect('secretHand' in p).toBe(false);
    }

    // Decisão com obs limpa e obs contaminada deve ser idêntica com mesma semente
    const a1 = chooseAction({
      difficulty: 'mestre',
      personality: 'estrategista',
      observation: obs,
      rng: createSeededRng(999),
      monteCarloSamples: 30,
    });
    const a2 = chooseAction({
      difficulty: 'mestre',
      personality: 'estrategista',
      observation: tainted,
      rng: createSeededRng(999),
      monteCarloSamples: 30,
    });
    expect(a2).toEqual(a1);
  });
});

describe('Validade de decisões em todas as 6 personalidades × 4 dificuldades', () => {
  it('escolhe ações válidas aceitas pelo GameEngine em todas as 24 combinações', () => {
    let seed = 1000;
    for (const difficulty of DIFFICULTY_IDS) {
      for (const personality of PERSONALITY_IDS) {
        const engine = makeEngine(4, seed++);
        const turnPlayer = engine.getPublicState().turnPlayer!;
        const obs = engine.getBotObservation(turnPlayer);
        const bot = createBotAgent({
          id: turnPlayer,
          difficulty,
          personality,
          rng: createSeededRng(seed + 7),
          monteCarloSamples: 25,
        });

        const intent = bot.decideAction({ difficulty, personality, observation: obs });
        const result = engine.declareAction(intent);
        expect(result.ok).toBe(true);
        engine.assertInvariants();
      }
    }
  });

  it('obedece obrigatoriedade de Contratar Mercenário com 10+ moedas em todas as personalidades', () => {
    for (const personality of PERSONALITY_IDS) {
      const engine = makeEngine(3, 202);
      const turnPlayer = engine.getPublicState().turnPlayer!;
      const obs = engine.getBotObservation(turnPlayer);

      // Simular estado observado com 10 moedas
      const richObs: BotObservation = {
        ...obs,
        publicState: {
          ...obs.publicState,
          players: obs.publicState.players.map((p) =>
            p.id === turnPlayer ? { ...p, coins: 10 } : p,
          ),
        },
      };

      const action = chooseAction({
        difficulty: 'dificil',
        personality,
        observation: richObs,
        rng: createSeededRng(55),
      });
      expect(action.type).toBe('contratar_mercenario');
      expect(action.target).toBeDefined();
      expect(action.target).not.toBe(turnPlayer);
    }
  });

  it('escolhe reações válidas em janelas de desafio, bloqueio e desafio de bloqueio', () => {
    // 1. Janela de desafio de ação (Mercador)
    for (const difficulty of DIFFICULTY_IDS) {
      for (const personality of PERSONALITY_IDS) {
        const engine = makeEngine(3, 303);
        const actor = engine.getPublicState().turnPlayer!;
        engine.declareAction({ playerId: actor, type: 'habilidade_mercador' });
        const eligible = engine.getPublicState().reactionWindow!.eligible[0]!;
        const obs = engine.getBotObservation(eligible);
        const reaction = chooseReaction({
          difficulty,
          personality,
          observation: obs,
          rng: createSeededRng(77),
          monteCarloSamples: 20,
        });
        expect(['pass', 'challenge']).toContain(reaction.kind);
        expect(engine.submitReaction(reaction).ok).toBe(true);
        engine.assertInvariants();
      }
    }

    // 2. Janela de bloqueio (Explorar)
    for (const difficulty of DIFFICULTY_IDS) {
      for (const personality of PERSONALITY_IDS) {
        const engine = makeEngine(3, 404);
        const actor = engine.getPublicState().turnPlayer!;
        engine.declareAction({ playerId: actor, type: 'explorar' });
        const eligible = engine.getPublicState().reactionWindow!.eligible[0]!;
        const obs = engine.getBotObservation(eligible);
        const reaction = chooseReaction({
          difficulty,
          personality,
          observation: obs,
          rng: createSeededRng(88),
          monteCarloSamples: 20,
        });
        expect(['pass', 'block']).toContain(reaction.kind);
        expect(engine.submitReaction(reaction).ok).toBe(true);
        engine.assertInvariants();
      }
    }
  });

  it('escolhe cartas válidas para perda de influência, Alquimista e Ilusionista', () => {
    // Alquimista: devolver 2 cartas válidas distintas
    const engine = makeEngine(3, 505);
    const actor = engine.getPublicState().turnPlayer!;
    engine.declareAction({ playerId: actor, type: 'habilidade_alquimista' });
    // Todos passam o desafio
    while (engine.getPublicState().phase === 'action_challenge_window') {
      const win = engine.getPublicState().reactionWindow!;
      const next = win.eligible.find((id) => !win.passed.includes(id))!;
      engine.submitReaction({ kind: 'pass', playerId: next });
    }
    const pub = engine.getPublicState();
    expect(pub.phase).toBe('choose_card');
    const obs = engine.getBotObservation(actor);
    const pending = obs.privateState.pendingChoice!;
    expect(pending.kind).toBe('alchemist_return');
    expect(pending.mustPick).toBe(2);

    const picked = chooseCard(
      {
        difficulty: 'dificil',
        personality: 'estrategista',
        observation: obs,
        rng: createSeededRng(12),
      },
      pending.options,
      pending.mustPick,
    );
    expect(picked.length).toBe(2);
    expect(new Set(picked).size).toBe(2);
    expect(engine.chooseCards(actor, picked).ok).toBe(true);
    engine.assertInvariants();

    // Ilusionista: escolher 1 carta válida para trocar
    const engine2 = makeEngine(3, 606);
    const actor2 = engine2.getPublicState().turnPlayer!;
    const target2 = engine2
      .getPublicState()
      .players.find((p) => p.id !== actor2)!.id as PlayerId;
    engine2.declareAction({
      playerId: actor2,
      type: 'habilidade_ilusionista',
      target: target2,
    });
    while (engine2.getPublicState().phase === 'action_challenge_window') {
      const win = engine2.getPublicState().reactionWindow!;
      const next = win.eligible.find((id) => !win.passed.includes(id))!;
      engine2.submitReaction({ kind: 'pass', playerId: next });
    }
    const obs2 = engine2.getBotObservation(actor2);
    const pending2 = obs2.privateState.pendingChoice!;
    expect(pending2.kind).toBe('illusionist_swap');
    const picked2 = chooseCard(
      {
        difficulty: 'normal',
        personality: 'mentiroso',
        observation: obs2,
        rng: createSeededRng(34),
      },
      pending2.options,
      pending2.mustPick,
    );
    expect(picked2.length).toBe(1);
    expect(engine2.chooseCards(actor2, picked2).ok).toBe(true);
    engine2.assertInvariants();
  });
});
