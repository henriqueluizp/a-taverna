import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS, TavernaError, type CharacterId } from '@taverna/shared';
import { CHARACTERS } from '@taverna/game-content';
import { createGameEngine, createSeededRng, type TavernaGameEngine } from '../index.js';

function makePlayers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Jogador ${i + 1}`,
    avatar: 'aventureiro',
    isBot: false,
  }));
}

function findMissingCharacter(engine: TavernaGameEngine, playerId: string): CharacterId {
  const owned = new Set(
    engine
      .getPrivateState(playerId)
      .hand.filter((c) => !c.revealed)
      .map((c) => c.character!),
  );
  return CHARACTER_IDS.find((c) => !owned.has(c))!;
}

function findOwnedCharacter(engine: TavernaGameEngine, playerId: string): CharacterId {
  return engine.getPrivateState(playerId).hand.find((c) => !c.revealed)!.character!;
}

describe('Blefe, Desafios, Bloqueios, Idempotência e Edge Cases', () => {
  it('desmascara blefe em ação: blefador perde influência, ação cancelada, custo não reembolsado, desafiante +1 moeda', () => {
    // Encontra uma seed onde p1 NÃO tem assassina
    let seed = 1;
    let engine = createGameEngine({
      roomCode: 'BLF001',
      players: makePlayers(3),
      rng: createSeededRng(seed),
    });
    while (engine.getPrivateState('p1').hand.some((c) => c.character === 'assassina')) {
      seed += 1;
      engine = createGameEngine({
        roomCode: 'BLF001',
        players: makePlayers(3),
        rng: createSeededRng(seed),
      });
    }

    engine.declareAction({ playerId: 'p1', type: 'habilidade_assassina', target: 'p2' });
    // Custo já descontado na declaração
    expect(engine.getPublicState().players[0]!.coins).toBe(0);

    // p3 desafia (primeiro desafio válido vence imediatamente)
    const res = engine.submitReaction({ kind: 'challenge', playerId: 'p3' });
    expect(res.events.some((e) => e.kind === 'challenge-result' && !e.truthful)).toBe(true);

    // p1 deve perder 1 influência
    expect(engine.getPublicState().phase).toBe('choose_card');
    const p1Priv = engine.getPrivateState('p1');
    engine.chooseCards('p1', [p1Priv.pendingChoice!.options[0]!]);

    const pub = engine.getPublicState();
    expect(pub.players[0]!.coins).toBe(0); // não reembolsado
    expect(pub.players[0]!.influence).toBe(2);
    expect(pub.players[0]!.suspicion).toBe(25); // +25 blefe descoberto
    expect(pub.players[1]!.influence).toBe(3); // ação cancelada, p2 ileso
    expect(pub.players[2]!.coins).toBe(4); // +1 moeda recompensa

    const stats = engine.getMatchStats();
    expect(stats.p1!.bluffs).toBe(1);
    expect(stats.p1!.bluffsSucceeded).toBe(0);
    expect(stats.p3!.challengesCorrect).toBe(1);
    engine.assertInvariants();
  });

  it('comprova carta quando desafio está errado: carta substituída, desafiante perde influência, ação continua', () => {
    const engine = createGameEngine({
      roomCode: 'BLF002',
      players: makePlayers(3),
      rng: createSeededRng(30),
    });

    const ownedChar = findOwnedCharacter(engine, 'p1');
    const actionType = CHARACTERS[ownedChar].actionType;
    const needsTarget = !['habilidade_mercador', 'habilidade_alquimista'].includes(actionType);
    const p1CardsBefore = engine.getPrivateState('p1').hand.map((c) => c.id);

    engine.declareAction({
      playerId: 'p1',
      type: actionType,
      ...(needsTarget ? { target: 'p2' } : {}),
    });

    const res = engine.submitReaction({ kind: 'challenge', playerId: 'p3' });
    expect(
      res.events.some(
        (e) => e.kind === 'challenge-result' && e.truthful && e.revealedCharacter === ownedChar,
      ),
    ).toBe(true);

    // Carta comprovada foi devolvida ao baralho e substituída
    const p1CardsAfter = engine.getPrivateState('p1').hand.map((c) => c.id);
    expect(p1CardsAfter).toHaveLength(3);
    expect(p1CardsAfter).not.toEqual(p1CardsBefore);

    // p3 perde influência e ganha +10 suspeita
    expect(engine.getPublicState().players[2]!.suspicion).toBe(10);
    expect(engine.getPublicState().phase).toBe('choose_card');
    engine.chooseCards('p3', [engine.getPrivateState('p3').pendingChoice!.options[0]!]);

    expect(engine.getPublicState().players[2]!.influence).toBe(2);
    expect(engine.getMatchStats().p3!.challengesWrong).toBe(1);
    engine.assertInvariants();
  });

  it('bloqueia Explorar com Guardião e resolve desafio do bloqueio (verdadeiro e falso)', () => {
    // Caso 1: bloqueio falso descoberto -> ação original (Explorar) é aplicada!
    let seed = 1;
    let engine = createGameEngine({
      roomCode: 'BLK001',
      players: makePlayers(3),
      rng: createSeededRng(seed),
    });
    while (engine.getPrivateState('p2').hand.some((c) => c.character === 'guardiao')) {
      seed += 1;
      engine = createGameEngine({
        roomCode: 'BLK001',
        players: makePlayers(3),
        rng: createSeededRng(seed),
      });
    }

    engine.declareAction({ playerId: 'p1', type: 'explorar' });
    engine.submitReaction({
      kind: 'block',
      playerId: 'p2',
      blockType: 'bloquear_explorar',
      claimedCharacter: 'guardiao',
    });
    expect(engine.getPublicState().phase).toBe('block_challenge_window');

    // p1 desafia o bloqueio falso de p2
    engine.submitReaction({ kind: 'challenge', playerId: 'p1' });
    expect(engine.getPublicState().phase).toBe('choose_card');
    engine.chooseCards('p2', [engine.getPrivateState('p2').pendingChoice!.options[0]!]);

    // p1 recebeu +1 do desafio + 2 do Explorar = 6 moedas!
    expect(engine.getPublicState().players[0]!.coins).toBe(6);
    expect(engine.getPublicState().players[1]!.influence).toBe(2);
    engine.assertInvariants();

    // Caso 2: bloqueio verdadeiro -> ação cancelada, desafiante perde influência
    seed = 1;
    let engine2 = createGameEngine({
      roomCode: 'BLK002',
      players: makePlayers(3),
      rng: createSeededRng(seed),
    });
    while (!engine2.getPrivateState('p2').hand.some((c) => c.character === 'guardiao')) {
      seed += 1;
      engine2 = createGameEngine({
        roomCode: 'BLK002',
        players: makePlayers(3),
        rng: createSeededRng(seed),
      });
    }

    engine2.declareAction({ playerId: 'p1', type: 'explorar' });
    engine2.submitReaction({
      kind: 'block',
      playerId: 'p2',
      blockType: 'bloquear_explorar',
      claimedCharacter: 'guardiao',
    });
    engine2.submitReaction({ kind: 'challenge', playerId: 'p1' });
    engine2.chooseCards('p1', [engine2.getPrivateState('p1').pendingChoice!.options[0]!]);

    // Explorar foi cancelado (p1 continua com 3 moedas) e p1 perdeu 1 influência
    expect(engine2.getPublicState().players[0]!.coins).toBe(3);
    expect(engine2.getPublicState().players[0]!.influence).toBe(2);
    engine2.assertInvariants();
  });

  it('restringe bloqueio de ações direcionadas apenas ao alvo e valida personagem bloqueador', () => {
    const engine = createGameEngine({
      roomCode: 'BLK003',
      players: makePlayers(3),
      rng: createSeededRng(40),
    });

    engine.declareAction({ playerId: 'p1', type: 'habilidade_ladina', target: 'p2' });
    engine.submitReaction({ kind: 'pass', playerId: 'p2' });
    engine.submitReaction({ kind: 'pass', playerId: 'p3' });

    expect(engine.getPublicState().phase).toBe('block_window');
    expect(engine.getPublicState().reactionWindow?.eligible).toEqual(['p2']);

    // p3 não é alvo, não pode bloquear
    expect(() =>
      engine.submitReaction({
        kind: 'block',
        playerId: 'p3',
        blockType: 'bloquear_roubo',
        claimedCharacter: 'mercador',
      }),
    ).toThrow(TavernaError);

    // Personagem inválido para bloquear roubo (Guardião não bloqueia roubo)
    expect(() =>
      engine.submitReaction({
        kind: 'block',
        playerId: 'p2',
        blockType: 'bloquear_roubo',
        claimedCharacter: 'guardiao',
      }),
    ).toThrow(TavernaError);
  });

  it('edge case D-04: alvo com 1 influência desafia Assassina verdadeira e é eliminado antes da resolução', () => {
    let seed = 1;
    let engine = createGameEngine({
      roomCode: 'EDG001',
      players: makePlayers(3),
      rng: createSeededRng(seed),
      randomEvents: false,
    });
    while (!engine.getPrivateState('p1').hand.some((c) => c.character === 'assassina')) {
      seed += 1;
      engine = createGameEngine({
        roomCode: 'EDG001',
        players: makePlayers(3),
        rng: createSeededRng(seed),
        randomEvents: false,
      });
    }

    // Reduz p2 para 1 influência fazendo p2 perder 2 desafios de blefe contra si
    for (let k = 0; k < 2; k++) {
      engine.declareAction({ playerId: 'p1', type: 'trabalhar' });
      const missingForP2 = findMissingCharacter(engine, 'p2');
      const act = CHARACTERS[missingForP2].actionType;
      const needsT = !['habilidade_mercador', 'habilidade_alquimista'].includes(act);
      engine.declareAction({ playerId: 'p2', type: act, ...(needsT ? { target: 'p3' } : {}) });
      engine.submitReaction({ kind: 'challenge', playerId: 'p3' });
      engine.chooseCards('p2', [engine.getPrivateState('p2').pendingChoice!.options[0]!]);
      engine.declareAction({ playerId: 'p3', type: 'trabalhar' });
    }

    expect(engine.getPublicState().players[1]!.influence).toBe(1);
    expect(engine.getPublicState().turnPlayer).toBe('p1');

    // p1 usa Assassina (que p1 realmente tem!) contra p2
    engine.declareAction({ playerId: 'p1', type: 'habilidade_assassina', target: 'p2' });
    // p2 desafia e perde sua última carta -> eliminado imediatamente!
    const res = engine.submitReaction({ kind: 'challenge', playerId: 'p2' });
    expect(res.events.some((e) => e.kind === 'player-eliminated' && e.playerId === 'p2')).toBe(true);

    // Ação encerra sem erro pois p2 já foi eliminado, turno vai para p3
    expect(engine.getPublicState().players[1]!.eliminated).toBe(true);
    expect(engine.getPublicState().turnPlayer).toBe('p3');
    expect(engine.getPublicState().phase).toBe('action_declaration');
    engine.assertInvariants();
  });

  it('suporta idempotência por actionId, rejeita STALE_STATE e trata timeouts em todas as fases', () => {
    const engine = createGameEngine({
      roomCode: 'IDM001',
      players: makePlayers(2),
      rng: createSeededRng(60),
      randomEvents: false,
    });

    const v1 = engine.stateVersion;
    const first = engine.declareAction(
      { playerId: 'p1', type: 'trabalhar' },
      { actionId: 'act-00000001', expectedStateVersion: v1 },
    );
    expect(first.duplicate).toBe(false);
    expect(engine.getPublicState().players[0]!.coins).toBe(4);

    // Repetição com mesmo actionId é idempotente (não reexecuta nem lança erro)
    const dup = engine.declareAction(
      { playerId: 'p1', type: 'trabalhar' },
      { actionId: 'act-00000001', expectedStateVersion: v1 },
    );
    expect(dup.duplicate).toBe(true);
    expect(engine.getPublicState().players[0]!.coins).toBe(4);

    // expectedStateVersion antigo lança STALE_STATE
    try {
      engine.declareAction(
        { playerId: 'p2', type: 'trabalhar' },
        { actionId: 'act-00000002', expectedStateVersion: v1 },
      );
      expect.unreachable('Deveria lançar STALE_STATE');
    } catch (err) {
      expect((err as TavernaError).code).toBe('STALE_STATE');
    }

    // Timeout na fase de ação executa trabalhar (com < 10 moedas)
    engine.handleTimeout();
    expect(engine.getPublicState().players[1]!.coins).toBe(4);
    expect(engine.getPublicState().turnPlayer).toBe('p1');

    // Timeout na janela de bloqueio faz todos passarem
    engine.declareAction({ playerId: 'p1', type: 'explorar' });
    expect(engine.getPublicState().phase).toBe('block_window');
    engine.handleTimeout();
    expect(engine.getPublicState().players[0]!.coins).toBe(6);
    expect(engine.getPublicState().turnPlayer).toBe('p2');
    engine.assertInvariants();
  });
});
