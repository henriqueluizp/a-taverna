import type { Logger } from 'pino';
import type { Server as SocketIOServer, Socket } from 'socket.io';
import {
  parseClientEvent,
  type Ack,
  type ClientEventName,
  type ClientPayload,
  type ServerEventName,
  type ServerPayload,
} from '@taverna/protocol';
import {
  TavernaError,
  type ChatMessage,
  type PlayerId,
  type RandomGenerator,
  type RoomCode,
} from '@taverna/shared';
import { MatchController, type MatchEmitter } from '../matches/matchController.js';
import type { MatchPersistenceHooks } from '../matches/types.js';
import type { RoomManager, RoomRecord } from '../rooms/roomManager.js';
import { generateId } from '../security/crypto.js';
import { ChatCooldownLimiter, SlidingWindowRateLimiter } from '../security/rateLimiter.js';
import { sanitizeChatText } from '../security/sanitize.js';
import type { SessionManager } from '../sessions/sessionManager.js';

export interface SocketGatewayOptions {
  io: SocketIOServer;
  logger: Logger;
  roomManager: RoomManager;
  sessionManager: SessionManager;
  rateLimitPerSecond?: number;
  chatCooldownMs?: number;
  disconnectBotTakeoverMs?: number;
  botDelayScale?: number;
  turnTimeoutMsOverride?: number;
  reactionTimeoutMsOverride?: number;
  rng?: RandomGenerator;
  matchHooks?: MatchPersistenceHooks;
}

export interface SocketGateway {
  readonly matches: Map<RoomCode, MatchController>;
  removeMatch(roomCode: RoomCode): void;
  dispose(): void;
}

type AckCallback = (ack: Ack) => void;

