import { describe, expect, it } from 'vitest';
import { DIFFICULTY_IDS, PERSONALITY_IDS } from '@taverna/config';
import { createGameEngine, createSeededRng } from '@taverna/game-engine';
import {
  computeReactionDelayMs,
  createBotAgent,
  createInitialChatState,
  decideActionInWorker,
  decideReactionInWorker,
  maybeSpeak,
  runMonteCarloAction,
  TavernaBot,
} from '../index.js';

describe('Monte Carlo (Mestre), orçamento de CPU e Worker wrapper', () => {
  it('respeita cpuBudgetMs e garante fallback válido mesmo com orçamento 0ms ou 1ms', () => {
    const engine = createGameEngine({
      roomCode: 'MC0001',
      players: [
        { id: 'p1', nickname: 'Mestre1', avatar: 'maga', isBot: true },
        { id: 'p2', nickname: 'Bot2', avatar: 'cavaleiro', isBot: true },
        { id: 'p3', nickname: 'Bot3', avatar: 'ladrao', isBot: true },
      ],
      rng: createSeededRng(700),
    });

    const actor = engine.getPublicState().turnPlayer!;
    const obs = engine.getBotObservation(actor);

    // Orçamento 0ms deve retornar fallback imediatamente com 0 amostras
    const resZero = runMonteCarloAction(obs, undefined, 'estrategista', createSeededRng(1), 0, 200);
    expect(resZero.samplesEvaluated).toBe(0);
    expect(resZero.budgetExceeded).toBe(true);
    expect(resZero.choice.playerId).toBe(actor);

    // Orçamento apertado (2ms) com muitas amostras deve encerrar perto do limite e retornar ação válida
    const resTight = runMonteCarloAction(obs, undefined, 'estrategista', createSeededRng(2), 2, 50_000);
    expect(resTight.elapsedMs).toBeLessThan(80);
    expect(resTight.choice.playerId).toBe(actor);
    expect(engine.declareAction(resTight.choice).ok).toBe(true);
  });

  it('decideActionInWorker e decideReactionInWorker retornam decisões válidas', async () => {
    const engine = createGameEngine({
      roomCode: 'WRK001',
      players: [
        { id: 'p1', nickname: 'M1', avatar: 'maga', isBot: true },
        { id: 'p2', nickname: 'M2', avatar: 'cavaleiro', isBot: true },
      ],
      rng: createSeededRng(808),
    });

    const actor = engine.getPublicState().turnPlayer!;
    const action = await decideActionInWorker({
      difficulty: 'mestre',
      personality: 'estrategista',
      observation: engine.getBotObservation(actor),
      cpuBudgetMs: 25,
      monteCarloSamples: 40,
      seed: 123,
    });
    expect(engine.declareAction(action).ok).toBe(true);

    const pub = engine.getPublicState();
    if (pub.reactionWindow && pub.reactionWindow.eligible.length > 0) {
      const responder = pub.reactionWindow.eligible[0]!;
      const reaction = await decideReactionInWorker({
        difficulty: 'mestre',
        personality: 'detetive',
        observation: engine.getBotObservation(responder),
        cpuBudgetMs: 25,
        monteCarloSamples: 40,
        seed: 456,
      });
      expect(engine.submitReaction(reaction).ok).toBe(true);
    }
  });
});

