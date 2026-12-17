import { afterEach, describe, expect, it } from 'vitest';
import { createSeededRng } from '@taverna/game-engine';
import type { ServerPayload } from '@taverna/protocol';
import {
  createTestHarness,
  nextActionId,
  waitUntil,
  type TestClient,
  type TestHarness,
} from './helpers.js';

/**
 * Controlador automático simples para um cliente humano em testes de integração:
 * joga ações válidas sempre que for sua vez, passa em janelas de reação e escolhe carta quando exigido.
 */
function attachSimpleHumanDriver(client: TestClient): () => void {
  let lastHandledVersion = -1;
  let busy = false;
  let dirty = false;

  const tryAct = async () => {
    if (busy) {
      dirty = true;
      return;
    }

    busy = true;
    try {
      do {
        dirty = false;
        const pub = client.lastPublicState;
        const priv = client.lastPrivateState;
        const meId = client.playerId;
        if (!pub || !priv || !meId || pub.phase === 'finished') continue;
        if (pub.stateVersion === lastHandledVersion) continue;

        const me = pub.players.find((p) => p.id === meId);
        if (!me || me.eliminated) continue;

        const version = pub.stateVersion;

        if (pub.phase === 'action_declaration' && pub.turnPlayer === meId) {
          lastHandledVersion = version;
          const aliveOpponents = pub.players.filter((p) => p.id !== meId && !p.eliminated);
          if (me.coins >= 7 && aliveOpponents.length > 0) {
            await client.emitAck('game:action', {
              actionId: nextActionId('merc'),
              stateVersion: version,
              type: 'contratar_mercenario',
              target: aliveOpponents[0]!.id,
            });
          } else {
            await client.emitAck('game:action', {
              actionId: nextActionId('work'),
              stateVersion: version,
              type: 'trabalhar',
            });
          }
        } else if (
          (pub.phase === 'action_challenge_window' ||
            pub.phase === 'block_window' ||
            pub.phase === 'block_challenge_window') &&
          pub.reactionWindow &&
          pub.reactionWindow.eligible.includes(meId) &&
          !pub.reactionWindow.passed.includes(meId)
        ) {
          lastHandledVersion = version;
          await client.emitAck('game:pass', {
            actionId: nextActionId('pass'),
            stateVersion: version,
          });
        } else if (pub.phase === 'choose_card' && priv.pendingChoice && priv.stateVersion === version) {
          lastHandledVersion = version;
          const picked = priv.pendingChoice.options.slice(0, priv.pendingChoice.mustPick);
          await client.emitAck('game:choose-card', {
            actionId: nextActionId('pick'),
            stateVersion: version,
            cardIds: picked,
          });
        }
      } while (dirty);
    } finally {
      busy = false;
    }
  };

  const handler = () => {
    void tryAct();
  };

  client.socket.on('game:public-state', handler);
  client.socket.on('game:private-state', handler);
  void tryAct();

  return () => {
    client.socket.off('game:public-state', handler);
    client.socket.off('game:private-state', handler);
  };
}

