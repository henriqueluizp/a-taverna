import { describe, expect, it } from 'vitest';
import { createGameEngine, createSeededRng } from '@taverna/game-engine';
import type { BotObservation } from '@taverna/shared';
import {
  BotMemory,
  chooseReaction,
  computeCardCounts,
  estimateCharacterProbability,
} from '../index.js';

describe('BotMemory e decaimento/invalidação de confiança', () => {
  it('memoriza declarações, conhecimento privado e reduz confiança quando ocorre troca do Alquimista/Ilusionista', () => {
    const engine = createGameEngine({
      roomCode: 'MEM001',
      players: [
        { id: 'p1', nickname: 'Aldo', avatar: 'aventureiro', isBot: true },
        { id: 'p2', nickname: 'Bela', avatar: 'maga', isBot: true },
        { id: 'p3', nickname: 'Caio', avatar: 'ladrao', isBot: true },
      ],
      rng: createSeededRng(42),
    });

    const mem = new BotMemory('p1', 'dificil');
    mem.update(engine.getBotObservation('p1'));

    // p1 compra informação sobre p2 (se for turno de p1) ou simulamos observação com conhecimento
    const baseObs = engine.getBotObservation('p1');
    const obsWithKnowledge: BotObservation = {
      ...baseObs,
      privateState: {
        ...baseObs.privateState,
        knowledge: [{ about: 'p2', character: 'mercador', at: 1000 }],
      },
    };
    mem.update(obsWithKnowledge);

    const recBefore = mem.getOpponent('p2')!;
    expect(recBefore.observedCards.length).toBe(1);
    expect(recBefore.observedCards[0]!.character).toBe('mercador');
    const confBefore = recBefore.observedCards[0]!.confidence;
    expect(confBefore).toBeGreaterThan(0.9);

    // Probabilidade de p2 possuir Mercador deve ser alta
    const pBefore = estimateCharacterProbability(obsWithKnowledge, mem, 'p2', 'mercador', 'dificil');
    expect(pBefore).toBeGreaterThan(0.9);

    // Simular entrada no histórico indicando que Bela usou o Alquimista e trocou cartas
    const obsAfterAlchemist: BotObservation = {
      ...obsWithKnowledge,
      publicState: {
        ...obsWithKnowledge.publicState,
        history: [
          ...obsWithKnowledge.publicState.history,
          {
            seq: 99,
            at: 2000,
            kind: 'alchemist_resolved',
            text: 'Bela reorganizou sua mão com o Alquimista e devolveu 2 carta(s) ao baralho.',
          },
        ],
      },
    };
    mem.update(obsAfterAlchemist);

    const recAfter = mem.getOpponent('p2')!;
    expect(recAfter.knownSwaps).toBe(1);
    const confAfter = recAfter.observedCards[0]?.confidence ?? 0;
    expect(confAfter).toBeLessThan(confBefore * 0.5);

    // Uma segunda troca invalida completamente a observação antiga (cai abaixo de MIN_CONFIDENCE)
    mem.recordCardSwap('p2');
    expect(mem.getOpponent('p2')!.observedCards.length).toBe(0);
  });

  it('respeita o limite de memória da dificuldade Fácil (8 eventos)', () => {
    const engine = createGameEngine({
      roomCode: 'MEM002',
      players: [
        { id: 'p1', nickname: 'Aldo', avatar: 'aventureiro', isBot: true },
        { id: 'p2', nickname: 'Bela', avatar: 'maga', isBot: true },
      ],
      rng: createSeededRng(77),
    });

    const memEasy = new BotMemory('p1', 'facil');
    const obs = engine.getBotObservation('p1');
    const manyEntries = Array.from({ length: 20 }, (_, i) => ({
      seq: i + 10,
      at: 1000 + i * 100,
      kind: 'action_declared',
      text: `Bela declarou Mercador: coletar tesouro.`,
    }));

    memEasy.update({
      ...obs,
      publicState: {
        ...obs.publicState,
        history: [...obs.publicState.history, ...manyEntries],
      },
    });

    const snap = memEasy.toSnapshot();
    expect(snap.rememberedEventCount).toBeLessThanOrEqual(8);
  });

  it('detecta blefe impossível por contagem de cartas e desafia imediatamente nos níveis Difícil e Mestre', () => {
    // Em 2 jogadores, copiesPerCharacter(2) = max(2, ceil(14/8)) = 2 cópias de cada personagem.
    const engine = createGameEngine({
      roomCode: 'CNT001',
      players: [
        { id: 'p1', nickname: 'Aldo', avatar: 'aventureiro', isBot: true },
        { id: 'p2', nickname: 'Bela', avatar: 'maga', isBot: true },
      ],
      rng: createSeededRng(123),
    });

    const baseObs = engine.getBotObservation('p1');
    // Montar observação onde p1 segura as 2 cópias de Mercador (0 restantes no baralho/adversário!)
    // e p2 declarou habilidade_mercador na janela de desafio
    const impossibleObs: BotObservation = {
      selfId: 'p1',
      publicState: {
        ...baseObs.publicState,
        phase: 'action_challenge_window',
        pendingAction: {
          actor: 'p2',
          type: 'habilidade_mercador',
          claimedCharacter: 'mercador',
        },
        reactionWindow: {
          kind: 'challenge_action',
          eligible: ['p1'],
          passed: [],
          deadline: Date.now() + 10_000,
        },
      },
      privateState: {
        ...baseObs.privateState,
        hand: [
          { id: 'c1', character: 'mercador', revealed: false },
          { id: 'c2', character: 'mercador', revealed: false },
          { id: 'c3', character: 'guardiao', revealed: false },
        ],
      },
    };

    const counts = computeCardCounts(impossibleObs);
    expect(counts.copiesPerChar).toBe(2);
    expect(counts.remainingCounts.mercador).toBe(0);

    const prob = estimateCharacterProbability(impossibleObs, undefined, 'p2', 'mercador', 'dificil', counts);
    expect(prob).toBe(0);

    const reactHard = chooseReaction({
      difficulty: 'dificil',
      personality: 'medroso', // Mesmo medroso deve desafiar quando há prova 100% determinística!
      observation: impossibleObs,
      rng: createSeededRng(1),
    });
    expect(reactHard.kind).toBe('challenge');

    const reactMaster = chooseReaction({
      difficulty: 'mestre',
      personality: 'estrategista',
      observation: impossibleObs,
      rng: createSeededRng(2),
      monteCarloSamples: 40,
    });
    expect(reactMaster.kind).toBe('challenge');
  });
});
