import { describe, expect, it } from 'vitest';
import { createTestHarness, nextActionId, type TestClient } from '../integration/helpers.js';

/**
 * Conduz um cliente humano via Socket.IO até o encerramento de sua partida,
 * validando isolamento de sala e ausência de erros inesperados.
 */
async function driveClientUntilFinished(
  client: TestClient,
  expectedRoomCode: string,
  timeoutMs = 25_000,
): Promise<{ roomCode: string; winner: string; turnsHandled: number }> {
  let turnsHandled = 0;
  let lastActedVersion = -1;
  const deadline = Date.now() + timeoutMs;

  return new Promise((resolve, reject) => {
    let settled = false;
    let processing = false;
    let recheck = false;

    const finish = (err: Error | null, result?: { roomCode: string; winner: string; turnsHandled: number }) => {
      if (settled) return;
      settled = true;
      clearInterval(watchdog);
      client.socket.off('game:public-state', onState);
      client.socket.off('game:private-state', onState);
      client.socket.off('game:finished', onFinished);
      if (err) reject(err);
      else resolve(result!);
    };

    const watchdog = setInterval(() => {
      if (Date.now() > deadline) {
        const pub = client.lastPublicState;
        const priv = client.lastPrivateState;
        finish(
          new Error(
            `Timeout na sala ${expectedRoomCode} (v=${pub?.stateVersion}, phase=${pub?.phase}, turn=${pub?.turnPlayer}, choice=${priv?.pendingChoice?.kind ?? 'none'})`,
          ),
        );
      } else {
        void actIfNeeded();
      }
    }, 200);

    const onFinished = (payload: { winner: string }) => {
      finish(null, { roomCode: expectedRoomCode, winner: payload.winner, turnsHandled });
    };

    const actIfNeeded = async () => {
      if (settled) return;
      if (processing) {
        recheck = true;
        return;
      }
      const pub = client.lastPublicState;
      const priv = client.lastPrivateState;
      if (!pub || !client.playerId) return;

      if (pub.roomCode !== expectedRoomCode) {
        finish(new Error(`Vazamento de sala: esperado ${expectedRoomCode}, recebido ${pub.roomCode}`));
        return;
      }

      if (pub.phase === 'finished' && pub.winner) {
        finish(null, { roomCode: expectedRoomCode, winner: pub.winner, turnsHandled });
        return;
      }

      if (pub.stateVersion === lastActedVersion) return;

      processing = true;
      try {
        // 1. Escolha pendente obrigatória
        if (priv?.pendingChoice) {
          const picks = priv.pendingChoice.options.slice(0, priv.pendingChoice.mustPick);
          lastActedVersion = pub.stateVersion;
          await client.emitAck('game:choose-card', {
            actionId: nextActionId('load_choice'),
            stateVersion: pub.stateVersion,
            cardIds: picks,
          });
          turnsHandled += 1;
          return;
        }

        // 2. Janela de reação elegível
        if (
          pub.reactionWindow &&
          pub.reactionWindow.eligible.includes(client.playerId) &&
          !pub.reactionWindow.passed.includes(client.playerId)
        ) {
          lastActedVersion = pub.stateVersion;
          await client.emitAck('game:pass', {
            actionId: nextActionId('load_pass'),
            stateVersion: pub.stateVersion,
          });
          turnsHandled += 1;
          return;
        }

        // 3. Turno próprio na fase de declaração
        const self = pub.players.find((p) => p.id === client.playerId);
        if (
          pub.phase === 'action_declaration' &&
          pub.turnPlayer === client.playerId &&
          self &&
          !self.eliminated
        ) {
          const target = pub.players.find((p) => p.id !== client.playerId && !p.eliminated);
          lastActedVersion = pub.stateVersion;
          if (self.coins >= 7 && target) {
            await client.emitAck('game:action', {
              actionId: nextActionId('load_merc'),
              stateVersion: pub.stateVersion,
              type: 'contratar_mercenario',
              target: target.id,
            });
          } else {
            await client.emitAck('game:action', {
              actionId: nextActionId('load_work'),
              stateVersion: pub.stateVersion,
              type: 'trabalhar',
            });
          }
          turnsHandled += 1;
        }
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)));
      } finally {
        processing = false;
        if (recheck && !settled) {
          recheck = false;
          queueMicrotask(() => void actIfNeeded());
        }
      }
    };

    const onState = () => {
      void actIfNeeded();
    };

    client.socket.on('game:public-state', onState);
    client.socket.on('game:private-state', onState);
    client.socket.on('game:finished', onFinished);
    void actIfNeeded();
  });
}

describe('Carga Multiplayer — múltiplas salas simultâneas em paralelo', () => {
  it('executa 8 salas concorrentes completas (8 humanos + 24 bots) com isolamento total e zero falhas', async () => {
    const ROOM_COUNT = 8;
    const harness = await createTestHarness({
      botDelayScale: 0,
      rateLimitPerSecond: 500,
      chatCooldownMs: 0,
      turnTimeoutMsOverride: 15_000,
      reactionTimeoutMsOverride: 5_000,
    });

    try {
      const roomEntries: Array<{ client: TestClient; roomCode: string }> = [];

      // Cria 8 salas simultâneas (cada uma com 1 humano + 3 bots)
      for (let i = 0; i < ROOM_COUNT; i += 1) {
        const client = await harness.connectClient();
        const roomStatePromise = client.waitForEvent('room:state');
        const ack = await client.emitAck('room:create', {
          nickname: `Host${i + 1}`,
          avatar: 'aventureiro',
          settings: {
            maxPlayers: 4,
            botCount: 3,
            botDifficulty: i % 2 === 0 ? 'normal' : 'dificil',
            randomEvents: true,
            isPrivate: false,
          },
        });
        expect(ack.ok).toBe(true);
        const roomState = await roomStatePromise;
        expect(roomState.members).toHaveLength(4);
        roomEntries.push({ client, roomCode: roomState.code });
      }

      // Garante códigos únicos e 8 salas ativas simultâneas
      const uniqueCodes = new Set(roomEntries.map((r) => r.roomCode));
      expect(uniqueCodes.size).toBe(ROOM_COUNT);
      expect(harness.server.getStats().activeRooms).toBe(ROOM_COUNT);

      // Inicia todas as 8 partidas em paralelo e conduz até o fim
      const finishPromises = roomEntries.map(({ client, roomCode }) =>
        driveClientUntilFinished(client, roomCode, 30_000),
      );

      await Promise.all(
        roomEntries.map(async ({ client }) => {
          const ack = await client.emitAck('game:start', {});
          expect(ack.ok).toBe(true);
        }),
      );

      const results = await Promise.all(finishPromises);
      expect(results).toHaveLength(ROOM_COUNT);
      for (const res of results) {
        expect(res.winner).toBeTruthy();
        expect(uniqueCodes.has(res.roomCode)).toBe(true);
      }

      // Verifica que nenhum cliente recebeu eventos de outra sala
      for (const { client, roomCode } of roomEntries) {
        for (const ev of client.events) {
          if (ev.name === 'game:public-state') {
            const state = ev.payload as { roomCode: string };
            expect(state.roomCode).toBe(roomCode);
          }
        }
      }
    } finally {
      await harness.cleanup();
    }
  }, 45_000);
});
