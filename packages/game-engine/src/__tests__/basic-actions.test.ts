import { describe, expect, it } from 'vitest';
import { TavernaError } from '@taverna/shared';
import { createGameEngine, createSeededRng, type TavernaGameEngine } from '../index.js';

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Jogador ${i + 1}`,
    avatar: 'aventureiro',
    isBot: false,
  }));
}

function passAllEligible(engine: TavernaGameEngine) {
  const pub = engine.getPublicState();
  if (!pub.reactionWindow) return;
  for (const id of pub.reactionWindow.eligible) {
    if (!pub.reactionWindow.passed.includes(id)) {
      engine.submitReaction({ kind: 'pass', playerId: id });
    }
  }
}

describe('Ações Básicas e Validações', () => {
  it('executa Trabalhar (+1 moeda) em ordem circular de turnos', () => {
    const engine = createGameEngine({
      roomCode: 'BAS001',
      players: makePlayers(3),
      rng: createSeededRng(10),
      randomEvents: false,
    });

    engine.declareAction({ playerId: 'p1', type: 'trabalhar' });
    expect(engine.getPublicState().players[0]!.coins).toBe(4);
    expect(engine.getPublicState().turnPlayer).toBe('p2');

    engine.declareAction({ playerId: 'p2', type: 'trabalhar' });
    expect(engine.getPublicState().players[1]!.coins).toBe(4);
    expect(engine.getPublicState().turnPlayer).toBe('p3');

    engine.declareAction({ playerId: 'p3', type: 'trabalhar' });
    expect(engine.getPublicState().players[2]!.coins).toBe(4);
    expect(engine.getPublicState().turnPlayer).toBe('p1');
    expect(engine.getPublicState().round).toBe(2);

    engine.assertInvariants();
  });

  it('executa Explorar (+2 moedas) após todos os adversários passarem na janela de bloqueio', () => {
    const engine = createGameEngine({
      roomCode: 'BAS002',
      players: makePlayers(3),
      rng: createSeededRng(11),
    });

    engine.declareAction({ playerId: 'p1', type: 'explorar' });
    const pub = engine.getPublicState();
    expect(pub.phase).toBe('block_window');
    expect(pub.reactionWindow?.eligible).toEqual(['p2', 'p3']);

    passAllEligible(engine);
    expect(engine.getPublicState().players[0]!.coins).toBe(5);
    expect(engine.getPublicState().turnPlayer).toBe('p2');
    engine.assertInvariants();
  });

  it('exige Contratar mercenário com 10+ moedas e obriga alvo a perder influência', () => {
    const engine = createGameEngine({
      roomCode: 'BAS003',
      players: makePlayers(2),
      rng: createSeededRng(12),
      randomEvents: false,
    });

    // Acumula moedas para p1 chegar a 10 (começa com 3; 7 turnos de trabalhar -> 10)
    for (let i = 0; i < 7; i++) {
      engine.declareAction({ playerId: 'p1', type: 'trabalhar' });
      engine.declareAction({ playerId: 'p2', type: 'trabalhar' });
    }
    expect(engine.getPublicState().players[0]!.coins).toBe(10);

    // Qualquer ação diferente de contratar_mercenario deve falhar com MUST_HIRE_MERCENARY
    try {
      engine.declareAction({ playerId: 'p1', type: 'trabalhar' });
      expect.unreachable('Deveria exigir contratar_mercenario');
    } catch (err) {
      expect(err).toBeInstanceOf(TavernaError);
      expect((err as TavernaError).code).toBe('MUST_HIRE_MERCENARY');
    }

    // Contrata mercenário contra p2 (-7 moedas)
    engine.declareAction({ playerId: 'p1', type: 'contratar_mercenario', target: 'p2' });
    expect(engine.getPublicState().players[0]!.coins).toBe(3);
    expect(engine.getPublicState().phase).toBe('choose_card');

    const p2Priv = engine.getPrivateState('p2');
    expect(p2Priv.pendingChoice?.kind).toBe('lose_influence');
    const cardToReveal = p2Priv.pendingChoice!.options[0]!;
    engine.chooseCards('p2', [cardToReveal]);

    expect(engine.getPublicState().players[1]!.influence).toBe(2);
    expect(engine.getPublicState().players[1]!.revealedCards).toHaveLength(1);
    expect(engine.getPublicState().turnPlayer).toBe('p2');
    engine.assertInvariants();
  });

  it('executa Comprar informação (-3 moedas) revelando 1 carta ativa privadamente apenas ao ator', () => {
    const engine = createGameEngine({
      roomCode: 'BAS004',
      players: makePlayers(3),
      rng: createSeededRng(13),
    });

    engine.declareAction({ playerId: 'p1', type: 'comprar_informacao', target: 'p2' });
    expect(engine.getPublicState().players[0]!.coins).toBe(0);

    const p1Priv = engine.getPrivateState('p1');
    const p2Priv = engine.getPrivateState('p2');
    const p3Priv = engine.getPrivateState('p3');

    expect(p1Priv.knowledge).toHaveLength(1);
    expect(p1Priv.knowledge[0]!.about).toBe('p2');
    const p2Chars = p2Priv.hand.map((c) => c.character);
    expect(p2Chars).toContain(p1Priv.knowledge[0]!.character);

    // Nenhum outro jogador recebe essa informação
    expect(p3Priv.knowledge).toHaveLength(0);
    engine.assertInvariants();
  });

  it('executa Apostar a sorte respeitando probabilidades (40%/30%/20%/10%) e saldo nunca negativo', () => {
    const rolls = [
      { roll: 0.1, expectedCoins: 6 }, // 40% -> +3 (3 + 3 = 6)
      { roll: 0.5, expectedCoins: 5 }, // 30% -> +2 (3 + 2 = 5)
      { roll: 0.8, expectedCoins: 2 }, // 20% -> -1 (3 - 1 = 2)
      { roll: 0.95, expectedCoins: 1 }, // 10% -> -2 (3 - 2 = 1)
    ];

    for (const { roll, expectedCoins } of rolls) {
      let useFixedRoll = false;
      const seeded = createSeededRng(50);
      const customRng = () => (useFixedRoll ? roll : seeded());

      const engine = createGameEngine({
        roomCode: 'LCK001',
        players: makePlayers(2),
        rng: customRng,
      });

      useFixedRoll = true;
      engine.declareAction({ playerId: 'p1', type: 'apostar_sorte' });
      expect(engine.getPublicState().players[0]!.coins).toBe(expectedCoins);
      expect(engine.getPublicState().players[0]!.luckToken).toBe(false);
      engine.assertInvariants();
    }

    // Saldo nunca fica negativo mesmo com 0 moedas e resultado -2
    let setupDone = false;
    const seeded = createSeededRng(77);
    const engine = createGameEngine({
      roomCode: 'LCK002',
      players: makePlayers(2),
      rng: () => (setupDone ? 0.99 : seeded()),
    });
    // Zera moedas de p1 comprando informação (-3)
    engine.declareAction({ playerId: 'p1', type: 'comprar_informacao', target: 'p2' });
    expect(engine.getPublicState().players[0]!.coins).toBe(0);
    engine.declareAction({ playerId: 'p2', type: 'trabalhar' });

    setupDone = true;
    engine.declareAction({ playerId: 'p1', type: 'apostar_sorte' });
    expect(engine.getPublicState().players[0]!.coins).toBe(0);

    // Segunda tentativa sem ficha deve falhar
    engine.declareAction({ playerId: 'p2', type: 'trabalhar' });
    expect(() => engine.declareAction({ playerId: 'p1', type: 'apostar_sorte' })).toThrow(
      TavernaError,
    );
    engine.assertInvariants();
  });

  it('rejeita alvos inválidos e moedas insuficientes', () => {
    const engine = createGameEngine({
      roomCode: 'VAL001',
      players: makePlayers(2),
      rng: createSeededRng(15),
    });

    // Alvo próprio
    expect(() =>
      engine.declareAction({ playerId: 'p1', type: 'comprar_informacao', target: 'p1' }),
    ).toThrow(TavernaError);

    // Alvo inexistente
    expect(() =>
      engine.declareAction({ playerId: 'p1', type: 'comprar_informacao', target: 'p99' }),
    ).toThrow(TavernaError);

    // Alvo em ação sem alvo
    expect(() =>
      engine.declareAction({ playerId: 'p1', type: 'trabalhar', target: 'p2' }),
    ).toThrow(TavernaError);

    // Moedas insuficientes para mercenário (tem 3, precisa 7)
    try {
      engine.declareAction({ playerId: 'p1', type: 'contratar_mercenario', target: 'p2' });
      expect.unreachable('Deveria falhar por moedas insuficientes');
    } catch (err) {
      expect((err as TavernaError).code).toBe('INSUFFICIENT_COINS');
    }
  });
});
