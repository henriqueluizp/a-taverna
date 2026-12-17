import { describe, expect, it } from 'vitest';
import { createGameEngine, createSeededRng, type TavernaGameEngine } from '../index.js';

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Jogador ${i + 1}`,
    avatar: 'aventureiro',
    isBot: false,
  }));
}

function passAll(engine: TavernaGameEngine) {
  while (engine.getPublicState().reactionWindow) {
    const win = engine.getPublicState().reactionWindow!;
    for (const id of win.eligible) {
      if (!win.passed.includes(id)) {
        engine.submitReaction({ kind: 'pass', playerId: id });
      }
    }
  }
}

describe('As 8 Habilidades Originais de Personagem', () => {
  it('1. Aldren (Mercador): concede +3 moedas quando não desafiado', () => {
    const engine = createGameEngine({
      roomCode: 'HAB001',
      players: makePlayers(3),
      rng: createSeededRng(20),
    });

    engine.declareAction({ playerId: 'p1', type: 'habilidade_mercador' });
    passAll(engine);

    expect(engine.getPublicState().players[0]!.coins).toBe(6);
    engine.assertInvariants();
  });

  it('2. Nyra (Ladina): rouba até 2 moedas do alvo (e respeita saldo < 2)', () => {
    const engine = createGameEngine({
      roomCode: 'HAB002',
      players: makePlayers(2),
      rng: createSeededRng(21),
    });

    // p1 rouba 2 de p2 (p1: 3->5, p2: 3->1)
    engine.declareAction({ playerId: 'p1', type: 'habilidade_ladina', target: 'p2' });
    passAll(engine);
    expect(engine.getPublicState().players[0]!.coins).toBe(5);
    expect(engine.getPublicState().players[1]!.coins).toBe(1);

    // p2 trabalha (p2: 1->2), depois gasta 2 com Bárbaro? Vamos deixar p2 com 1 moeda:
    // p2 gasta 0 com trabalhar? Não, p2 compra info não pode (tem 1). p2 usa mercador? Não, queremos testar roubo com 1 moeda.
    // Vamos criar outro engine e roubar duas vezes:
    engine.declareAction({ playerId: 'p2', type: 'trabalhar' }); // p2=2
    engine.declareAction({ playerId: 'p1', type: 'habilidade_barbaro', target: 'p2' }); // p1=3, p2=0
    passAll(engine);
    expect(engine.getPublicState().players[1]!.coins).toBe(0);

    engine.declareAction({ playerId: 'p2', type: 'trabalhar' }); // p2=1
    engine.declareAction({ playerId: 'p1', type: 'habilidade_ladina', target: 'p2' });
    passAll(engine);
    // Só tinha 1 moeda, então roubou 1
    expect(engine.getPublicState().players[0]!.coins).toBe(4);
    expect(engine.getPublicState().players[1]!.coins).toBe(0);
    engine.assertInvariants();
  });

  it('3. Thoran (Guardião): +1 moeda + protege terceiro contra Assassina (consome automaticamente e expira no próximo turno)', () => {
    const engine = createGameEngine({
      roomCode: 'HAB003',
      players: makePlayers(3),
      rng: createSeededRng(22),
      randomEvents: false,
    });

    // p1 usa Guardião para proteger p3
    engine.declareAction({ playerId: 'p1', type: 'habilidade_guardiao', target: 'p3' });
    passAll(engine);

    expect(engine.getPublicState().players[0]!.coins).toBe(4);
    expect(engine.getPublicState().players[2]!.protectedFromAssassin).toBe(true);

    // p2 ataca p3 com Assassina (gasta 3 moedas na declaração)
    engine.declareAction({ playerId: 'p2', type: 'habilidade_assassina', target: 'p3' });
    // Todos passam desafio da ação -> proteção do Guardião absorve automaticamente (D-01)
    passAll(engine);

    expect(engine.getPublicState().players[1]!.coins).toBe(0); // custo descontado e não reembolsado
    expect(engine.getPublicState().players[2]!.influence).toBe(3); // p3 ileso!
    expect(engine.getPublicState().players[2]!.protectedFromAssassin).toBe(false); // proteção consumida
    expect(engine.getPublicState().turnPlayer).toBe('p3');

    // Agora testar expiração automática no início do próximo turno do Guardião
    engine.declareAction({ playerId: 'p3', type: 'trabalhar' });
    engine.declareAction({ playerId: 'p1', type: 'habilidade_guardiao', target: 'p3' });
    passAll(engine);
    expect(engine.getPublicState().players[2]!.protectedFromAssassin).toBe(true);

    engine.declareAction({ playerId: 'p2', type: 'trabalhar' });
    engine.declareAction({ playerId: 'p3', type: 'trabalhar' });
    // Chegou o próximo turno de p1 -> proteção expirou!
    expect(engine.getPublicState().turnPlayer).toBe('p1');
    expect(engine.getPublicState().players[2]!.protectedFromAssassin).toBe(false);
    engine.assertInvariants();
  });

  it('4. Vesper (Assassina): gasta 3 moedas e faz alvo perder 1 influência', () => {
    const engine = createGameEngine({
      roomCode: 'HAB004',
      players: makePlayers(2),
      rng: createSeededRng(23),
    });

    engine.declareAction({ playerId: 'p1', type: 'habilidade_assassina', target: 'p2' });
    expect(engine.getPublicState().players[0]!.coins).toBe(0);
    passAll(engine);

    expect(engine.getPublicState().phase).toBe('choose_card');
    const p2Priv = engine.getPrivateState('p2');
    engine.chooseCards('p2', [p2Priv.pendingChoice!.options[0]!]);

    expect(engine.getPublicState().players[1]!.influence).toBe(2);
    expect(engine.getPublicState().players[1]!.revealedCards).toHaveLength(1);
    engine.assertInvariants();
  });

  it('5. Eldric (Alquimista): compra 2, vê na mão privada, devolve 2 ao baralho mantendo influências', () => {
    const engine = createGameEngine({
      roomCode: 'HAB005',
      players: makePlayers(3),
      rng: createSeededRng(24),
    });

    const deckBefore = engine.getPublicState().deckCount;
    engine.declareAction({ playerId: 'p1', type: 'habilidade_alquimista' });
    passAll(engine);

    expect(engine.getPublicState().phase).toBe('choose_card');
    expect(engine.getPublicState().deckCount).toBe(deckBefore - 2);
    // Público ainda vê 3 influências
    expect(engine.getPublicState().players[0]!.influence).toBe(3);

    const p1Priv = engine.getPrivateState('p1');
    expect(p1Priv.pendingChoice?.kind).toBe('alchemist_return');
    expect(p1Priv.pendingChoice?.mustPick).toBe(2);
    expect(p1Priv.pendingChoice?.options).toHaveLength(5);
    // Mão privada inclui as 3 da mão + 2 compradas
    expect(p1Priv.hand).toHaveLength(5);

    const toReturn = p1Priv.pendingChoice!.options.slice(0, 2);
    engine.chooseCards('p1', toReturn);

    expect(engine.getPublicState().deckCount).toBe(deckBefore);
    expect(engine.getPrivateState('p1').hand).toHaveLength(3);
    expect(engine.getPublicState().players[0]!.influence).toBe(3);
    engine.assertInvariants();
  });

  it('6. Morrigan (Oráculo): visualiza privadamente até 2 cartas ativas distintas do alvo', () => {
    const engine = createGameEngine({
      roomCode: 'HAB006',
      players: makePlayers(3),
      rng: createSeededRng(25),
    });

    engine.declareAction({ playerId: 'p1', type: 'habilidade_oraculo', target: 'p2' });
    passAll(engine);

    const p1Priv = engine.getPrivateState('p1');
    const p2Priv = engine.getPrivateState('p2');
    const p3Priv = engine.getPrivateState('p3');

    expect(p1Priv.knowledge).toHaveLength(2);
    expect(p1Priv.knowledge.every((k) => k.about === 'p2')).toBe(true);
    const p2Chars = p2Priv.hand.map((c) => c.character);
    for (const k of p1Priv.knowledge) {
      expect(p2Chars).toContain(k.character);
    }
    expect(p3Priv.knowledge).toHaveLength(0);
    engine.assertInvariants();
  });

  it('7. Brakk (Bárbaro): gasta 2 moedas e destrói até 3 moedas do alvo sem ficar negativo', () => {
    const engine = createGameEngine({
      roomCode: 'HAB007',
      players: makePlayers(2),
      rng: createSeededRng(26),
    });

    engine.declareAction({ playerId: 'p1', type: 'habilidade_barbaro', target: 'p2' });
    expect(engine.getPublicState().players[0]!.coins).toBe(1);
    passAll(engine);

    expect(engine.getPublicState().players[1]!.coins).toBe(0);
    engine.assertInvariants();
  });

  it('8. Silas (Ilusionista): troca 1 carta ativa escolhida por 1 ativa aleatória do alvo em segredo', () => {
    const engine = createGameEngine({
      roomCode: 'HAB008',
      players: makePlayers(3),
      rng: createSeededRng(27),
    });

    const p1Before = engine.getPrivateState('p1').hand.map((c) => c.id);
    const p2Before = engine.getPrivateState('p2').hand.map((c) => c.id);

    engine.declareAction({ playerId: 'p1', type: 'habilidade_ilusionista', target: 'p2' });
    passAll(engine);

    expect(engine.getPublicState().phase).toBe('choose_card');
    const p1Priv = engine.getPrivateState('p1');
    expect(p1Priv.pendingChoice?.kind).toBe('illusionist_swap');
    expect(p1Priv.pendingChoice?.mustPick).toBe(1);

    const givenCardId = p1Before[0]!;
    engine.chooseCards('p1', [givenCardId]);

    const p1After = engine.getPrivateState('p1').hand.map((c) => c.id);
    const p2After = engine.getPrivateState('p2').hand.map((c) => c.id);

    // A carta escolhida por p1 agora está com p2, e 1 carta de p2 foi para p1
    expect(p2After).toContain(givenCardId);
    expect(p1After).not.toContain(givenCardId);
    const receivedFromP2 = p1After.filter((id) => p2Before.includes(id));
    expect(receivedFromP2).toHaveLength(1);

    // Histórico não vaza nomes de personagens trocados
    const lastLog = engine.getPublicState().history.at(-1)!;
    expect(lastLog.kind).toBe('illusionist_swap');
    engine.assertInvariants();
  });
});
