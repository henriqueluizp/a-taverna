import os from 'node:os';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import { Server as SocketIOServer } from 'socket.io';
import pino from 'pino';
import { PROTOCOL_VERSION } from '@taverna/protocol';

const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
});

export function getLanAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        addresses.push(info.address);
      }
    }
  }
  return addresses;
}

export async function createServer() {
  const app = Fastify({ logger: false });
  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : true;

  await app.register(cors, { origin: allowedOrigins });

  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'a-taverna',
    protocolVersion: PROTOCOL_VERSION,
  }));

  const io = new SocketIOServer(app.server, {
    cors: { origin: allowedOrigins },
  });

  io.on('connection', (socket) => {
    logger.info({ socketId: socket.id }, 'Cliente conectado (esqueleto Fase 1)');
  });

  return { app, io };
}

async function main() {
  const host = process.env.HOST ?? '0.0.0.0';
  const port = Number(process.env.PORT ?? 3000);
  const { app } = await createServer();

  await app.listen({ host, port });

  const lan = getLanAddresses();
  logger.info({ host, port, lan }, 'A TAVERNA — SERVIDOR ONLINE');
}

const isDirectRun = process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js');
if (isDirectRun) {
  main().catch((err) => {
    logger.error({ err }, 'Falha ao iniciar servidor');
    process.exit(1);
  });
}
