import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createSeededRng } from '@taverna/game-engine';
import {
  createTavernaServer,
  openDatabase,
  runMigrations,
  type MatchHistorySummary,
  type PlayerProfileResponse,
  type RankingEntryDetail,
} from '../../apps/server/src/index.js';
import { createTestHarness, nextActionId, waitUntil, type TestClient } from './helpers.js';

function attachHumanDriver(client: TestClient): () => void {
  let lastVersion = -1;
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
        if (pub.stateVersion === lastVersion) continue;

        const me = pub.players.find((p) => p.id === meId);
        if (!me || me.eliminated) continue;
        const version = pub.stateVersion;

        if (pub.phase === 'action_declaration' && pub.turnPlayer === meId) {
          lastVersion = version;
          const opponent = pub.players.find((p) => p.id !== meId && !p.eliminated);
          if (me.coins >= 7 && opponent) {
            await client.emitAck('game:action', {
              actionId: nextActionId('merc'),
              stateVersion: version,
              type: 'contratar_mercenario',
              target: opponent.id,
            });
          } else {
            await client.emitAck('game:action', {
              actionId: nextActionId('work'),
              stateVersion: version,
              type: 'trabalhar',
            });
          }
        } else if (pub.phase === 'choose_card' && priv.pendingChoice && priv.stateVersion === version) {
          lastVersion = version;
          await client.emitAck('game:choose-card', {
            actionId: nextActionId('pick'),
            stateVersion: version,
            cardIds: priv.pendingChoice.options.slice(0, priv.pendingChoice.mustPick),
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
  return () => {
    client.socket.off('game:public-state', handler);
    client.socket.off('game:private-state', handler);
  };
}

const tempDirs: string[] = [];

function createTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taverna-phase7-'));
  tempDirs.push(dir);
  return path.join(dir, 'taverna.db');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Fase 7 — Persistência SQLite, migrações, ranking, conquistas e API REST', () => {
  it('aplica migrações versionadas idempotentemente e cria as 7 tabelas da seção 18', () => {
    const dbPath = createTempDbPath();
    const handle = openDatabase(dbPath);
    try {
      expect(handle.appliedMigrations.map((m) => m.version)).toContain('0001');

      const tables = handle.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .all() as Array<{ name: string }>;
      const names = tables.map((t) => t.name);

      expect(names).toEqual(
        expect.arrayContaining([
          'schema_migrations',
          'players',
          'sessions',
          'matches',
          'match_players',
          'match_events',
          'player_statistics',
          'achievements',
        ]),
      );

      // Reexecutar migrações deve ser idempotente (nenhuma nova aplicada)
      const secondRun = runMigrations(handle.sqlite);
      expect(secondRun).toHaveLength(0);
    } finally {
      handle.close();
    }
  });

  it('persiste partida multiplayer real entre reinicializações sem salvar tokens em texto puro nem cartas ocultas', async () => {
    const dbPath = createTempDbPath();
    const sharedSecret = 'segredo-teste-persistencia-fase7-1234567890';
    const tokenAlice = 'device-token-secreto-alice-999999';
    const tokenBruno = 'device-token-secreto-bruno-888888';

    // 1. Primeira instância do servidor: jogar uma partida completa entre 2 humanos
    const harness1 = await createTestHarness({
      databasePath: dbPath,
      sessionSecret: sharedSecret,
      rng: createSeededRng(77),
      turnTimeoutMsOverride: 5,
      reactionTimeoutMsOverride: 5,
    });

    let aliceId = '';
    let brunoId = '';
    try {
      const alice = await harness1.connectClient();
      const bruno = await harness1.connectClient();

      const createAck = await alice.emitAck('room:create', {
        nickname: 'Alice',
        avatar: 'maga',
        deviceToken: tokenAlice,
        settings: {
          maxPlayers: 2,
          botCount: 0,
          turnSeconds: 10,
          reactionSeconds: 5,
          randomEvents: false,
        },
      });
      expect(createAck.ok).toBe(true);
      await waitUntil(() => alice.playerId !== null && alice.lastRoomState !== null);
      const roomCode = alice.lastRoomState!.code;
      aliceId = alice.playerId!;

      const joinAck = await bruno.emitAck('room:join', {
        code: roomCode,
        nickname: 'Bruno',
        avatar: 'cavaleiro',
        deviceToken: tokenBruno,
      });
      expect(joinAck.ok).toBe(true);
      await waitUntil(() => bruno.playerId !== null);
      brunoId = bruno.playerId!;

      const readyAck = await bruno.emitAck('room:ready', { ready: true });
      expect(readyAck.ok).toBe(true);

      const detachAlice = attachHumanDriver(alice);
      const detachBruno = attachHumanDriver(bruno);
      try {
        const startAck = await alice.emitAck('game:start', {});
        expect(startAck.ok).toBe(true);

        await waitUntil(() => alice.lastPublicState?.phase === 'finished', 10_000);
      } finally {
        detachAlice();
        detachBruno();
      }

      // Verifica segurança direto no SQLite: tokens nunca em texto puro e sem cartas ocultas em match_events
      const playerRows = harness1.server.dbHandle.sqlite
        .prepare('SELECT id, device_token_hash FROM players')
        .all() as Array<{ id: string; device_token_hash: string }>;
      expect(playerRows.length).toBeGreaterThanOrEqual(2);
      for (const row of playerRows) {
        expect(row.device_token_hash).not.toBe(tokenAlice);
        expect(row.device_token_hash).not.toBe(tokenBruno);
        expect(row.device_token_hash).not.toContain('device-token-secreto');
        expect(row.device_token_hash).toMatch(/^[0-9a-f]{64}$/);
      }

      const sessionRows = harness1.server.dbHandle.sqlite
        .prepare('SELECT token_hash FROM sessions')
        .all() as Array<{ token_hash: string }>;
      for (const row of sessionRows) {
        expect(row.token_hash).not.toBe(tokenAlice);
        expect(row.token_hash).not.toBe(tokenBruno);
        expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
      }

      const eventRows = harness1.server.dbHandle.sqlite
        .prepare('SELECT kind, payload_json FROM match_events')
        .all() as Array<{ kind: string; payload_json: string }>;
      expect(eventRows.length).toBeGreaterThan(0);
      for (const row of eventRows) {
        expect(row.payload_json).not.toContain('"hand"');
        expect(row.payload_json).not.toContain('"privateState"');
        expect(row.payload_json).not.toContain('"pendingChoice"');
      }

      // Garante que uma ação manual extra não precisa ser feita: encerra servidor 1
      expect(nextActionId('noop')).toBeTruthy();
    } finally {
      await harness1.cleanup();
    }

    // 2. Segunda instância do servidor no MESMO arquivo SQLite: dados devem sobreviver ao restart
    const server2 = await createTavernaServer({
      host: '127.0.0.1',
      port: 0,
      databasePath: dbPath,
      sessionSecret: sharedSecret,
      logLevel: 'silent',
      staticDir: false,
    });
    const started2 = await server2.start();
    try {
      const rankingRes = await fetch(`${started2.localUrl}/api/ranking?scope=global`);
      expect(rankingRes.status).toBe(200);
      const rankingBody = (await rankingRes.json()) as {
        scope: string;
        entries: RankingEntryDetail[];
      };
      expect(rankingBody.scope).toBe('global');
      expect(rankingBody.entries).toHaveLength(2);
      expect(rankingBody.entries.map((e) => e.playerId)).toEqual(
        expect.arrayContaining([aliceId, brunoId]),
      );
      expect(rankingBody.entries[0]!.wins).toBe(1);
      expect(rankingBody.entries[1]!.wins).toBe(0);

      const matchesRes = await fetch(`${started2.localUrl}/api/matches`);
      expect(matchesRes.status).toBe(200);
      const matchesBody = (await matchesRes.json()) as { matches: MatchHistorySummary[] };
      expect(matchesBody.matches).toHaveLength(1);
      expect(matchesBody.matches[0]!.isCompetitive).toBe(true);
      expect(matchesBody.matches[0]!.humanCount).toBe(2);
      expect(matchesBody.matches[0]!.players).toHaveLength(2);

      // Perfil de Alice via x-device-token
      const meRes = await fetch(`${started2.localUrl}/api/players/me`, {
        headers: { 'x-device-token': tokenAlice },
      });
      expect(meRes.status).toBe(200);
      const profile = (await meRes.json()) as PlayerProfileResponse;
      expect(profile.player.id).toBe(aliceId);
      expect(profile.player.nickname).toBe('Alice');
      expect(profile.competitive.matchesPlayed).toBe(1);
      expect(profile.bots.matchesPlayed).toBe(0);
      expect(profile.recentMatches).toHaveLength(1);

      // Sem header x-device-token -> 400
      const noHeaderRes = await fetch(`${started2.localUrl}/api/players/me`);
      expect(noHeaderRes.status).toBe(400);

      // Token desconhecido -> 404
      const unknownRes = await fetch(`${started2.localUrl}/api/players/me`, {
        headers: { 'x-device-token': 'token-inexistente' },
      });
      expect(unknownRes.status).toBe(404);
    } finally {
      await server2.stop();
    }
  });

  it('separa estatísticas humanas (competitivo) de partidas vs. bots, calcula ranking semanal e desbloqueia as 6 conquistas', async () => {
    const dbPath = createTempDbPath();
    const secret = 'segredo-conquistas-e-ranking-0123456789';
    const tokenClara = 'device-token-clara-abc123';
    const tokenDiego = 'device-token-diego-def456';

    const server = await createTavernaServer({
      host: '127.0.0.1',
      port: 0,
      databasePath: dbPath,
      sessionSecret: secret,
      logLevel: 'silent',
      staticDir: false,
    });
    const started = await server.start();

    try {
      // Registra Clara e Diego via SessionManager (armazena apenas hashes)
      const claraAuth = server.sessionManager.identifyForSocket({
        socketId: 'sock_clara',
        nickname: 'Clara',
        avatar: 'elfa',
        deviceToken: tokenClara,
      });
      const diegoAuth = server.sessionManager.identifyForSocket({
        socketId: 'sock_diego',
        nickname: 'Diego',
        avatar: 'pirata',
        deviceToken: tokenDiego,
      });
      const claraId = claraAuth.session.playerId;
      const diegoId = diegoAuth.session.playerId;
      const botId = 'bot_baltazar';

      const now = Date.now();
      const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;

      // 1) Partida competitiva ANTIGA (10 dias atrás): Diego vence -> entra no global, NÃO no semanal
      server.matchRepository.recordFinishedMatch({
        matchId: 'mat_old_comp',
        roomCode: 'OLD001',
        mode: 'classico',
        startedAt: tenDaysAgo - 60_000,
        finishedAt: tenDaysAgo,
        durationSeconds: 60,
        winner: diegoId,
        players: [
          { id: claraId, nickname: 'Clara', avatar: 'elfa', isBot: false },
          { id: diegoId, nickname: 'Diego', avatar: 'pirata', isBot: false },
        ],
        stats: {
          [claraId]: {
            bluffs: 1,
            bluffsSucceeded: 0,
            challengesCorrect: 0,
            challengesWrong: 1,
            goldEarned: 4,
            eliminations: 0,
          },
          [diegoId]: {
            bluffs: 2,
            bluffsSucceeded: 2,
            challengesCorrect: 1,
            challengesWrong: 0,
            goldEarned: 10,
            eliminations: 1,
          },
        },
        events: [],
        eliminationOrder: [claraId],
        maxCoinsByPlayer: new Map([[diegoId, 8]]),
        hadZeroCoinsAndOneInfluence: new Set(),
        totalRounds: 4,
      });

      // 2) Partida competitiva RECENTE (hoje): Clara vence com:
      //    - 3 blefes bem-sucedidos (mestre_do_blefe)
      //    - 5 desafios corretos (detetive)
      //    - 15 ouro acumulado (maos_de_ouro)
      //    - 1 influência final (ultimo_sobrevivente)
      //    - passou por 0 moedas e 1 influência (vitoria_improvavel)
      server.matchRepository.recordFinishedMatch({
        matchId: 'mat_recent_comp',
        roomCode: 'NEW001',
        mode: 'classico',
        startedAt: now - 120_000,
        finishedAt: now - 5_000,
        durationSeconds: 115,
        winner: claraId,
        players: [
          { id: claraId, nickname: 'Clara', avatar: 'elfa', isBot: false },
          { id: diegoId, nickname: 'Diego', avatar: 'pirata', isBot: false },
        ],
        stats: {
          [claraId]: {
            bluffs: 4,
            bluffsSucceeded: 3,
            challengesCorrect: 5,
            challengesWrong: 1,
            goldEarned: 16,
            eliminations: 1,
          },
          [diegoId]: {
            bluffs: 2,
            bluffsSucceeded: 0,
            challengesCorrect: 0,
            challengesWrong: 2,
            goldEarned: 6,
            eliminations: 0,
          },
        },
        events: [],
        eliminationOrder: [diegoId],
        maxCoinsByPlayer: new Map([[claraId, 11]]),
        hadZeroCoinsAndOneInfluence: new Set([claraId]),
        publicState: {
          roomCode: 'NEW001',
          stateVersion: 20,
          phase: 'finished',
          round: 6,
          turnPlayer: null,
          players: [
            {
              id: claraId,
              nickname: 'Clara',
              avatar: 'elfa',
              isBot: false,
              connected: true,
              coins: 3,
              luckToken: false,
              suspicion: 15,
              influence: 1,
              revealedCards: ['ladina'],
              eliminated: false,
              protectedFromAssassin: false,
              seat: 0,
            },
            {
              id: diegoId,
              nickname: 'Diego',
              avatar: 'pirata',
              isBot: false,
              connected: true,
              coins: 0,
              luckToken: false,
              suspicion: 40,
              influence: 0,
              revealedCards: ['mercador', 'guardiao'],
              eliminated: true,
              protectedFromAssassin: false,
              seat: 1,
            },
          ],
          pendingAction: null,
          reactionWindow: null,
          deckCount: 16,
          activeEvent: null,
          history: [],
          winner: claraId,
          turnDeadline: null,
        },
      });

      // 3) 9 partidas contra bots vencidas por Clara -> total de 10 vitórias (rei_da_taverna)
      //    e mantém competitivo isolado de bots!
      for (let i = 0; i < 9; i += 1) {
        server.matchRepository.recordFinishedMatch({
          matchId: `mat_bot_${i}`,
          roomCode: `BOT00${i}`,
          mode: 'classico',
          startedAt: now - 30_000 + i * 1000,
          finishedAt: now - 20_000 + i * 1000,
          durationSeconds: 30,
          winner: claraId,
          players: [
            { id: claraId, nickname: 'Clara', avatar: 'elfa', isBot: false },
            {
              id: botId,
              nickname: 'Baltazar',
              avatar: 'bot-baltazar',
              isBot: true,
              botDifficulty: 'dificil',
              botPersonality: 'detetive',
            },
          ],
          stats: {
            [claraId]: {
              bluffs: 1,
              bluffsSucceeded: 1,
              challengesCorrect: 1,
              challengesWrong: 0,
              goldEarned: 8,
              eliminations: 1,
            },
            [botId]: {
              bluffs: 0,
              bluffsSucceeded: 0,
              challengesCorrect: 0,
              challengesWrong: 1,
              goldEarned: 3,
              eliminations: 0,
            },
          },
          events: [],
          eliminationOrder: [botId],
          maxCoinsByPlayer: new Map([[claraId, 8]]),
          hadZeroCoinsAndOneInfluence: new Set(),
          totalRounds: 3,
        });
      }

      // Ranking Geral (competitivo): Clara e Diego com 2 partidas cada, 1 vitória cada
      const globalRes = await fetch(`${started.localUrl}/api/ranking?scope=global`);
      const globalData = (await globalRes.json()) as { entries: RankingEntryDetail[] };
      expect(globalData.entries).toHaveLength(2);
      const claraGlobal = globalData.entries.find((e) => e.playerId === claraId)!;
      expect(claraGlobal.matchesPlayed).toBe(2);
      expect(claraGlobal.wins).toBe(1);
      expect(claraGlobal.winRate).toBe(0.5);

      // Ranking Semanal (últimos 7 dias, competitivo): apenas a partida recente (Clara 1/1, Diego 0/1)
      const weeklyRes = await fetch(`${started.localUrl}/api/ranking?scope=weekly`);
      const weeklyData = (await weeklyRes.json()) as { entries: RankingEntryDetail[] };
      expect(weeklyData.entries).toHaveLength(2);
      expect(weeklyData.entries[0]!.playerId).toBe(claraId);
      expect(weeklyData.entries[0]!.wins).toBe(1);
      expect(weeklyData.entries[0]!.matchesPlayed).toBe(1);
      expect(weeklyData.entries[1]!.playerId).toBe(diegoId);
      expect(weeklyData.entries[1]!.wins).toBe(0);
      expect(weeklyData.entries[1]!.matchesPlayed).toBe(1);

      // Ranking vs. Bots: apenas Clara (9/9, sequência 9), sem contaminar o competitivo
      const botsRes = await fetch(`${started.localUrl}/api/ranking?scope=bots`);
      const botsData = (await botsRes.json()) as { entries: RankingEntryDetail[] };
      expect(botsData.entries).toHaveLength(1);
      expect(botsData.entries[0]!.playerId).toBe(claraId);
      expect(botsData.entries[0]!.wins).toBe(9);
      expect(botsData.entries[0]!.matchesPlayed).toBe(9);
      expect(botsData.entries[0]!.winStreak).toBe(9);

      // Perfil de Clara via /api/players/me: verifica separação e todas as 6 conquistas desbloqueadas
      const meRes = await fetch(`${started.localUrl}/api/players/me`, {
        headers: { 'x-device-token': tokenClara },
      });
      expect(meRes.status).toBe(200);
      const profile = (await meRes.json()) as PlayerProfileResponse;

      expect(profile.competitive.matchesPlayed).toBe(2);
      expect(profile.competitive.wins).toBe(1);
      expect(profile.competitive.bluffs).toBe(5);
      expect(profile.competitive.bluffsSucceeded).toBe(3);
      expect(profile.competitive.challengesCorrect).toBe(5);
      expect(profile.competitive.challengesWrong).toBe(2);
      expect(profile.competitive.goldEarned).toBe(20);
      expect(profile.competitive.eliminations).toBe(1);

      expect(profile.bots.matchesPlayed).toBe(9);
      expect(profile.bots.wins).toBe(9);
      expect(profile.bots.currentStreak).toBe(9);
      expect(profile.bots.bestStreak).toBe(9);

      const unlockedIds = profile.achievements.map((a) => a.achievementId);
      expect(unlockedIds).toEqual(
        expect.arrayContaining([
          'mestre_do_blefe',
          'rei_da_taverna',
          'detetive',
          'ultimo_sobrevivente',
          'maos_de_ouro',
          'vitoria_improvavel',
        ]),
      );
      expect(unlockedIds).toHaveLength(6);
    } finally {
      await server.stop();
    }
  });
});
