import { TavernaError, type PlayerId, type RoomCode, type Session } from '@taverna/shared';
import { generateId, generateSecureToken, hashToken } from '../security/crypto.js';

export interface SessionRecord extends Session {
  nickname: string;
  avatar: string;
  createdAt: number;
}

/**
 * Contrato de persistência de sessões.
 * Na Fase 4 usa InMemorySessionStore; na Fase 7 será plugado ao SQLite/Drizzle.
 */
export interface SessionRepository {
  save(session: SessionRecord): void;
  findByTokenHash(tokenHash: string): SessionRecord | undefined;
  findByPlayerId(playerId: PlayerId): SessionRecord | undefined;
  deleteByPlayerId(playerId: PlayerId): void;
  listAll(): SessionRecord[];
}

export class InMemorySessionStore implements SessionRepository {
  private readonly byPlayerId = new Map<PlayerId, SessionRecord>();
  private readonly byTokenHash = new Map<string, PlayerId>();

  save(session: SessionRecord): void {
    const existing = this.byPlayerId.get(session.playerId);
    if (existing && existing.tokenHash !== session.tokenHash) {
      this.byTokenHash.delete(existing.tokenHash);
    }
    this.byPlayerId.set(session.playerId, session);
    this.byTokenHash.set(session.tokenHash, session.playerId);
  }

  findByTokenHash(tokenHash: string): SessionRecord | undefined {
    const playerId = this.byTokenHash.get(tokenHash);
    if (!playerId) return undefined;
    return this.byPlayerId.get(playerId);
  }

  findByPlayerId(playerId: PlayerId): SessionRecord | undefined {
    return this.byPlayerId.get(playerId);
  }

  deleteByPlayerId(playerId: PlayerId): void {
    const existing = this.byPlayerId.get(playerId);
    if (existing) {
      this.byTokenHash.delete(existing.tokenHash);
      this.byPlayerId.delete(playerId);
    }
  }

  listAll(): SessionRecord[] {
    return [...this.byPlayerId.values()];
  }
}

export interface SessionManagerOptions {
  secret: string;
  repository?: SessionRepository;
  now?: () => number;
}

export interface AuthenticatedSession {
  session: SessionRecord;
  /** Token em texto puro retornado apenas ao cliente dono; nunca armazenado em texto puro. */
  sessionToken: string;
}

export class SessionManager {
  private readonly secret: string;
  private readonly repo: SessionRepository;
  private readonly now: () => number;
  private readonly socketToPlayer = new Map<string, PlayerId>();

