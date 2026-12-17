import { eq } from 'drizzle-orm';
import type { PlayerId } from '@taverna/shared';
import type { DatabaseHandle } from '../database/connection.js';
import { players, sessions } from '../database/schema.js';
import { generateId } from '../security/crypto.js';
import type { SessionRecord, SessionRepository } from '../sessions/sessionManager.js';

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

/**
 * Repositório SQLite/Drizzle para jogadores e sessões persistentes.
 * Armazena apenas `tokenHash` (HMAC-SHA256) — nunca tokens em texto puro.
 * `connectedSocketId` é mantido apenas em memória do processo atual.
 */
export class SqliteSessionRepository implements SessionRepository {
  private readonly handle: DatabaseHandle;
  private readonly liveSockets = new Map<PlayerId, string | null>();

  constructor(handle: DatabaseHandle) {
    this.handle = handle;
  }

  save(session: SessionRecord): void {
    const now = Date.now();
    this.liveSockets.set(session.playerId, session.connectedSocketId);

    const tx = this.handle.sqlite.transaction(() => {
      const existingPlayer = this.handle.db
        .select({ id: players.id })
        .from(players)
        .where(eq(players.id, session.playerId))
        .get();

      if (existingPlayer) {
        this.handle.db
          .update(players)
          .set({
            deviceTokenHash: session.tokenHash,
            nickname: session.nickname,
            avatar: session.avatar,
            updatedAt: now,
          })
          .where(eq(players.id, session.playerId))
          .run();
      } else {
        this.handle.db
          .insert(players)
          .values({
            id: session.playerId,
            deviceTokenHash: session.tokenHash,
            nickname: session.nickname,
            avatar: session.avatar,
            createdAt: session.createdAt,
            updatedAt: now,
          })
          .run();
      }

      const existingSession = this.handle.db
        .select({ id: sessions.id })
        .from(sessions)
        .where(eq(sessions.playerId, session.playerId))
        .get();

      const expiresAt = session.lastSeen + SESSION_TTL_MS;
      if (existingSession) {
        this.handle.db
          .update(sessions)
          .set({
            tokenHash: session.tokenHash,
            roomCode: session.roomCode,
            lastSeen: session.lastSeen,
            expiresAt,
          })
          .where(eq(sessions.id, existingSession.id))
          .run();
      } else {
        this.handle.db
          .insert(sessions)
          .values({
            id: generateId('ses'),
            playerId: session.playerId,
            tokenHash: session.tokenHash,
            roomCode: session.roomCode,
            lastSeen: session.lastSeen,
            expiresAt,
            createdAt: session.createdAt,
          })
          .run();
      }
    });

    tx();
  }

  findByTokenHash(tokenHash: string): SessionRecord | undefined {
    const row = this.handle.db
      .select({
        playerId: players.id,
        nickname: players.nickname,
        avatar: players.avatar,
        createdAt: players.createdAt,
        tokenHash: sessions.tokenHash,
        roomCode: sessions.roomCode,
        lastSeen: sessions.lastSeen,
      })
      .from(sessions)
      .innerJoin(players, eq(sessions.playerId, players.id))
      .where(eq(sessions.tokenHash, tokenHash))
      .get();

    if (!row) return undefined;

    return {
      playerId: row.playerId,
      tokenHash: row.tokenHash,
      roomCode: row.roomCode,
      connectedSocketId: this.liveSockets.get(row.playerId) ?? null,
      lastSeen: row.lastSeen,
      createdAt: row.createdAt,
      nickname: row.nickname,
      avatar: row.avatar,
    };
  }

  findByPlayerId(playerId: PlayerId): SessionRecord | undefined {
    const row = this.handle.db
      .select({
        playerId: players.id,
        nickname: players.nickname,
        avatar: players.avatar,
        createdAt: players.createdAt,
        tokenHash: sessions.tokenHash,
        roomCode: sessions.roomCode,
        lastSeen: sessions.lastSeen,
      })
      .from(sessions)
      .innerJoin(players, eq(sessions.playerId, players.id))
      .where(eq(sessions.playerId, playerId))
      .get();

    if (!row) return undefined;

    return {
      playerId: row.playerId,
      tokenHash: row.tokenHash,
      roomCode: row.roomCode,
      connectedSocketId: this.liveSockets.get(row.playerId) ?? null,
      lastSeen: row.lastSeen,
      createdAt: row.createdAt,
      nickname: row.nickname,
      avatar: row.avatar,
    };
  }

  deleteByPlayerId(playerId: PlayerId): void {
    this.liveSockets.delete(playerId);
    this.handle.db.delete(sessions).where(eq(sessions.playerId, playerId)).run();
  }

  listAll(): SessionRecord[] {
    const rows = this.handle.db
      .select({
        playerId: players.id,
        nickname: players.nickname,
        avatar: players.avatar,
        createdAt: players.createdAt,
        tokenHash: sessions.tokenHash,
        roomCode: sessions.roomCode,
        lastSeen: sessions.lastSeen,
      })
      .from(sessions)
      .innerJoin(players, eq(sessions.playerId, players.id))
      .all();

    return rows.map((row) => ({
      playerId: row.playerId,
      tokenHash: row.tokenHash,
      roomCode: row.roomCode,
      connectedSocketId: this.liveSockets.get(row.playerId) ?? null,
      lastSeen: row.lastSeen,
      createdAt: row.createdAt,
      nickname: row.nickname,
      avatar: row.avatar,
    }));
  }
}
