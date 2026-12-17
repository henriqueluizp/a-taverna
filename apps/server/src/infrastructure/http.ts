import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { PROTOCOL_VERSION } from '@taverna/protocol';
import { TavernaError, type RoomSummary } from '@taverna/shared';
import {
  normalizeRankingScope,
  type SqliteMatchRepository,
} from '../repositories/matchRepository.js';
import { getNetworkSummary } from './network.js';
import { generateQrCodeDataUrl, generateQrCodeSvg } from './qrcode.js';

export interface RegisterHttpRoutesOptions {
  app: FastifyInstance;
  getPort: () => number;
  hostIp?: string;
  getStats: () => { activeRooms: number; connectedPlayers: number };
  listPublicRooms: () => RoomSummary[];
  matchRepository?: SqliteMatchRepository;
  hashDeviceToken?: (token: string) => string;
  staticDir?: string | false;
}

export async function registerHttpRoutes(options: RegisterHttpRoutesOptions): Promise<void> {
  const {
    app,
    getPort,
    hostIp,
    getStats,
    listPublicRooms,
    matchRepository,
    hashDeviceToken,
    staticDir,
  } = options;
  const startedAt = Date.now();

  app.get('/api/health', async () => {
    const stats = getStats();
    return {
      status: 'ok',
      service: 'a-taverna',
      protocolVersion: PROTOCOL_VERSION,
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      activeRooms: stats.activeRooms,
      connectedPlayers: stats.connectedPlayers,
    };
  });

  app.get('/api/network', async () => {
    return getNetworkSummary(getPort(), hostIp);
  });

  app.get<{ Querystring: { url?: string; format?: string } }>('/api/qrcode', async (req, reply) => {
    const rawUrl = req.query.url;
    if (!rawUrl) {
      return reply.code(400).send({
        code: 'INVALID_PAYLOAD',
        message: 'Parâmetro "url" é obrigatório.',
      });
    }

    try {
      const format = (req.query.format ?? 'json').toLowerCase();
      if (format === 'svg') {
        const svg = await generateQrCodeSvg(rawUrl);
        return reply.type('image/svg+xml; charset=utf-8').send(svg);
      }

      if (format === 'dataurl') {
        const dataUrl = await generateQrCodeDataUrl(rawUrl);
        return { url: rawUrl, dataUrl };
      }

      const [svg, dataUrl] = await Promise.all([
        generateQrCodeSvg(rawUrl),
        generateQrCodeDataUrl(rawUrl),
      ]);
      return { url: rawUrl, svg, dataUrl };
    } catch (err) {
      if (err instanceof TavernaError) {
        return reply.code(400).send({ code: err.code, message: err.message });
      }
      throw err;
    }
  });

  app.get('/api/rooms', async () => {
    return {
      rooms: listPublicRooms(),
    };
  });

  app.get<{ Querystring: { scope?: string; limit?: string } }>('/api/ranking', async (req) => {
    const scope = normalizeRankingScope(req.query.scope);
    const parsedLimit = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(parsedLimit)
      ? Math.max(1, Math.min(100, Math.floor(parsedLimit)))
      : 50;

    if (!matchRepository) {
      return { scope, entries: [], unlockedAchievements: [] };
    }

    const entries = matchRepository.getRanking(scope, limit);
    let unlockedAchievements: string[] | undefined;

    const rawDeviceToken = req.headers['x-device-token'];
    const deviceToken = typeof rawDeviceToken === 'string' ? rawDeviceToken.trim() : '';
    if (deviceToken && hashDeviceToken) {
      const profile = matchRepository.getPlayerProfileByTokenHash(hashDeviceToken(deviceToken));
      if (profile) {
        unlockedAchievements = profile.achievements.map((a) => a.achievementId);
      }
    }

    return {
      scope,
      entries,
      ...(unlockedAchievements ? { unlockedAchievements } : {}),
    };
  });

  app.get<{ Querystring: { limit?: string } }>('/api/matches', async (req) => {
    const parsedLimit = Number(req.query.limit ?? 30);
    const limit = Number.isFinite(parsedLimit)
      ? Math.max(1, Math.min(100, Math.floor(parsedLimit)))
      : 30;

    return {
      matches: matchRepository ? matchRepository.getRecentMatches(limit) : [],
    };
  });

  app.get('/api/players/me', async (req, reply) => {
    const rawDeviceToken = req.headers['x-device-token'];
    const deviceToken = typeof rawDeviceToken === 'string' ? rawDeviceToken.trim() : '';

    if (!deviceToken) {
      return reply.code(400).send({
        code: 'INVALID_PAYLOAD',
        message: 'Header x-device-token é obrigatório.',
      });
    }

    if (!matchRepository || !hashDeviceToken) {
      return reply.code(404).send({
        code: 'NOT_FOUND',
        message: 'Perfil ainda não encontrado.',
      });
    }

    const profile = matchRepository.getPlayerProfileByTokenHash(hashDeviceToken(deviceToken));
    if (!profile) {
      return reply.code(404).send({
        code: 'NOT_FOUND',
        message: 'Perfil ainda não registrado. Participe de uma sala ou partida para criar seu perfil.',
      });
    }

    return profile;
  });

  // Servir frontend compilado na mesma origem em produção (com fallback SPA)
  if (staticDir !== false) {
    const resolvedDir =
      typeof staticDir === 'string'
        ? staticDir
        : path.resolve(process.cwd(), 'apps/web/dist');

    if (fs.existsSync(resolvedDir) && fs.existsSync(path.join(resolvedDir, 'index.html'))) {
      await app.register(fastifyStatic, {
        root: resolvedDir,
        prefix: '/',
        wildcard: false,
      });

      app.setNotFoundHandler((req, reply) => {
        if (req.url.startsWith('/api/') || req.url.startsWith('/socket.io/')) {
          return reply.code(404).send({ code: 'NOT_FOUND', message: 'Recurso não encontrado.' });
        }
        return reply.sendFile('index.html');
      });
    }
  }
}
