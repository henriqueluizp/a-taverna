import { createTavernaServer } from './server.js';

export { createTavernaServer, type TavernaServerInstance, type TavernaServerOptions } from './server.js';
export {
  openDatabase,
  resolveDatabasePath,
  runMigrations,
  MIGRATIONS,
  schema,
  type AppliedMigration,
  type DatabaseHandle,
  type MigrationDefinition,
  type TavernaDatabase,
} from './database/index.js';
export {
  SqliteMatchPersistenceHooks,
  SqliteMatchRepository,
  SqliteSessionRepository,
  normalizeRankingScope,
  sanitizePublicEngineEvent,
  type MatchHistorySummary,
  type MatchPlayerSummary,
  type PlayerCategoryStats,
  type PlayerProfileResponse,
  type RankingEntryDetail,
  type RankingScope,
  type StatsCategory,
  type UnlockedAchievementRecord,
} from './repositories/index.js';
export {
  detectLanInterfaces,
  formatStartupBanner,
  getNetworkSummary,
  type NetworkInterfaceInfo,
  type NetworkSummary,
} from './infrastructure/network.js';
export { generateQrCodeDataUrl, generateQrCodeSvg, validateQrTargetUrl } from './infrastructure/qrcode.js';
export { RoomManager, createDefaultRoomSettings, type RoomRecord, type SettingsPatch } from './rooms/roomManager.js';
export {
  InMemorySessionStore,
  SessionManager,
  type AuthenticatedSession,
  type SessionRecord,
  type SessionRepository,
} from './sessions/sessionManager.js';
export { MatchController, type MatchControllerOptions, type MatchEmitter } from './matches/matchController.js';
export type { MatchPersistenceHooks } from './matches/types.js';
export {
  generateId,
  generateSecureToken,
  hashRoomPassword,
  hashToken,
  verifyRoomPassword,
} from './security/crypto.js';
export { ChatCooldownLimiter, SlidingWindowRateLimiter } from './security/rateLimiter.js';
export { sanitizeAvatar, sanitizeChatText, sanitizeNickname } from './security/sanitize.js';

async function main(): Promise<void> {
  const server = await createTavernaServer();
  const started = await server.start();

  // Exibe banner de rede local no terminal
  console.log(`\n${started.banner}\n`);

  const shutdown = async (signal: string) => {
    server.logger.info({ signal }, 'Encerrando servidor A Taverna...');
    await server.stop();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

const isDirectRun =
  process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js');
if (isDirectRun) {
  main().catch((err) => {
    console.error('Falha ao iniciar servidor A Taverna:', err);
    process.exit(1);
  });
}
