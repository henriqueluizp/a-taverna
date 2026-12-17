import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

function hasIndexHtml(dir: string): boolean {
  return fs.existsSync(dir) && fs.existsSync(path.join(dir, 'index.html'));
}

/**
 * Resolve o diretório compilado do frontend (`apps/web/dist`) de forma independente
 * do `process.cwd()` (funciona via `pnpm start`, `pnpm --filter @taverna/server start`,
 * `node apps/server/dist/index.js` ou `tsx src/index.ts`).
 */
export function resolveWebDistDir(explicitDir?: string, cwd: string = process.cwd()): string | null {
  if (typeof explicitDir === 'string' && explicitDir.trim().length > 0) {
    const resolved = path.resolve(cwd, explicitDir);
    return hasIndexHtml(resolved) ? resolved : null;
  }

  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(moduleDir, '../../web/dist'), // apps/server/dist/index.js -> apps/web/dist
    path.resolve(moduleDir, '../../../web/dist'), // apps/server/src/infrastructure/http.ts -> apps/web/dist
    path.resolve(moduleDir, '../../../../apps/web/dist'),
    path.resolve(cwd, 'apps/web/dist'), // cwd = raiz do monorepo
    path.resolve(cwd, '../web/dist'), // cwd = apps/server
  ];

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    if (hasIndexHtml(candidate)) {
      return candidate;
    }
  }

  return null;
}

function isApiOrSocketPath(url: string): boolean {
  return url === '/api' || url.startsWith('/api/') || url.startsWith('/socket.io/');
}

function extractHostname(hostHeader: string | undefined): string {
  if (!hostHeader) return 'localhost';
  const trimmed = hostHeader.trim();
  if (trimmed.startsWith('[')) {
    const endIdx = trimmed.indexOf(']');
    return endIdx !== -1 ? trimmed.slice(0, endIdx + 1) : 'localhost';
  }
  return trimmed.split(':')[0] || 'localhost';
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

  // Servir frontend compilado na mesma origem (com fallback SPA)
  if (staticDir !== false) {
    const resolvedDir = resolveWebDistDir(typeof staticDir === 'string' ? staticDir : undefined);

    if (resolvedDir) {
      await app.register(fastifyStatic, {
        root: resolvedDir,
        prefix: '/',
        wildcard: false,
      });

      app.setNotFoundHandler((req, reply) => {
        if (
          isApiOrSocketPath(req.url) ||
          (req.method !== 'GET' && req.method !== 'HEAD')
        ) {
          return reply.code(404).send({ code: 'NOT_FOUND', message: 'Recurso não encontrado.' });
        }
        return reply.sendFile('index.html');
      });
    } else if (typeof staticDir !== 'string') {
      const isDev = process.env.NODE_ENV !== 'production';
      const vitePort = Number(process.env.VITE_PORT ?? 5173);

      app.setNotFoundHandler((req, reply) => {
        if (
          isApiOrSocketPath(req.url) ||
          (req.method !== 'GET' && req.method !== 'HEAD')
        ) {
          return reply.code(404).send({ code: 'NOT_FOUND', message: 'Recurso não encontrado.' });
        }

        if (isDev && Number.isFinite(vitePort) && vitePort > 0) {
          const hostname = extractHostname(req.headers.host);
          return reply.redirect(`http://${hostname}:${vitePort}${req.url}`, 302);
        }

        return reply
          .code(503)
          .type('text/plain; charset=utf-8')
          .send(
            'Frontend de A Taverna não compilado (apps/web/dist ausente). Execute "pnpm build" na raiz do projeto.',
          );
      });
    }
  }
}