  constructor(options: SessionManagerOptions) {
    this.secret = options.secret;
    this.repo = options.repository ?? new InMemorySessionStore();
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Cria ou reutiliza uma sessão a partir de um deviceToken opcional ou do socket atual.
   * Impede que duas conexões controlem o mesmo jogador simultaneamente.
   */
  identifyForSocket(params: {
    socketId: string;
    nickname: string;
    avatar: string;
    deviceToken?: string;
  }): AuthenticatedSession {
    const { socketId, nickname, avatar, deviceToken } = params;
    const currentNow = this.now();

    // Se o socket já está vinculado a uma sessão existente, reutiliza
    const boundPlayerId = this.socketToPlayer.get(socketId);
    if (boundPlayerId && !deviceToken) {
      const existing = this.repo.findByPlayerId(boundPlayerId);
      if (existing) {
        existing.nickname = nickname;
        existing.avatar = avatar;
        existing.lastSeen = currentNow;
        this.repo.save(existing);
        // Emite um novo token apenas se necessário? Se já está conectado, gera novo token não quebraria?
        // Não rotacionar token se já tem sessão ativa no mesmo socket sem deviceToken; gerar apenas na criação.
        return { session: existing, sessionToken: '' };
      }
    }

    if (deviceToken) {
      const tokenHash = hashToken(deviceToken, this.secret);
      const existing = this.repo.findByTokenHash(tokenHash);
      if (existing) {
        if (existing.connectedSocketId && existing.connectedSocketId !== socketId) {
          throw new TavernaError(
            'FORBIDDEN',
            'Este jogador já está conectado em outra sessão ativa.',
          );
        }
        // Desvincula eventual jogador anterior deste mesmo socket
        this.unbindSocket(socketId);
        existing.connectedSocketId = socketId;
        existing.nickname = nickname;
        existing.avatar = avatar;
        existing.lastSeen = currentNow;
        this.repo.save(existing);
        this.socketToPlayer.set(socketId, existing.playerId);
        return { session: existing, sessionToken: deviceToken };
      }

      // Cria nova sessão vinculada ao deviceToken fornecido (armazenando apenas o hash SHA-256)
      this.unbindSocket(socketId);
      const record: SessionRecord = {
        playerId: generateId('p'),
        tokenHash,
        roomCode: null,
        connectedSocketId: socketId,
        lastSeen: currentNow,
        createdAt: currentNow,
        nickname,
        avatar,
      };
      this.repo.save(record);
      this.socketToPlayer.set(socketId, record.playerId);
      return { session: record, sessionToken: deviceToken };
    }

    // Sem deviceToken: cria nova sessão com token aleatório criptográfico
    this.unbindSocket(socketId);
    const sessionToken = generateSecureToken(32);
    const tokenHash = hashToken(sessionToken, this.secret);
    const record: SessionRecord = {
      playerId: generateId('p'),
      tokenHash,
      roomCode: null,
      connectedSocketId: socketId,
      lastSeen: currentNow,
      createdAt: currentNow,
      nickname,
      avatar,
    };
    this.repo.save(record);
    this.socketToPlayer.set(socketId, record.playerId);
    return { session: record, sessionToken };
  }

  /**
   * Retoma sessão existente via token (session:resume).
   * Rejeita se outro socket ativo já estiver controlando o mesmo jogador.
   */
  resumeSession(token: string, socketId: string): SessionRecord {
    const tokenHash = hashToken(token, this.secret);
    const session = this.repo.findByTokenHash(tokenHash);
    if (!session) {
      throw new TavernaError('UNAUTHORIZED', 'Sessão inválida ou expirada.');
    }

    if (session.connectedSocketId && session.connectedSocketId !== socketId) {
      throw new TavernaError(
        'FORBIDDEN',
        'Este jogador já está conectado em outra janela ou dispositivo.',
      );
    }

    this.unbindSocket(socketId);
    session.connectedSocketId = socketId;
    session.lastSeen = this.now();
    this.repo.save(session);
    this.socketToPlayer.set(socketId, session.playerId);
    return session;
  }

  /** Desvincula socket ao desconectar, preservando a sessão para reconexão. */
  unbindSocket(socketId: string): SessionRecord | undefined {
    const playerId = this.socketToPlayer.get(socketId);
    if (!playerId) return undefined;
    this.socketToPlayer.delete(socketId);

    const session = this.repo.findByPlayerId(playerId);
    if (session && session.connectedSocketId === socketId) {
      session.connectedSocketId = null;
      session.lastSeen = this.now();
      this.repo.save(session);
    }
    return session;
  }

  setPlayerRoom(playerId: PlayerId, roomCode: RoomCode | null): void {
    const session = this.repo.findByPlayerId(playerId);
    if (!session) return;
    session.roomCode = roomCode;
    session.lastSeen = this.now();
    this.repo.save(session);
  }

  getBySocket(socketId: string): SessionRecord | undefined {
    const playerId = this.socketToPlayer.get(socketId);
    if (!playerId) return undefined;
    return this.repo.findByPlayerId(playerId);
  }

  requireBySocket(socketId: string): SessionRecord {
    const session = this.getBySocket(socketId);
    if (!session) {
      throw new TavernaError('UNAUTHORIZED', 'Sessão não autenticada.');
    }
    return session;
  }

  getByPlayerId(playerId: PlayerId): SessionRecord | undefined {
    return this.repo.findByPlayerId(playerId);
  }

  getSocketIdByPlayer(playerId: PlayerId): string | null {
    return this.repo.findByPlayerId(playerId)?.connectedSocketId ?? null;
  }

  getConnectedPlayerCount(): number {
    return this.socketToPlayer.size;
  }
}
