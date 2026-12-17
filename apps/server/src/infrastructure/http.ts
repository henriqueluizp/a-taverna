import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { PROTOCOL_VERSION } from '@taverna/protocol';
import { TavernaError, type RoomSummary } from '@taverna/shared';
import { getNetworkSummary } from './network.js';
import { generateQrCodeDataUrl, generateQrCodeSvg } from './qrcode.js';

export interface RegisterHttpRoutesOptions {
  app: FastifyInstance;
  getPort: () => number;
  hostIp?: string;
  getStats: () => { activeRooms: number; connectedPlayers: number };
  listPublicRooms: () => RoomSummary[];
  staticDir?: string | false;
}

export async function registerHttpRoutes(options: RegisterHttpRoutesOptions): Promise<void> {
  const { app, getPort, hostIp, getStats, listPublicRooms, staticDir } = options;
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
