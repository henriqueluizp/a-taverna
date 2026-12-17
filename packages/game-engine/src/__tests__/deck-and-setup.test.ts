import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS, TavernaError } from '@taverna/shared';
import { copiesPerCharacter, GAME_CONFIG } from '@taverna/config';
import { createCryptoRng, createGameEngine, createSeededRng, Deck } from '../index.js';

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Jogador ${i + 1}`,
    avatar: 'aventureiro',
    isBot: false,
  }));
}

describe('Baralho, RNG e Setup Inicial', () => {
  it('calcula cópias por personagem pela fórmula max(2, ceil((3 * n + 8) / 8)) para 2 a 10 jogadores', () => {
    for (let n = 2; n <= 10; n++) {
      const expectedCopies = Math.max(2, Math.ceil((3 * n + 8) / 8));
      expect(copiesPerCharacter(n)).toBe(expectedCopies);

      const deck = new Deck(n, createSeededRng(42 + n));
      expect(deck.copiesEach).toBe(expectedCopies);
      expect(deck.totalCreated).toBe(expectedCopies * CHARACTER_IDS.length);
      expect(deck.size).toBe(expectedCopies * CHARACTER_IDS.length);
    }
  });

  it('distribui 3 cartas, 3 moedas, 1 ficha de sorte e 0 suspeita conservando o baralho', () => {
    for (let n = 2; n <= 10; n++) {
      const engine = createGameEngine({
        roomCode: 'TAV001',
        players: makePlayers(n),
        rng: createSeededRng(100 + n),
      });

      engine.assertInvariants();

      const pub = engine.getPublicState();
      expect(pub.phase).toBe('action_declaration');
      expect(pub.round).toBe(1);
      expect(pub.turnPlayer).toBe('p1');
      expect(pub.players).toHaveLength(n);
      expect(pub.deckCount).toBe(copiesPerCharacter(n) * 8 - n * GAME_CONFIG.start.cards);

      for (const p of pub.players) {
        expect(p.coins).toBe(GAME_CONFIG.start.coins);
        expect(p.luckToken).toBe(true);
        expect(p.suspicion).toBe(0);
        expect(p.influence).toBe(GAME_CONFIG.start.cards);
        expect(p.revealedCards).toEqual([]);
        expect(p.eliminated).toBe(false);
        expect(p.protectedFromAssassin).toBe(false);

        const priv = engine.getPrivateState(p.id);
        expect(priv.hand).toHaveLength(GAME_CONFIG.start.cards);
        expect(priv.hand.every((c) => !c.revealed && c.character !== undefined)).toBe(true);
      }
    }
  });

  it('produz distribuição determinística idêntica com a mesma semente', () => {
    const e1 = createGameEngine({
      roomCode: 'DET001',
      players: makePlayers(4),
      rng: createSeededRng(999),
      now: () => 1000,
    });
    const e2 = createGameEngine({
      roomCode: 'DET001',
      players: makePlayers(4),
      rng: createSeededRng(999),
      now: () => 1000,
    });

    for (let i = 1; i <= 4; i++) {
      expect(e1.getPrivateState(`p${i}`).hand).toEqual(e2.getPrivateState(`p${i}`).hand);
    }
  });

  it('suporta RNG criptográfico seguro por padrão', () => {
    const rng = createCryptoRng();
    for (let i = 0; i < 50; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }

    const engine = createGameEngine({
      roomCode: 'CRY001',
      players: makePlayers(3),
    });
    engine.assertInvariants();
  });

  it('rejeita quantidade inválida de jogadores ou IDs duplicados', () => {
    expect(() =>
      createGameEngine({ roomCode: 'ERR001', players: makePlayers(1) }),
    ).toThrow(TavernaError);
    expect(() =>
      createGameEngine({ roomCode: 'ERR002', players: makePlayers(11) }),
    ).toThrow(TavernaError);
    expect(() =>
      createGameEngine({
        roomCode: 'ERR003',
        players: [
          { id: 'dup', nickname: 'A', avatar: 'a', isBot: false },
          { id: 'dup', nickname: 'B', avatar: 'b', isBot: false },
        ],
      }),
    ).toThrow(TavernaError);
  });
});