describe('Integração: Partidas Multiplayer, Privacidade, Protocolo, Timers e Reconexão', () => {
  let harness: TestHarness | null = null;

  afterEach(async () => {
    if (harness) {
      await harness.cleanup();
      harness = null;
    }
  });

  it('executa partida completa 1 humano + 2 bots até game:finished e permite revanche', async () => {
    harness = await createTestHarness({
      rng: createSeededRng(101),
      botDelayScale: 0,
    });

    const host = await harness.connectClient();
    await host.emitAck('room:create', {
      nickname: 'Henrique',
      avatar: 'cavaleiro',
      settings: { botCount: 2, randomEvents: true },
    });
    await waitUntil(() => host.lastRoomState?.members.length === 3);

    const finishedPromise = host.waitForEvent('game:finished', undefined, 15000);
    const startAck = await host.emitAck('game:start', {});
    expect(startAck.ok).toBe(true);

    const detach = attachSimpleHumanDriver(host);
    const finished = await finishedPromise;
    detach();

    expect(finished.winner).toBeTruthy();
    expect(Object.keys(finished.stats)).toHaveLength(3);
    await waitUntil(() => host.lastRoomState?.status === 'finished');

    // Revanche na mesma sala
    const rematchAck = await host.emitAck('game:rematch', {});
    expect(rematchAck.ok).toBe(true);
    await waitUntil(
      () => host.lastPublicState?.phase === 'action_declaration' && host.lastRoomState?.status === 'in_game',
    );
  });

  it('executa partida completa 2 humanos + 1 bot e garante privacidade estrita via rede', async () => {
    harness = await createTestHarness({
      rng: createSeededRng(202),
      botDelayScale: 0,
    });

    const p1 = await harness.connectClient();
    const p2 = await harness.connectClient();

    await p1.emitAck('room:create', {
      nickname: 'Alice',
      avatar: 'maga',
      settings: { botCount: 1, randomEvents: false },
    });
    await waitUntil(() => p1.lastRoomState !== null);
    const code = p1.lastRoomState!.code;

    await p2.emitAck('room:join', { code, nickname: 'Bruno', avatar: 'ladrao' });
    await p2.emitAck('room:ready', { ready: true });
    await waitUntil(() => p1.lastRoomState?.members.length === 3);

    const finishedP1 = p1.waitForEvent('game:finished', undefined, 15000);
    const finishedP2 = p2.waitForEvent('game:finished', undefined, 15000);
    const startAck = await p1.emitAck('game:start', {});
    expect(startAck.ok).toBe(true);

    await waitUntil(() => p1.lastPrivateState !== null && p2.lastPrivateState !== null);

    // Verifica privacidade estrita: cada humano recebeu APENAS seu próprio game:private-state
    const p1PrivateEvents = p1.events
      .filter((e) => e.name === 'game:private-state')
      .map((e) => e.payload as ServerPayload<'game:private-state'>);
    const p2PrivateEvents = p2.events
      .filter((e) => e.name === 'game:private-state')
      .map((e) => e.payload as ServerPayload<'game:private-state'>);

    expect(p1PrivateEvents.length).toBeGreaterThan(0);
    expect(p2PrivateEvents.length).toBeGreaterThan(0);
    expect(p1PrivateEvents.every((ev) => ev.playerId === p1.playerId)).toBe(true);
    expect(p2PrivateEvents.every((ev) => ev.playerId === p2.playerId)).toBe(true);

    // Verifica que game:public-state nunca expõe mão ou cartas ocultas
    const pubJson = JSON.stringify(p1.lastPublicState);
    expect(pubJson).not.toContain('"hand"');
    expect(pubJson).not.toContain('"pendingChoice"');

    const d1 = attachSimpleHumanDriver(p1);
    const d2 = attachSimpleHumanDriver(p2);
    const [res1, res2] = await Promise.all([finishedP1, finishedP2]);
    d1();
    d2();

    expect(res1.winner).toBe(res2.winner);

    // Confirma privacidade em todos os eventos recebidos ao longo de toda a partida
    for (const ev of p1.events) {
      if (ev.name === 'game:private-state') {
        expect((ev.payload as ServerPayload<'game:private-state'>).playerId).toBe(p1.playerId);
      }
    }
    for (const ev of p2.events) {
      if (ev.name === 'game:private-state') {
        expect((ev.payload as ServerPayload<'game:private-state'>).playerId).toBe(p2.playerId);
      }
    }
  });

  it('garante isolamento total entre duas salas simultâneas', async () => {
    harness = await createTestHarness({ rng: createSeededRng(303), botDelayScale: 0 });

    const a1 = await harness.connectClient();
    const a2 = await harness.connectClient();
    const b1 = await harness.connectClient();
    const b2 = await harness.connectClient();

    await a1.emitAck('room:create', { nickname: 'SalaA1', avatar: 'cavaleiro' });
    await waitUntil(() => a1.lastRoomState !== null);
    const codeA = a1.lastRoomState!.code;
    await a2.emitAck('room:join', { code: codeA, nickname: 'SalaA2', avatar: 'bardo' });
    await a2.emitAck('room:ready', { ready: true });

    await b1.emitAck('room:create', { nickname: 'SalaB1', avatar: 'maga' });
    await waitUntil(() => b1.lastRoomState !== null);
    const codeB = b1.lastRoomState!.code;
    await b2.emitAck('room:join', { code: codeB, nickname: 'SalaB2', avatar: 'elfa' });
    await b2.emitAck('room:ready', { ready: true });

    expect(codeA).not.toBe(codeB);

    await a1.emitAck('game:start', {});
    await b1.emitAck('game:start', {});
    await waitUntil(() => a1.lastPublicState !== null && b1.lastPublicState !== null);

    // Chat na sala A não vaza para sala B
    const chatA = a2.waitForEvent('chat:message');
    await a1.emitAck('chat:send', { text: 'Segredo da Sala A' });
    const receivedA = await chatA;
    expect(receivedA.text).toBe('Segredo da Sala A');

    // Ação na sala A não vaza para sala B
    const pubA = a1.lastPublicState!;
    const turnClientA = pubA.turnPlayer === a1.playerId ? a1 : a2;
    await turnClientA.emitAck('game:action', {
      actionId: nextActionId('isoA'),
      stateVersion: pubA.stateVersion,
      type: 'trabalhar',
    });

    await waitUntil(() => (a1.lastPublicState?.stateVersion ?? 0) > pubA.stateVersion);

    const bChatEvents = b1.events.filter((e) => e.name === 'chat:message');
    expect(bChatEvents).toHaveLength(0);
    expect(
      b1.events
        .filter((e) => e.name === 'game:public-state')
        .every((e) => (e.payload as ServerPayload<'game:public-state'>).roomCode === codeB),
    ).toBe(true);
  });

  it('garante idempotência (actionId), rejeição de ações inválidas/stale e concorrência de desafios', async () => {
    harness = await createTestHarness({ rng: createSeededRng(404), botDelayScale: 0 });

    const p1 = await harness.connectClient();
    const p2 = await harness.connectClient();
    const p3 = await harness.connectClient();

    await p1.emitAck('room:create', { nickname: 'Um', avatar: 'cavaleiro' });
    await waitUntil(() => p1.lastRoomState !== null);
    const code = p1.lastRoomState!.code;

    await p2.emitAck('room:join', { code, nickname: 'Dois', avatar: 'bardo' });
    await p3.emitAck('room:join', { code, nickname: 'Tres', avatar: 'maga' });
    await p2.emitAck('room:ready', { ready: true });
    await p3.emitAck('room:ready', { ready: true });

    await p1.emitAck('game:start', {});
    await waitUntil(() => p1.lastPublicState !== null && p2.lastPublicState !== null && p3.lastPublicState !== null);

    const clients = [p1, p2, p3];
    const pub1 = p1.lastPublicState!;
    const turnClient = clients.find((c) => c.playerId === pub1.turnPlayer)!;
    const otherClients = clients.filter((c) => c.playerId !== pub1.turnPlayer);
    const offTurnClient = otherClients[0]!;

    // 1. Ação fora de turno rejeitada
    const offTurnAck = await offTurnClient.emitAck('game:action', {
      actionId: nextActionId('offturn'),
      stateVersion: pub1.stateVersion,
      type: 'trabalhar',
    });
    expect(offTurnAck.ok).toBe(false);
    if (!offTurnAck.ok) expect(offTurnAck.code).toBe('NOT_YOUR_TURN');

    // 2. stateVersion obsoleto rejeitado com STALE_STATE
    const staleAck = await turnClient.emitAck('game:action', {
      actionId: nextActionId('stale'),
      stateVersion: 0,
      type: 'trabalhar',
    });
    expect(staleAck.ok).toBe(false);
    if (!staleAck.ok) expect(staleAck.code).toBe('STALE_STATE');

    // 3. Ação válida + duplicada (idempotência por actionId)
    const dupId = nextActionId('idem');
    const firstAck = await turnClient.emitAck('game:action', {
      actionId: dupId,
      stateVersion: pub1.stateVersion,
      type: 'trabalhar',
    });
    expect(firstAck.ok).toBe(true);
    if (firstAck.ok) expect(firstAck.duplicate).toBe(false);

    const secondAck = await turnClient.emitAck('game:action', {
      actionId: dupId,
      stateVersion: pub1.stateVersion,
      type: 'trabalhar',
    });
    expect(secondAck.ok).toBe(true);
    if (secondAck.ok) expect(secondAck.duplicate).toBe(true);

    // 4. Concorrência de desafios: próximo jogador declara habilidade do Mercador
    await waitUntil(() => p1.lastPublicState!.stateVersion > pub1.stateVersion);
    const pub2 = p1.lastPublicState!;
    const actor2 = clients.find((c) => c.playerId === pub2.turnPlayer)!;
    const challengers = clients.filter((c) => c.playerId !== pub2.turnPlayer);

    const declareAck = await actor2.emitAck('game:action', {
      actionId: nextActionId('merc'),
      stateVersion: pub2.stateVersion,
      type: 'habilidade_mercador',
    });
    expect(declareAck.ok).toBe(true);

    await waitUntil(() => p1.lastPublicState?.phase === 'action_challenge_window');
    const windowVersion = p1.lastPublicState!.stateVersion;

    // Ambos os adversários tentam desafiar simultaneamente na mesma stateVersion
    const [ch1, ch2] = await Promise.all([
      challengers[0]!.emitAck('game:challenge', {
        actionId: nextActionId('ch1'),
        stateVersion: windowVersion,
      }),
      challengers[1]!.emitAck('game:challenge', {
        actionId: nextActionId('ch2'),
        stateVersion: windowVersion,
      }),
    ]);

    const okCount = [ch1, ch2].filter((r) => r.ok).length;
    const failCount = [ch1, ch2].filter((r) => !r.ok).length;
    expect(okCount).toBe(1);
    expect(failCount).toBe(1);
  });

  it('executa ação padrão em timeout de turno e passa automaticamente em timeout de reação', async () => {
    harness = await createTestHarness({
      rng: createSeededRng(505),
      turnTimeoutMsOverride: 120,
      reactionTimeoutMsOverride: 120,
    });

    const p1 = await harness.connectClient();
    const p2 = await harness.connectClient();

    await p1.emitAck('room:create', { nickname: 'Tempo1', avatar: 'cavaleiro' });
    await waitUntil(() => p1.lastRoomState !== null);
    const code = p1.lastRoomState!.code;

    await p2.emitAck('room:join', { code, nickname: 'Tempo2', avatar: 'bardo' });
    await p2.emitAck('room:ready', { ready: true });

    await p1.emitAck('game:start', {});
    await waitUntil(() => p1.lastPublicState !== null);
    const initialVersion = p1.lastPublicState!.stateVersion;
    const initialTurnPlayer = p1.lastPublicState!.turnPlayer;

    // Sem ninguém agir, timeout de turno (~120ms) deve executar ação padrão válida (Trabalhar) e avançar o turno
    await waitUntil(
      () =>
        p1.lastPublicState !== null &&
        p1.lastPublicState.stateVersion > initialVersion &&
        p1.lastPublicState.turnPlayer !== initialTurnPlayer,
      3000,
    );

    const afterTurnTimeout = p1.lastPublicState!;
    const prevPlayer = afterTurnTimeout.players.find((p) => p.id === initialTurnPlayer)!;
    expect(prevPlayer.coins).toBe(4); // começou com 3, ganhou +1 ao Trabalhar por timeout

    // Agora o jogador atual declara Explorar -> abre block_window; sem ninguém reagir, timeout de reação (~120ms) resolve
    const currentActor = afterTurnTimeout.turnPlayer === p1.playerId ? p1 : p2;
    const exploreAck = await currentActor.emitAck('game:action', {
      actionId: nextActionId('exp'),
      stateVersion: afterTurnTimeout.stateVersion,
      type: 'explorar',
    });
    expect(exploreAck.ok).toBe(true);

    await waitUntil(
      () =>
        p1.lastPublicState !== null &&
        p1.lastPublicState.phase === 'action_declaration' &&
        p1.lastPublicState.turnPlayer === initialTurnPlayer,
      3000,
    );

    const explorerAfter = p1.lastPublicState!.players.find((p) => p.id === currentActor.playerId)!;
    expect(explorerAfter.coins).toBe(5); // começou com 3, ganhou +2 do Explorar após timeout da janela de bloqueio
  });

  it('preserva sessão, ativa bot takeover após desconexão, devolve controle ao reconectar e bloqueia dupla conexão', async () => {
    harness = await createTestHarness({
      rng: createSeededRng(606),
      disconnectBotTakeoverMs: 150,
      botDelayScale: 0,
      turnTimeoutMsOverride: 30_000,
      reactionTimeoutMsOverride: 30_000,
    });

    const p1 = await harness.connectClient();
    const p2 = await harness.connectClient();

    await p1.emitAck('room:create', { nickname: 'Reconn1', avatar: 'cavaleiro' });
    await waitUntil(() => p1.lastRoomState !== null && p1.sessionToken !== null);
    const code = p1.lastRoomState!.code;

    await p2.emitAck('room:join', { code, nickname: 'Reconn2', avatar: 'maga' });
    await p2.emitAck('room:ready', { ready: true });
    await waitUntil(() => p2.sessionToken !== null);

    await p1.emitAck('game:start', {});
    await waitUntil(() => p1.lastPublicState !== null && p2.lastPublicState !== null);

    // Impede duas conexões simultâneas controlando o mesmo jogador
    const intruder = await harness.connectClient();
    const hijackAck = await intruder.emitAck('session:resume', { token: p1.sessionToken! });
    expect(hijackAck.ok).toBe(false);
    if (!hijackAck.ok) expect(hijackAck.code).toBe('FORBIDDEN');

    // Descobre quem está no turno atual e desconecta esse jogador
    const initialState = p1.lastPublicState!;
    const turnClient = initialState.turnPlayer === p1.playerId ? p1 : p2;
    const stayingClient = turnClient === p1 ? p2 : p1;
    const savedToken = turnClient.sessionToken!;
    const savedPlayerId = turnClient.playerId!;

    await turnClient.disconnect();

    // Indicador de desconexão aparece no estado público
    await waitUntil(
      () =>
        stayingClient.lastPublicState?.players.find((p) => p.id === savedPlayerId)?.connected ===
        false,
    );

    // Após disconnectBotTakeoverMs (150ms), bot assume e joga o turno do desconectado!
    await waitUntil(
      () =>
        stayingClient.lastPublicState !== null &&
        stayingClient.lastPublicState.stateVersion > initialState.stateVersion,
      3000,
    );

    const match = harness.server.gateway.matches.get(code)!;
    expect(match.isBotTakeoverActive(savedPlayerId)).toBe(true);

    // Reconecta com um novo socket usando session:resume
    const resumed = await harness.connectClient();
    const restoredPromise = resumed.waitForEvent('session:restored');
    const resumeAck = await resumed.emitAck('session:resume', { token: savedToken });
    expect(resumeAck.ok).toBe(true);

    const restored = await restoredPromise;
    expect(restored.playerId).toBe(savedPlayerId);
    expect(restored.roomCode).toBe(code);

    // Controle devolvido ao humano e estado ressincronizado (público + privado)
    await waitUntil(
      () =>
        resumed.lastPublicState !== null &&
        resumed.lastPrivateState !== null &&
        resumed.lastPrivateState.playerId === savedPlayerId &&
        resumed.lastPublicState.players.find((p) => p.id === savedPlayerId)?.connected === true,
    );
    expect(match.isBotTakeoverActive(savedPlayerId)).toBe(false);
  });
});