export function createSocketGateway(options: SocketGatewayOptions): SocketGateway {
  const {
    io,
    logger,
    roomManager,
    sessionManager,
    disconnectBotTakeoverMs,
    botDelayScale,
    turnTimeoutMsOverride,
    reactionTimeoutMsOverride,
    rng,
    matchHooks,
  } = options;

  const matches = new Map<RoomCode, MatchController>();
  const socketRateLimiter = new SlidingWindowRateLimiter({
    maxEvents: options.rateLimitPerSecond,
  });
  const ipRateLimiter = new SlidingWindowRateLimiter({
    maxEvents: options.rateLimitPerSecond ? options.rateLimitPerSecond * 5 : 50,
  });
  const chatCooldown = new ChatCooldownLimiter({
    minIntervalMs: options.chatCooldownMs,
  });

  const emitToRoom = <K extends ServerEventName>(
    roomCode: RoomCode,
    event: K,
    payload: ServerPayload<K>,
  ): void => {
    io.to(roomCode).emit(event, payload);
  };

  const emitToPlayer = <K extends ServerEventName>(
    playerId: PlayerId,
    event: K,
    payload: ServerPayload<K>,
  ): void => {
    const socketId = sessionManager.getSocketIdByPlayer(playerId);
    if (!socketId) return;
    io.to(socketId).emit(event, payload);
  };

  const matchEmitter: MatchEmitter = {
    emitToRoom,
    emitToPlayer,
    onMatchFinished(roomCode: RoomCode) {
      const room = roomManager.setRoomStatus(roomCode, 'finished');
      if (room) {
        emitToRoom(roomCode, 'room:state', roomManager.toRoomState(room));
      }
    },
  };

  const removeMatch = (roomCode: RoomCode): void => {
    const existing = matches.get(roomCode);
    if (existing) {
      existing.dispose();
      matches.delete(roomCode);
    }
  };

  const startMatchForRoom = (room: RoomRecord): MatchController => {
    removeMatch(room.code);
    roomManager.setRoomStatus(room.code, 'in_game');

    const controller = new MatchController({
      room,
      emitter: matchEmitter,
      disconnectBotTakeoverMs,
      botDelayScale,
      turnTimeoutMsOverride,
      reactionTimeoutMsOverride,
      rng,
      hooks: matchHooks,
    });
    matches.set(room.code, controller);
    emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
    controller.start();
    return controller;
  };

  const registerHandler = <K extends ClientEventName>(
    socket: Socket,
    eventName: K,
    handler: (payload: ClientPayload<K>) => Ack | void,
  ): void => {
    socket.on(eventName as string, (rawPayload: unknown, maybeAck?: unknown) => {
      const ack: AckCallback =
        typeof maybeAck === 'function' ? (maybeAck as AckCallback) : () => undefined;

      const ip = socket.handshake.address || 'unknown';
      if (!socketRateLimiter.consume(socket.id) || !ipRateLimiter.consume(ip)) {
        const res: Ack = {
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Muitas requisições em pouco tempo. Aguarde um instante.',
        };
        socket.emit('room:error', { code: res.code, message: res.message });
        ack(res);
        return;
      }

      const parsed = parseClientEvent(eventName, rawPayload ?? {});
      if (!parsed.success) {
        const res: Ack = {
          ok: false,
          code: 'INVALID_PAYLOAD',
          message: parsed.error.issues[0]?.message ?? 'Dados inválidos.',
        };
        ack(res);
        return;
      }

      try {
        const result = handler(parsed.data as ClientPayload<K>);
        ack(result ?? { ok: true });
      } catch (err) {
        if (err instanceof TavernaError) {
          if (err.code === 'STALE_STATE') {
            const session = sessionManager.getBySocket(socket.id);
            if (session?.roomCode) {
              matches.get(session.roomCode)?.syncPlayer(session.playerId);
            }
          }
          const res: Ack = { ok: false, code: err.code, message: err.message };
          ack(res);
          return;
        }

        logger.error({ err, eventName, socketId: socket.id }, 'Erro inesperado ao processar evento');
        ack({ ok: false, code: 'INTERNAL', message: 'Erro interno do servidor.' });
      }
    });
  };

  io.on('connection', (socket) => {
    logger.debug({ socketId: socket.id }, 'Socket conectado');

    registerHandler(socket, 'room:create', (payload) => {
      const { session, sessionToken } = sessionManager.identifyForSocket({
        socketId: socket.id,
        nickname: payload.nickname,
        avatar: payload.avatar,
        deviceToken: payload.deviceToken,
      });

      const room = roomManager.createRoom({
        hostId: session.playerId,
        nickname: payload.nickname,
        avatar: payload.avatar,
        settingsPatch: payload.settings,
      });

      sessionManager.setPlayerRoom(session.playerId, room.code);
      void socket.join(room.code);

      socket.emit('session:restored', {
        playerId: session.playerId,
        roomCode: room.code,
        ...(sessionToken ? { sessionToken } : {}),
      });
      emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
      logger.info({ roomCode: room.code, playerId: session.playerId }, 'Sala criada');
      return { ok: true };
    });

    registerHandler(socket, 'room:join', (payload) => {
      const { session, sessionToken } = sessionManager.identifyForSocket({
        socketId: socket.id,
        nickname: payload.nickname,
        avatar: payload.avatar,
        deviceToken: payload.deviceToken,
      });

      const room = roomManager.joinRoom({
        code: payload.code,
        playerId: session.playerId,
        nickname: payload.nickname,
        avatar: payload.avatar,
        password: payload.password,
      });

      sessionManager.setPlayerRoom(session.playerId, room.code);
      void socket.join(room.code);

      socket.emit('session:restored', {
        playerId: session.playerId,
        roomCode: room.code,
        ...(sessionToken ? { sessionToken } : {}),
      });
      emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));

      // Se entrando/reconectando a uma partida em andamento ou recém-encerrada
      const match = matches.get(room.code);
      if (match && (room.status === 'in_game' || room.status === 'finished')) {
        if (roomManager.isSpectator(room.code, session.playerId)) {
          match.syncSpectator(session.playerId);
        } else {
          match.onHumanReconnected(session.playerId);
        }
      }

      return { ok: true };
    });

    registerHandler(socket, 'room:leave', () => {
      const session = sessionManager.requireBySocket(socket.id);
      const prevRoom = roomManager.getRoomByPlayer(session.playerId);
      if (!prevRoom) {
        return { ok: true };
      }

      const prevCode = prevRoom.code;
      const wasSpectator = roomManager.isSpectator(prevCode, session.playerId);
      const { room, removedRoomCode } = roomManager.leaveRoom(session.playerId);
      void socket.leave(prevCode);

      if (removedRoomCode) {
        removeMatch(removedRoomCode);
        sessionManager.setPlayerRoom(session.playerId, null);
      } else if (room) {
        if (wasSpectator) {
          sessionManager.setPlayerRoom(session.playerId, null);
        } else if (room.status === 'in_game') {
          matches.get(room.code)?.onHumanDisconnected(session.playerId);
        } else {
          sessionManager.setPlayerRoom(session.playerId, null);
        }
        emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
      }

      return { ok: true };
    });

    registerHandler(socket, 'room:ready', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const room = roomManager.setReady(session.playerId, payload.ready);
      emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
      return { ok: true };
    });

    registerHandler(socket, 'room:update-settings', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const room = roomManager.updateSettings(session.playerId, payload.settings);
      emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
      return { ok: true };
    });

    registerHandler(socket, 'room:kick', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const { room, kicked } = roomManager.kickPlayer(session.playerId, payload.playerId);

      if (!kicked.isBot) {
        const kickedSocketId = sessionManager.getSocketIdByPlayer(kicked.id);
        sessionManager.setPlayerRoom(kicked.id, null);
        if (kickedSocketId) {
          const kickedSocket = io.sockets.sockets.get(kickedSocketId);
          if (kickedSocket) {
            void kickedSocket.leave(room.code);
            kickedSocket.emit('room:error', {
              code: 'FORBIDDEN',
              message: 'Você foi expulso da sala pelo anfitrião.',
            });
          }
        }
      }

      emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
      return { ok: true };
    });

    registerHandler(socket, 'room:transfer-host', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const room = roomManager.transferHost(session.playerId, payload.playerId);
      emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
      return { ok: true };
    });

    registerHandler(socket, 'room:list', () => {
      socket.emit('room:list', { rooms: roomManager.listPublicRooms() });
      return { ok: true };
    });

    registerHandler(socket, 'bot:add', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const { room } = roomManager.addBot(session.playerId, payload);
      emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
      return { ok: true };
    });

    registerHandler(socket, 'bot:remove', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const room = roomManager.removeBot(session.playerId, payload.botId);
      emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
      return { ok: true };
    });

    registerHandler(socket, 'bot:update', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const room = roomManager.updateBot(session.playerId, payload);
      emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
      return { ok: true };
    });

    registerHandler(socket, 'game:start', () => {
      const session = sessionManager.requireBySocket(socket.id);
      const room = roomManager.validateCanStartMatch(session.playerId);
      const match = startMatchForRoom(room);
      logger.info(
        { roomCode: room.code, players: room.members.length },
        'Partida iniciada',
      );
      return { ok: true, stateVersion: match.getPublicState().stateVersion };
    });

    registerHandler(socket, 'game:rematch', () => {
      const session = sessionManager.requireBySocket(socket.id);
      const room = roomManager.requireRoomByPlayer(session.playerId);
      if (room.status !== 'finished') {
        throw new TavernaError(
          'INVALID_ACTION',
          'A revanche só pode ser iniciada após o término da partida.',
        );
      }
      const member = room.members.find((m) => m.id === session.playerId);
      if (!member?.isHost) {
        throw new TavernaError('FORBIDDEN', 'Apenas o anfitrião pode iniciar a revanche.');
      }

      // Promove automaticamente espectadores conectados a jogadores (respeitando maxPlayers)
      roomManager.promoteSpectators(room.code, { ready: true });

      const match = startMatchForRoom(room);
      logger.info({ roomCode: room.code }, 'Revanche iniciada');
      return { ok: true, stateVersion: match.getPublicState().stateVersion };
    });

    const requireActiveMatchForParticipant = (playerId: PlayerId) => {
      const room = roomManager.requireRoomByPlayer(playerId);
      if (roomManager.isSpectator(room.code, playerId)) {
        throw new TavernaError(
          'FORBIDDEN',
          'Espectadores não podem executar ações na partida em andamento.',
        );
      }
      const match = matches.get(room.code);
      if (!match) {
        throw new TavernaError('GAME_NOT_STARTED', 'Nenhuma partida ativa nesta sala.');
      }
      roomManager.touchRoom(room.code);
      return match;
    };

    registerHandler(socket, 'game:action', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const match = requireActiveMatchForParticipant(session.playerId);
      const res = match.handleAction(session.playerId, payload);
      return { ok: true, stateVersion: res.stateVersion, duplicate: res.duplicate };
    });

    registerHandler(socket, 'game:challenge', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const match = requireActiveMatchForParticipant(session.playerId);
      const res = match.handleChallenge(session.playerId, payload);
      return { ok: true, stateVersion: res.stateVersion, duplicate: res.duplicate };
    });

    registerHandler(socket, 'game:block', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const match = requireActiveMatchForParticipant(session.playerId);
      const res = match.handleBlock(session.playerId, payload);
      return { ok: true, stateVersion: res.stateVersion, duplicate: res.duplicate };
    });

    registerHandler(socket, 'game:pass', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const match = requireActiveMatchForParticipant(session.playerId);
      const res = match.handlePass(session.playerId, payload);
      return { ok: true, stateVersion: res.stateVersion, duplicate: res.duplicate };
    });

    registerHandler(socket, 'game:choose-card', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const match = requireActiveMatchForParticipant(session.playerId);
      const res = match.handleChooseCard(session.playerId, payload);
      return { ok: true, stateVersion: res.stateVersion, duplicate: res.duplicate };
    });

    registerHandler(socket, 'chat:send', (payload) => {
      const session = sessionManager.requireBySocket(socket.id);
      const room = roomManager.requireRoomByPlayer(session.playerId);
      if (!room.settings.chatEnabled) {
        throw new TavernaError('FORBIDDEN', 'O chat está desativado nesta sala.');
      }
      if (!chatCooldown.consume(session.playerId)) {
        throw new TavernaError('RATE_LIMITED', 'Aguarde antes de enviar outra mensagem.');
      }

      const sanitized = sanitizeChatText(payload.text);
      if (!sanitized) {
        throw new TavernaError('INVALID_PAYLOAD', 'Mensagem vazia.');
      }

      const member = room.members.find((m) => m.id === session.playerId);
      const spectator = room.spectators.get(session.playerId);
      const message: ChatMessage = {
        id: generateId('msg'),
        from: session.playerId,
        nickname: member?.nickname ?? spectator?.nickname ?? session.nickname,
        text: sanitized,
        at: Date.now(),
        isBot: false,
      };
      roomManager.touchRoom(room.code);
      emitToRoom(room.code, 'chat:message', message);
      return { ok: true };
    });

    registerHandler(socket, 'session:resume', (payload) => {
      const session = sessionManager.resumeSession(payload.token, socket.id);
      const room = roomManager.handlePlayerReconnect(session.playerId);

      if (room) {
        sessionManager.setPlayerRoom(session.playerId, room.code);
        void socket.join(room.code);
      } else {
        sessionManager.setPlayerRoom(session.playerId, null);
      }

      socket.emit('session:restored', {
        playerId: session.playerId,
        roomCode: room?.code ?? null,
      });

      if (room) {
        emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
        const match = matches.get(room.code);
        if (match) {
          if (roomManager.isSpectator(room.code, session.playerId)) {
            match.syncSpectator(session.playerId);
          } else {
            match.onHumanReconnected(session.playerId);
          }
        }
      }

      return { ok: true };
    });

    socket.on('disconnect', () => {
      socketRateLimiter.clear(socket.id);
      const session = sessionManager.unbindSocket(socket.id);
      if (!session) return;

      const { room, wasSpectator } = roomManager.handlePlayerDisconnect(session.playerId);
      if (room) {
        emitToRoom(room.code, 'room:state', roomManager.toRoomState(room));
        const match = matches.get(room.code);
        if (match && room.status === 'in_game' && !wasSpectator) {
          match.onHumanDisconnected(session.playerId);
        }
      }
      logger.debug({ socketId: socket.id, playerId: session.playerId }, 'Socket desconectado');
    });
  });

  return {
    matches,
    removeMatch,
    dispose() {
      for (const match of matches.values()) {
        match.dispose();
      }
      matches.clear();
    },
  };
}
