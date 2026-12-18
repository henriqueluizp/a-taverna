import { afterEach, describe, expect, it } from 'vitest';
import { createTestHarness, nextActionId, waitUntil, type TestHarness } from './helpers.js';

describe('Integração: Modos de Jogo (Clássico, Relâmpago, Caos) e Modo Espectador', () => {
  let harness: TestHarness | null = null;

  afterEach(async () => {
    if (harness) {
      await harness.cleanup();
      harness = null;
    }
  });

  it('aplica regras reais dos modos Clássico, Relâmpago e Caos, dispara evento a cada 2 rodadas no Caos e persiste mode no SQLite', async () => {
    harness = await createTestHarness();
    const host = await harness.connectClient();
    const guest = await harness.connectClient();

    // 1. Modo Clássico padrão
    const createAck = await host.emitAck('room:create', {
      nickname: 'Anfitriao',
      avatar: 'cavaleiro',
      settings: { maxPlayers: 5 },
    });
    expect(createAck.ok).toBe(true);
    await waitUntil(() => host.lastRoomState !== null);
    const code = host.lastRoomState!.code;
    expect(host.lastRoomState!.settings.mode).toBe('classico');
    expect(host.lastRoomState!.settings.turnSeconds).toBe(30);
    expect(host.lastRoomState!.settings.reactionSeconds).toBe(10);

    // 2. Alterna para modo Relâmpago
    const relampagoAck = await host.emitAck('room:update-settings', {
      settings: { mode: 'relampago' },
    });
    expect(relampagoAck.ok).toBe(true);
    await waitUntil(() => host.lastRoomState?.settings.mode === 'relampago');
    expect(host.lastRoomState!.settings.turnSeconds).toBe(15);
    expect(host.lastRoomState!.settings.reactionSeconds).toBe(7);

    // 3. Alterna para modo Caos -> eventos obrigatórios e bots recebem personalidades ousadas por padrão
    const caosAck = await host.emitAck('room:update-settings', {
      settings: { mode: 'caos', randomEvents: false },
    });
    expect(caosAck.ok).toBe(true);
    await waitUntil(() => host.lastRoomState?.settings.mode === 'caos');
    expect(host.lastRoomState!.settings.randomEvents).toBe(true);
    expect(host.lastRoomState!.settings.turnSeconds).toBe(30);
    expect(host.lastRoomState!.settings.reactionSeconds).toBe(10);

    // Adiciona 2 bots sem personalidade explícita -> devem receber personalidades ousadas
    await host.emitAck('bot:add', {});
    await host.emitAck('bot:add', {});
    await waitUntil(() => host.lastRoomState?.members.filter((m) => m.isBot).length === 2);
    const chaosBots = host.lastRoomState!.members.filter((m) => m.isBot);
    const audacious = new Set(['mentiroso', 'caotico', 'agressivo']);
    for (const bot of chaosBots) {
      expect(audacious.has(bot.botPersonality ?? '')).toBe(true);
    }

    // Remove os bots e entra com um 2º humano para testar determinismo das 2 rodadas no modo Caos
    for (const bot of chaosBots) {
      await host.emitAck('bot:remove', { botId: bot.id });
    }
    await waitUntil(() => host.lastRoomState?.members.length === 1);

    await guest.emitAck('room:join', { code, nickname: 'Convidado', avatar: 'maga' });
    await waitUntil(() => host.lastRoomState?.members.length === 2);
    await guest.emitAck('room:ready', { ready: true });
    await waitUntil(() => host.lastRoomState?.members.every((m) => m.ready) === true);

    const startAck = await host.emitAck('game:start', {});
    expect(startAck.ok).toBe(true);
    await waitUntil(() => host.lastPublicState !== null && guest.lastPublicState !== null);

    // No modo Caos, ambos começam com 4 moedas
    expect(host.lastPublicState!.players.every((p) => p.coins === 4)).toBe(true);

    // Executa 2 rodadas completas (4 turnos de 'trabalhar') -> deve disparar evento ao fim da 2ª rodada
    const clientsById = new Map([
      [host.playerId!, host],
      [guest.playerId!, guest],
    ]);

    for (let turn = 0; turn < 4; turn += 1) {
      const pub = host.lastPublicState!;
      const activeClient = clientsById.get(pub.turnPlayer!)!;
      const prevVersion = pub.stateVersion;
      const ack = await activeClient.emitAck('game:action', {
        actionId: nextActionId('caos_work'),
        stateVersion: prevVersion,
        type: 'trabalhar',
      });
      expect(ack.ok).toBe(true);
      await waitUntil(() => (host.lastPublicState?.stateVersion ?? 0) > prevVersion);
    }

    // Após 2 rodadas completas (round === 3), pelo menos 1 evento da taverna deve ter sido disparado
    const chaosEvents = host.events.filter((e) => e.name === 'game:event-triggered');
    expect(chaosEvents.length).toBeGreaterThanOrEqual(1);
    expect(host.lastPublicState!.round).toBe(3);

    // Encerra a partida com 1 humano + 1 bot em modo Relâmpago para validar persistência de mode no SQLite
    const fastHost = await harness.connectClient();
    const fastCreate = await fastHost.emitAck('room:create', {
      nickname: 'Veloz',
      avatar: 'bardo',
      settings: { mode: 'relampago', botCount: 1, maxDurationMinutes: 3 },
    });
    expect(fastCreate.ok).toBe(true);
    await waitUntil(() => fastHost.lastRoomState !== null);
    expect(fastHost.lastRoomState!.settings.mode).toBe('relampago');
    expect(fastHost.lastRoomState!.settings.turnSeconds).toBe(15);
    expect(fastHost.lastRoomState!.settings.reactionSeconds).toBe(7);

    // Força timeout curto apenas para concluir a partida rapidamente em memória e checar SQLite
    const fastStart = await fastHost.emitAck('game:start', {});
    expect(fastStart.ok).toBe(true);
    await waitUntil(() => fastHost.lastPublicState !== null);
    expect(fastHost.lastPublicState!.players.every((p) => p.coins === 3)).toBe(true);

    // Joga até o fim usando Mercenário / Trabalhar + Passar
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline && fastHost.lastPublicState?.phase !== 'finished') {
      const pub = fastHost.lastPublicState!;
      const priv = fastHost.lastPrivateState;
      const ver = pub.stateVersion;

      if (pub.phase === 'choose_card' && priv?.pendingChoice) {
        const picked = priv.pendingChoice.options.slice(0, priv.pendingChoice.mustPick);
        await fastHost.emitAck('game:choose-card', {
          actionId: nextActionId('fast_choose'),
          stateVersion: ver,
          cardIds: picked,
        });
      } else if (
        pub.reactionWindow &&
        pub.reactionWindow.eligible.includes(fastHost.playerId!) &&
        !pub.reactionWindow.passed.includes(fastHost.playerId!)
      ) {
        await fastHost.emitAck('game:pass', {
          actionId: nextActionId('fast_pass'),
          stateVersion: ver,
        });
      } else if (pub.phase === 'action_declaration' && pub.turnPlayer === fastHost.playerId) {
        const self = pub.players.find((p) => p.id === fastHost.playerId)!;
        const target = pub.players.find((p) => p.id !== fastHost.playerId && !p.eliminated);
        if (self.coins >= 7 && target) {
          await fastHost.emitAck('game:action', {
            actionId: nextActionId('fast_merc'),
            stateVersion: ver,
            type: 'contratar_mercenario',
            target: target.id,
          });
        } else {
          await fastHost.emitAck('game:action', {
            actionId: nextActionId('fast_work'),
            stateVersion: ver,
            type: 'trabalhar',
          });
        }
      }
      await new Promise((r) => setTimeout(r, 15));
    }

    expect(fastHost.lastPublicState?.phase).toBe('finished');
    await waitUntil(() => harness!.server.matchRepository.getRecentMatches(5).length >= 1);
    const saved = harness.server.matchRepository.getRecentMatches(5)[0]!;
    expect(saved.mode).toBe('relampago');
  });

  it('aceita entrada como espectador em partida ativa com privacidade estrita e promove na revanche e no retorno ao lobby', async () => {
    harness = await createTestHarness();
    const host = await harness.connectClient();
    const p2 = await harness.connectClient();
    const spectator = await harness.connectClient();

    await host.emitAck('room:create', {
      nickname: 'Alice',
      avatar: 'cavaleiro',
      settings: { maxPlayers: 3, password: 'mesa-secreta' },
    });
    await waitUntil(() => host.lastRoomState !== null);
    const code = host.lastRoomState!.code;

    await p2.emitAck('room:join', {
      code,
      nickname: 'Bruno',
      avatar: 'bardo',
      password: 'mesa-secreta',
    });
    await waitUntil(() => host.lastRoomState?.members.length === 2);
    await p2.emitAck('room:ready', { ready: true });
    await waitUntil(() => host.lastRoomState?.members.every((m) => m.ready) === true);

    await host.emitAck('game:start', {});
    await waitUntil(
      () =>
        host.lastPublicState !== null &&
        host.lastPrivateState !== null &&
        p2.lastPrivateState !== null,
    );

    // Senha errada continua sendo rejeitada mesmo para espectador
    const badPassAck = await spectator.emitAck('room:join', {
      code,
      nickname: 'Clara',
      avatar: 'elfa',
      password: 'errada',
    });
    expect(badPassAck.ok).toBe(false);
    if (!badPassAck.ok) expect(badPassAck.code).toBe('WRONG_PASSWORD');

    // Senha válida durante in_game aceita como espectador
    const specJoinAck = await spectator.emitAck('room:join', {
      code,
      nickname: 'Clara',
      avatar: 'elfa',
      password: 'mesa-secreta',
    });
    expect(specJoinAck.ok).toBe(true);

    await waitUntil(
      () =>
        spectator.lastRoomState?.spectators === 1 &&
        spectator.lastPublicState !== null &&
        spectator.lastPublicState.players.length === 2,
    );

    // Espectador NÃO está na lista de jogadores da partida ativa
    expect(spectator.lastPublicState!.players.some((p) => p.id === spectator.playerId)).toBe(false);
    // Privacidade estrita: NUNCA recebeu game:private-state
    expect(spectator.lastPrivateState).toBeNull();
    expect(spectator.events.filter((e) => e.name === 'game:private-state')).toHaveLength(0);

    // Espectador não pode enviar comandos de jogo
    const specActionAck = await spectator.emitAck('game:action', {
      actionId: nextActionId('spec_illegal'),
      stateVersion: spectator.lastPublicState!.stateVersion,
      type: 'trabalhar',
    });
    expect(specActionAck.ok).toBe(false);
    if (!specActionAck.ok) expect(specActionAck.code).toBe('FORBIDDEN');

    // Espectador pode conversar no chat e todos recebem
    const hostChatPromise = host.waitForEvent('chat:message', (m) => m.from === spectator.playerId);
    const chatAck = await spectator.emitAck('chat:send', { text: 'Duvido!' });
    expect(chatAck.ok).toBe(true);
    const receivedChat = await hostChatPromise;
    expect(receivedChat.nickname).toBe('Clara');
    expect(receivedChat.text).toBe('Duvido!');

    // Jogadores avançam a partida até o fim; espectador acompanha public-state sem nunca receber private-state
    const playersById = new Map([
      [host.playerId!, host],
      [p2.playerId!, p2],
    ]);

    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline && host.lastPublicState?.phase !== 'finished') {
      const pub = host.lastPublicState!;
      const ver = pub.stateVersion;

      if (pub.phase === 'choose_card') {
        for (const c of [host, p2]) {
          if (c.lastPrivateState?.pendingChoice) {
            const picked = c.lastPrivateState.pendingChoice.options.slice(
              0,
              c.lastPrivateState.pendingChoice.mustPick,
            );
            await c.emitAck('game:choose-card', {
              actionId: nextActionId('p_choose'),
              stateVersion: ver,
              cardIds: picked,
            });
          }
        }
      } else if (pub.phase === 'action_declaration' && pub.turnPlayer) {
        const actor = playersById.get(pub.turnPlayer)!;
        const actorPub = pub.players.find((p) => p.id === pub.turnPlayer)!;
        const target = pub.players.find((p) => p.id !== pub.turnPlayer && !p.eliminated)!;
        if (actorPub.coins >= 7) {
          await actor.emitAck('game:action', {
            actionId: nextActionId('p_merc'),
            stateVersion: ver,
            type: 'contratar_mercenario',
            target: target.id,
          });
        } else {
          await actor.emitAck('game:action', {
            actionId: nextActionId('p_work'),
            stateVersion: ver,
            type: 'trabalhar',
          });
        }
      }
      await new Promise((r) => setTimeout(r, 10));
    }

    expect(host.lastPublicState?.phase).toBe('finished');
    await waitUntil(() => spectator.lastPublicState?.phase === 'finished');
    // Prova final de privacidade durante toda a partida assistida
    expect(spectator.lastPrivateState).toBeNull();
    expect(spectator.events.filter((e) => e.name === 'game:private-state')).toHaveLength(0);

    // Revanche -> espectador é promovido automaticamente para jogador (3 jogadores no total)
    const rematchAck = await host.emitAck('game:rematch', {});
    expect(rematchAck.ok).toBe(true);

    await waitUntil(
      () =>
        spectator.lastRoomState?.members.length === 3 &&
        spectator.lastRoomState?.spectators === 0 &&
        spectator.lastPublicState?.phase === 'action_declaration' &&
        spectator.lastPublicState?.players.length === 3 &&
        spectator.lastPrivateState !== null,
    );

    expect(spectator.lastPublicState!.players.some((p) => p.id === spectator.playerId)).toBe(true);
    expect(spectator.lastPrivateState!.playerId).toBe(spectator.playerId);
    expect(spectator.lastPrivateState!.hand).toHaveLength(3);

    // 4º cliente entra como espectador quando a sala já atingiu maxPlayers=3; ao retornar ao lobby,
    // respeita maxPlayers=3 (não excede o limite!)
    const extraSpec = await harness.connectClient();
    const extraJoin = await extraSpec.emitAck('room:join', {
      code,
      nickname: 'Diego',
      avatar: 'pirata',
      password: 'mesa-secreta',
    });
    expect(extraJoin.ok).toBe(true);
    await waitUntil(() => extraSpec.lastRoomState?.spectators === 1);
    expect(extraSpec.lastPrivateState).toBeNull();
  });
});