describe('Chat contextual anti-spam/anti-repetição e tempo de reação', () => {
  it('respeita cooldown e evita repetir frases seguidas', () => {
    const engine = createGameEngine({
      roomCode: 'CHT001',
      players: [
        { id: 'p1', nickname: 'Pip', avatar: 'bardo', isBot: true },
        { id: 'p2', nickname: 'Otto', avatar: 'anao', isBot: true },
      ],
      rng: createSeededRng(909),
    });
    const obs = engine.getBotObservation('p1');
    const chatState = createInitialChatState();
    const rng = createSeededRng(42);

    // 1. Primeira fala (greeting sempre fala)
    const msg1 = maybeSpeak({
      observation: obs,
      trigger: 'greeting',
      personality: 'caotico',
      chatState,
      now: 10_000,
      rng,
      minCooldownMs: 8_000,
    });
    expect(msg1).toBeTruthy();

    // 2. Dentro do cooldown (apenas 2s depois) -> bloqueado (anti-spam)
    const msgSpam = maybeSpeak({
      observation: obs,
      trigger: 'greeting',
      personality: 'caotico',
      chatState,
      now: 12_000,
      rng,
      minCooldownMs: 8_000,
    });
    expect(msgSpam).toBeNull();

    // 3. Após o cooldown -> fala outra frase sem repetir msg1
    const msg2 = maybeSpeak({
      observation: obs,
      trigger: 'greeting',
      personality: 'caotico',
      chatState,
      now: 20_000,
      rng,
      minCooldownMs: 8_000,
    });
    expect(msg2).toBeTruthy();
    expect(msg2).not.toBe(msg1);
  });

  it('computeReactionDelayMs respeita os limites de cada dificuldade', () => {
    const rng = createSeededRng(55);
    for (const diff of DIFFICULTY_IDS) {
      for (let i = 0; i < 20; i++) {
        const delay = computeReactionDelayMs(diff, rng);
        expect(delay).toBeGreaterThanOrEqual(500);
        expect(delay).toBeLessThanOrEqual(2200);
      }
    }
  });
});

describe('Partidas completas 100% bots', () => {
  it('executa partidas completas de 2, 4, 6 e 10 bots com invariantes válidas em todo passo', () => {
    for (const playerCount of [2, 4, 6, 10]) {
      const seed = 5000 + playerCount * 17;
      const bots = new Map<string, TavernaBot>();
      const players = Array.from({ length: playerCount }, (_, i) => {
        const id = `bot_${i + 1}`;
        const difficulty = DIFFICULTY_IDS[i % DIFFICULTY_IDS.length]!;
        const personality = PERSONALITY_IDS[i % PERSONALITY_IDS.length]!;
        bots.set(
          id,
          createBotAgent({
            id,
            difficulty,
            personality,
            rng: createSeededRng(seed + i * 31),
            cpuBudgetMs: 10,
            monteCarloSamples: 25,
          }),
        );
        return {
          id,
          nickname: `Bot${i + 1}`,
          avatar: 'aventureiro',
          isBot: true,
          botDifficulty: difficulty,
          botPersonality: personality,
        };
      });

      const engine = createGameEngine({
        roomCode: `FULL${playerCount}`,
        players,
        rng: createSeededRng(seed),
        randomEvents: true,
        maxTurns: 400,
      });

      let steps = 0;
      while (engine.getPublicState().phase !== 'finished' && steps < 4000) {
        steps += 1;
        const pub = engine.getPublicState();

        if (pub.phase === 'action_declaration' && pub.turnPlayer) {
          const bot = bots.get(pub.turnPlayer)!;
          const obs = engine.getBotObservation(pub.turnPlayer);
          const intent = bot.decideAction({
            difficulty: bot.difficulty,
            personality: bot.personality,
            observation: obs,
          });
          engine.declareAction(intent);
        } else if (
          (pub.phase === 'action_challenge_window' ||
            pub.phase === 'block_window' ||
            pub.phase === 'block_challenge_window') &&
          pub.reactionWindow
        ) {
          const nextId = pub.reactionWindow.eligible.find(
            (id) => !pub.reactionWindow!.passed.includes(id),
          );
          if (nextId) {
            const bot = bots.get(nextId)!;
            const obs = engine.getBotObservation(nextId);
            const reaction = bot.decideReaction({
              difficulty: bot.difficulty,
              personality: bot.personality,
              observation: obs,
            });
            engine.submitReaction(reaction);
          }
        } else if (pub.phase === 'choose_card') {
          for (const p of pub.players) {
            const obs = engine.getBotObservation(p.id);
            if (obs.privateState.pendingChoice) {
              const bot = bots.get(p.id)!;
              const picked = bot.decideCards(
                {
                  difficulty: bot.difficulty,
                  personality: bot.personality,
                  observation: obs,
                },
                obs.privateState.pendingChoice.options,
                obs.privateState.pendingChoice.mustPick,
              );
              engine.chooseCards(p.id, picked);
              break;
            }
          }
        }

        engine.assertInvariants();
      }

      const finalState = engine.getPublicState();
      expect(finalState.phase).toBe('finished');
      expect(finalState.winner).toBeTruthy();
    }
  });
});
