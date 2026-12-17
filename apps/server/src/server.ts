import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import type { Logger } from 'pino';
import { Server as SocketIOServer } from 'socket.io';
import { GAME_CONFIG } from '@taverna/config';
import type { RandomGenerator } from '@taverna/shared';
import { openDatabase, type DatabaseHandle } from './database/connection.js';
import { registerHttpRoutes } from './infrastructure/http.js';
import { createLogger } from './infrastructure/logger.js';
import { formatStartupBanner, getNetworkSummary } from './infrastructure/network.js';
import type { MatchPersistenceHooks } from './matches/types.js';
import {
  SqliteMatchRepository,
  SqliteSessionRepository,
} from './repositories/index.js';
import { RoomManager } from './rooms/roomManager.js';
import { generateSecureToken, hashToken } from './security/crypto.js';
import { SessionManager, type SessionRepository } from './sessions/sessionManager.js';
import { createSocketGateway, type SocketGateway } from './sockets/gateway.js';

export interface TavernaServerOptions {
  host?: string;
  port?: number;
  hostIp?: string;
  corsOrigin?: string | string[] | boolean;
  sessionSecret?: string;
  databasePath?: string;
  logLevel?: string;
  staticDir?: string | false;
  rateLimitPerSecond?: number;
  chatCooldownMs?: number;
  disconnectBotTakeoverMs?: number;
  botDelayScale?: number;
  turnTimeoutMsOverride?: number;
  reactionTimeoutMsOverride?: number;
  roomIdleCleanupMs?: number;
  roomCleanupIntervalMs?: number;
  sessionRepository?: SessionRepository;
  matchHooks?: MatchPersistenceHooks;
  rng?: RandomGenerator;
}

export interface TavernaServerInstance {
  readonly app: FastifyInstance;
  readonly io: SocketIOServer;
  readonly logger: Logger;
  readonly dbHandle: DatabaseHandle;
  readonly matchRepository: SqliteMatchRepository;
  readonly roomManager: RoomManager;
  readonly sessionManager: SessionManager;
  readonly gateway: SocketGateway;
  start(): Promise<{
    host: string;
    port: number;
    localUrl: string;
    lanUrls: string[];
    banner: string;
  }>;
  stop(): Promise<void>;
  getStats(): { activeRooms: number; connectedPlayers: number };
}

function resolveCorsOrigin(
  explicit?: string | string[] | boolean,
): string | string[] | boolean {
  if (explicit !== undefined) return explicit;
  const envVal = process.env.CORS_ORIGIN ?? process.env.ALLOWED_ORIGINS;
  if (!envVal || !envVal.trim()) return true;
  const list = envVal
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) return true;
  return list.length === 1 ? list[0]! : list;
}

function resolveSessionSecret(explicit: string | undefined, dbPath: string): string {
  if (explicit && explicit.trim()) return explicit.trim();
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret !== 'troque-me') return envSecret;

  if (dbPath === ':memory:') {
    return generateSecureToken(32);
  }

  // Persiste segredo local junto ao banco para manter identidade entre reinicializações
  const secretPath = path.join(path.dirname(dbPath), '.session-secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = generateSecureToken(32);
    fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return generateSecureToken(32);
  }
}

export async function createTavernaServer(
  options: TavernaServerOptions = {},
): Promise<TavernaServerInstance> {
  const host = options.host ?? process.env.HOST ?? '0.0.0.0';
  const configuredPort = options.port ?? Number(process.env.PORT ?? 3000);
  const hostIp = options.hostIp ?? process.env.HOST_IP;
  const corsOrigin = resolveCorsOrigin(options.corsOrigin);

  const dbHandle = openDatabase(options.databasePath);
  const sessionSecret = resolveSessionSecret(options.sessionSecret, dbHandle.path);

  const logger = createLogger(options.logLevel);
  const app = Fastify({ logger: false });
  await app.register(cors, { origin: corsOrigin });

  const sessionRepository = options.sessionRepository ?? new SqliteSessionRepository(dbHandle);
  const matchRepository = new SqliteMatchRepository(dbHandle);
  const matchHooks = options.matchHooks ?? matchRepository.createPersistenceHooks();

  const sessionManager = new SessionManager({
    secret: sessionSecret,
    repository: sessionRepository,
  });
  const roomManager = new RoomManager({
    secret: sessionSecret,
  });

  let boundPort = configuredPort;

  const getStats = () => ({
    activeRooms: roomManager.getActiveRoomCount(),
    connectedPlayers: sessionManager.getConnectedPlayerCount(),
  });

  await registerHttpRoutes({
    app,
    getPort: () => boundPort,
    hostIp,
    getStats,
    listPublicRooms: () => roomManager.listPublicRooms(),
    matchRepository,
    hashDeviceToken: (token) => hashToken(token, sessionSecret),
    staticDir: options.staticDir,
  });

  const io = new SocketIOServer(app.server, {
    cors: { origin: corsOrigin },
  });

  const envBotDelayScale =
    process.env.BOT_DELAY_SCALE !== undefined && process.env.BOT_DELAY_SCALE.trim() !== ''
      ? Number(process.env.BOT_DELAY_SCALE)
      : undefined;

  const gateway = createSocketGateway({
    io,
    logger,
    roomManager,
    sessionManager,
    rateLimitPerSecond: options.rateLimitPerSecond,
    chatCooldownMs: options.chatCooldownMs,
    disconnectBotTakeoverMs: options.disconnectBotTakeoverMs,
    botDelayScale:
      options.botDelayScale ??
      (envBotDelayScale !== undefined && Number.isFinite(envBotDelayScale)
        ? envBotDelayScale
        : undefined),
    turnTimeoutMsOverride: options.turnTimeoutMsOverride,
    reactionTimeoutMsOverride: options.reactionTimeoutMsOverride,
    rng: options.rng,
    matchHooks,
  });

  const idleCleanupMs =
    options.roomIdleCleanupMs ?? GAME_CONFIG.timers.roomIdleCleanupMinutes * 60_000;
  const cleanupIntervalMs = options.roomCleanupIntervalMs ?? 60_000;
  const cleanupTimer = setInterval(() => {
    const removed = roomManager.cleanupAbandonedRooms(idleCleanupMs);
    for (const code of removed) {
      gateway.removeMatch(code);
      logger.info({ roomCode: code }, 'Sala abandonada removida');
    }
  }, cleanupIntervalMs);
  cleanupTimer.unref?.();

  return {
    app,
    io,
    logger,
    dbHandle,
    matchRepository,
    roomManager,
    sessionManager,
    gateway,
    getStats,
    async start() {
      await app.listen({ host, port: configuredPort });
      const addr = app.server.address();
      if (addr && typeof addr === 'object') {
        boundPort = addr.port;
      }

      const network = getNetworkSummary(boundPort, hostIp);
      const stats = getStats();
      const isDevEntry = Boolean(process.argv[1]?.endsWith('.ts'));
      const vitePort = Number(process.env.VITE_PORT ?? 5173);
      const banner = formatStartupBanner({
        port: boundPort,
        hostIp,
        activeRooms: stats.activeRooms,
        connectedPlayers: stats.connectedPlayers,
        devFrontendPort:
          isDevEntry && Number.isFinite(vitePort) && vitePort > 0 ? vitePort : undefined,
      });

      return {
        host,
        port: boundPort,
        localUrl: network.localUrl,
        lanUrls: network.lanUrls,
        banner,
      };
    },
    async stop() {
      clearInterval(cleanupTimer);
      gateway.dispose();
      await io.close();
      await app.close();
      dbHandle.close();
    },
  };
}
