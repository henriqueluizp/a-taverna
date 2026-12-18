import crypto from 'node:crypto';
import { GAME_CONFIG, GAME_MODE_CONFIGS } from '@taverna/config';
import { BOT_ROSTER } from '@taverna/game-content';
import {
  TavernaError,
  type BotDifficulty,
  type BotPersonality,
  type GameMode,
  type PlayerId,
  type RoomCode,
  type RoomMember,
  type RoomSettings,
  type RoomState,
  type RoomStatus,
  type RoomSummary,
} from '@taverna/shared';
import { generateId, hashRoomPassword, verifyRoomPassword } from '../security/crypto.js';
import { sanitizeAvatar, sanitizeNickname } from '../security/sanitize.js';

export interface SettingsPatch {
  maxPlayers?: number;
  turnSeconds?: number;
  reactionSeconds?: number;
  botCount?: number;
  botDifficulty?: BotDifficulty;
  randomEvents?: boolean;
  maxDurationMinutes?: number;
  chatEnabled?: boolean;
  mode?: GameMode;
  isPrivate?: boolean;
  password?: string | null;
}

export interface SpectatorRecord {
  id: PlayerId;
  nickname: string;
  avatar: string;
  connected: boolean;
}

export interface RoomRecord {
  code: RoomCode;
  status: RoomStatus;
  settings: RoomSettings;
  passwordHash: string | null;
  members: RoomMember[];
  spectators: Map<PlayerId, SpectatorRecord>;
  createdAt: number;
  lastActivityAt: number;
}

export interface RoomManagerOptions {
  secret: string;
  now?: () => number;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function createDefaultRoomSettings(): RoomSettings {
  return {
    maxPlayers: 6,
    turnSeconds: GAME_CONFIG.timers.turnSeconds,
    reactionSeconds: GAME_CONFIG.timers.reactionSeconds,
    botCount: 0,
    botDifficulty: 'normal',
    randomEvents: true,
    maxDurationMinutes: GAME_CONFIG.timers.maxDurationMinutes,
    chatEnabled: true,
    mode: 'classico',
    isPrivate: false,
    hasPassword: false,
  };
}

export class RoomManager {
  private readonly secret: string;
  private readonly now: () => number;
  private readonly rooms = new Map<RoomCode, RoomRecord>();
  private readonly playerToRoom = new Map<PlayerId, RoomCode>();

  constructor(options: RoomManagerOptions) {
    this.secret = options.secret;
    this.now = options.now ?? (() => Date.now());
  }

  private generateUniqueCode(): RoomCode {
    for (let attempt = 0; attempt < 64; attempt += 1) {
      let code = '';
      for (let i = 0; i < GAME_CONFIG.room.codeLength; i += 1) {
        code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new TavernaError('INTERNAL', 'Não foi possível gerar código único para a sala.');
  }

  private createBotMember(
    room: RoomRecord,
    difficulty?: BotDifficulty,
    personality?: BotPersonality,
  ): RoomMember {
    const usedNames = new Set(room.members.map((m) => m.nickname));
    const candidate = BOT_ROSTER.find((b) => !usedNames.has(b.name));

    let nickname: string;
    let avatar: string;
    let resolvedPersonality: BotPersonality;
    let resolvedDifficulty: BotDifficulty;

    const modePersonalities = GAME_MODE_CONFIGS[room.settings.mode].defaultBotPersonalities;
    const existingBotCount = room.members.filter((m) => m.isBot).length;
    const modeDefaultPersonality = modePersonalities?.length
      ? modePersonalities[existingBotCount % modePersonalities.length]
      : undefined;

    if (candidate) {
      nickname = candidate.name;
      avatar = candidate.avatar;
      resolvedPersonality = personality ?? modeDefaultPersonality ?? candidate.personality;
      resolvedDifficulty = difficulty ?? room.settings.botDifficulty;
    } else {
      let idx = existingBotCount + 1;
      nickname = `Bot ${idx}`;
      while (usedNames.has(nickname)) {
        idx += 1;
        nickname = `Bot ${idx}`;
      }
      avatar = 'bot-baltazar';
      resolvedPersonality = personality ?? modeDefaultPersonality ?? 'estrategista';
      resolvedDifficulty = difficulty ?? room.settings.botDifficulty;
    }

    return {
      id: generateId('bot'),
      nickname,
      avatar,
      isBot: true,
      botDifficulty: resolvedDifficulty,
      botPersonality: resolvedPersonality,
      isHost: false,
      ready: true,
      connected: true,
    };
  }

  private syncBotCount(room: RoomRecord): void {
    room.settings.botCount = room.members.filter((m) => m.isBot).length;
  }

  private ensureHost(room: RoomRecord, playerId: PlayerId): RoomMember {
    const member = room.members.find((m) => m.id === playerId);
    if (!member) {
      throw new TavernaError('NOT_IN_ROOM', 'Você não pertence a esta sala.');
    }
    if (!member.isHost) {
      throw new TavernaError('FORBIDDEN', 'Apenas o anfitrião da sala pode executar esta ação.');
    }
    return member;
  }

  private assignNewHostIfNeeded(room: RoomRecord): PlayerId | null {
    const currentHost = room.members.find((m) => m.isHost && !m.isBot && m.connected);
    if (currentHost) return null;

    // Remove flag de host antigo (desconectado ou removido)
    for (const m of room.members) {
      m.isHost = false;
    }

    // Prioriza humano conectado
    const nextConnectedHuman = room.members.find((m) => !m.isBot && m.connected);
    if (nextConnectedHuman) {
      nextConnectedHuman.isHost = true;
      nextConnectedHuman.ready = true;
      return nextConnectedHuman.id;
    }

    // Fallback: qualquer humano ainda listado
    const anyHuman = room.members.find((m) => !m.isBot);
    if (anyHuman) {
      anyHuman.isHost = true;
      return anyHuman.id;
    }

    return null;
  }

  createRoom(params: {
    hostId: PlayerId;
    nickname: string;
    avatar: string;
    settingsPatch?: SettingsPatch;
  }): RoomRecord {
    // Se o jogador já estiver em outra sala no lobby, sai dela primeiro
    const existingCode = this.playerToRoom.get(params.hostId);
    if (existingCode) {
      const existingRoom = this.rooms.get(existingCode);
      if (existingRoom && existingRoom.status === 'in_game') {
        throw new TavernaError(
          'GAME_ALREADY_STARTED',
          'Você já está em uma partida em andamento.',
        );
      }
      this.leaveRoom(params.hostId);
    }

    const code = this.generateUniqueCode();
    const now = this.now();
    const settings = createDefaultRoomSettings();
    let passwordHash: string | null = null;

    if (params.settingsPatch) {
      const patch = params.settingsPatch;
      if (patch.mode !== undefined) {
        settings.mode = patch.mode;
        const modeCfg = GAME_MODE_CONFIGS[patch.mode];
        settings.turnSeconds = modeCfg.turnSeconds;
        settings.reactionSeconds = modeCfg.reactionSeconds;
        if (modeCfg.randomEventsForced) {
          settings.randomEvents = true;
        }
      }
      if (patch.maxPlayers !== undefined) settings.maxPlayers = patch.maxPlayers;
      if (patch.turnSeconds !== undefined) settings.turnSeconds = patch.turnSeconds;
      if (patch.reactionSeconds !== undefined) settings.reactionSeconds = patch.reactionSeconds;
      if (patch.botDifficulty !== undefined) settings.botDifficulty = patch.botDifficulty;
      if (patch.randomEvents !== undefined) settings.randomEvents = patch.randomEvents;
      if (patch.maxDurationMinutes !== undefined)
        settings.maxDurationMinutes = patch.maxDurationMinutes;
      if (patch.chatEnabled !== undefined) settings.chatEnabled = patch.chatEnabled;
      if (patch.isPrivate !== undefined) settings.isPrivate = patch.isPrivate;
      if (GAME_MODE_CONFIGS[settings.mode].randomEventsForced) {
        settings.randomEvents = true;
      }
      if (patch.password) {
        passwordHash = hashRoomPassword(patch.password, this.secret);
        settings.hasPassword = true;
      }
    }

    const hostMember: RoomMember = {
      id: params.hostId,
      nickname: sanitizeNickname(params.nickname),
      avatar: sanitizeAvatar(params.avatar),
      isBot: false,
      isHost: true,
      ready: true,
      connected: true,
    };

    const room: RoomRecord = {
      code,
      status: 'lobby',
      settings,
      passwordHash,
      members: [hostMember],
      spectators: new Map(),
      createdAt: now,
      lastActivityAt: now,
    };

    const requestedBots = params.settingsPatch?.botCount ?? 0;
    const botsToAdd = Math.min(requestedBots, Math.max(0, settings.maxPlayers - 1));
    for (let i = 0; i < botsToAdd; i += 1) {
      room.members.push(this.createBotMember(room, settings.botDifficulty));
    }
    this.syncBotCount(room);

    this.rooms.set(code, room);
    this.playerToRoom.set(params.hostId, code);
    return room;
  }

  joinRoom(params: {
    code: RoomCode;
    playerId: PlayerId;
    nickname: string;
    avatar: string;
    password?: string;
  }): RoomRecord {
    const normalizedCode = params.code.trim().toUpperCase();
    const room = this.rooms.get(normalizedCode);
    if (!room) {
      throw new TavernaError('ROOM_NOT_FOUND', `Sala ${normalizedCode} não encontrada.`);
    }

    // Se já é membro desta sala, apenas atualiza status de conexão
    const existingMember = room.members.find((m) => m.id === params.playerId);
    if (existingMember) {
      existingMember.connected = true;
      if (room.status === 'lobby') {
        existingMember.nickname = sanitizeNickname(params.nickname);
        existingMember.avatar = sanitizeAvatar(params.avatar);
      }
      room.lastActivityAt = this.now();
      return room;
    }

    // Se já é espectador desta sala, reconecta
    const existingSpectator = room.spectators.get(params.playerId);
    if (existingSpectator) {
      existingSpectator.connected = true;
      existingSpectator.nickname = sanitizeNickname(params.nickname);
      existingSpectator.avatar = sanitizeAvatar(params.avatar);
      room.lastActivityAt = this.now();
      return room;
    }

    if (room.passwordHash) {
      if (!params.password || !verifyRoomPassword(params.password, room.passwordHash, this.secret)) {
        throw new TavernaError('WRONG_PASSWORD', 'Senha incorreta para entrar na sala.');
      }
    }

    // Se estava em outra sala no lobby (ou como espectador), sai dela
    const prevCode = this.playerToRoom.get(params.playerId);
    if (prevCode && prevCode !== normalizedCode) {
      const prevRoom = this.rooms.get(prevCode);
      if (
        prevRoom &&
        prevRoom.status === 'in_game' &&
        !prevRoom.spectators.has(params.playerId)
      ) {
        throw new TavernaError(
          'GAME_ALREADY_STARTED',
          'Você já está em uma partida em andamento em outra sala.',
        );
      }
      this.leaveRoom(params.playerId);
    }

    // Partida já iniciada ou encerrada: entra como espectador ao vivo
    if (room.status === 'in_game' || room.status === 'finished') {
      room.spectators.set(params.playerId, {
        id: params.playerId,
        nickname: sanitizeNickname(params.nickname),
        avatar: sanitizeAvatar(params.avatar),
        connected: true,
      });
      room.lastActivityAt = this.now();
      this.playerToRoom.set(params.playerId, room.code);
      return room;
    }

    if (room.members.length >= room.settings.maxPlayers) {
      throw new TavernaError('ROOM_FULL', 'A sala já atingiu o limite máximo de jogadores.');
    }

    const member: RoomMember = {
      id: params.playerId,
      nickname: sanitizeNickname(params.nickname),
      avatar: sanitizeAvatar(params.avatar),
      isBot: false,
      isHost: false,
      ready: false,
      connected: true,
    };

    room.members.push(member);
    room.lastActivityAt = this.now();
    this.playerToRoom.set(params.playerId, room.code);
    return room;
  }

  leaveRoom(playerId: PlayerId): { room: RoomRecord | null; removedRoomCode: RoomCode | null; newHostId: PlayerId | null } {
    const code = this.playerToRoom.get(playerId);
    if (!code) {
      return { room: null, removedRoomCode: null, newHostId: null };
    }

    const room = this.rooms.get(code);
    if (!room) {
      this.playerToRoom.delete(playerId);
      return { room: null, removedRoomCode: null, newHostId: null };
    }

    // Espectador sai imediatamente em qualquer status da sala
    if (room.spectators.has(playerId)) {
      room.spectators.delete(playerId);
      this.playerToRoom.delete(playerId);
      room.lastActivityAt = this.now();
      return { room, removedRoomCode: null, newHostId: null };
    }

    // Em partida ativa: marca desconectado e transfere host se necessário, mas não apaga jogador do motor
    if (room.status === 'in_game') {
      const member = room.members.find((m) => m.id === playerId);
      if (member) {
        member.connected = false;
      }
      const newHostId = this.assignNewHostIfNeeded(room);
      room.lastActivityAt = this.now();
      return { room, removedRoomCode: null, newHostId };
    }

    // Em lobby ou finished: remove da sala
    room.members = room.members.filter((m) => m.id !== playerId);
    room.spectators.delete(playerId);
    this.playerToRoom.delete(playerId);
    room.lastActivityAt = this.now();

    const remainingHumans = room.members.filter((m) => !m.isBot);
    if (remainingHumans.length === 0) {
      for (const specId of room.spectators.keys()) {
        this.playerToRoom.delete(specId);
      }
      room.spectators.clear();
      this.rooms.delete(code);
      return { room: null, removedRoomCode: code, newHostId: null };
    }

    const newHostId = this.assignNewHostIfNeeded(room);
    return { room, removedRoomCode: null, newHostId };
  }

  setReady(playerId: PlayerId, ready: boolean): RoomRecord {
    const room = this.requireRoomByPlayer(playerId);
    if (room.status === 'finished') {
      // Retorno ao lobby após partida finalizada: promove espectadores conectados a jogadores
      room.status = 'lobby';
      for (const m of room.members) {
        m.ready = m.isBot || m.isHost;
      }
      this.promoteSpectators(room.code, { ready: false });
    }
    if (room.status !== 'lobby') {
      throw new TavernaError('GAME_ALREADY_STARTED', 'Não é possível alterar pronto durante a partida.');
    }

    const member = room.members.find((m) => m.id === playerId);
    if (!member) {
      if (room.spectators.has(playerId)) {
        room.lastActivityAt = this.now();
        return room;
      }
      throw new TavernaError('NOT_IN_ROOM', 'Jogador não encontrado na sala.');
    }
    member.ready = member.isHost ? true : ready;
    room.lastActivityAt = this.now();
    return room;
  }

  /**
   * Promove espectadores conectados a jogadores da sala respeitando `maxPlayers`.
   * Remove espectadores desconectados durante a transição.
   */
  promoteSpectators(
    code: RoomCode,
    options?: { ready?: boolean },
  ): { room: RoomRecord; promoted: RoomMember[] } | undefined {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return undefined;

    const promoted: RoomMember[] = [];
    const defaultReady = options?.ready ?? false;

    for (const [specId, spec] of [...room.spectators.entries()]) {
      if (!spec.connected) {
        room.spectators.delete(specId);
        this.playerToRoom.delete(specId);
        continue;
      }
      if (room.members.length >= room.settings.maxPlayers) {
        continue;
      }
      const member: RoomMember = {
        id: spec.id,
        nickname: spec.nickname,
        avatar: spec.avatar,
        isBot: false,
        isHost: false,
        ready: defaultReady,
        connected: true,
      };
      room.members.push(member);
      room.spectators.delete(specId);
      promoted.push(member);
    }

    if (promoted.length > 0) {
      room.lastActivityAt = this.now();
    }
    return { room, promoted };
  }

  isSpectator(code: RoomCode, playerId: PlayerId): boolean {
    const room = this.rooms.get(code.toUpperCase());
    return Boolean(room?.spectators.has(playerId));
  }

  isPlayerSpectator(playerId: PlayerId): boolean {
    const room = this.getRoomByPlayer(playerId);
    return Boolean(room?.spectators.has(playerId));
  }

  updateSettings(playerId: PlayerId, patch: SettingsPatch): RoomRecord {
    const room = this.requireRoomByPlayer(playerId);
    this.ensureHost(room, playerId);

    if (room.status !== 'lobby') {
      throw new TavernaError(
        'GAME_ALREADY_STARTED',
        'As configurações só podem ser alteradas no lobby.',
      );
    }

    if (patch.maxPlayers !== undefined && patch.maxPlayers < room.members.length) {
      throw new TavernaError(
        'INVALID_PAYLOAD',
        `O limite de jogadores (${patch.maxPlayers}) não pode ser menor que o total atual (${room.members.length}).`,
      );
    }

    if (patch.mode !== undefined) {
      room.settings.mode = patch.mode;
      const modeCfg = GAME_MODE_CONFIGS[patch.mode];
      if (patch.turnSeconds === undefined) room.settings.turnSeconds = modeCfg.turnSeconds;
      if (patch.reactionSeconds === undefined) room.settings.reactionSeconds = modeCfg.reactionSeconds;
      if (modeCfg.randomEventsForced) {
        room.settings.randomEvents = true;
      }
    }
    if (patch.maxPlayers !== undefined) room.settings.maxPlayers = patch.maxPlayers;
    if (patch.turnSeconds !== undefined) room.settings.turnSeconds = patch.turnSeconds;
    if (patch.reactionSeconds !== undefined) room.settings.reactionSeconds = patch.reactionSeconds;
    if (patch.botDifficulty !== undefined) room.settings.botDifficulty = patch.botDifficulty;
    if (patch.randomEvents !== undefined) room.settings.randomEvents = patch.randomEvents;
    if (patch.maxDurationMinutes !== undefined)
      room.settings.maxDurationMinutes = patch.maxDurationMinutes;
    if (patch.chatEnabled !== undefined) room.settings.chatEnabled = patch.chatEnabled;
    if (patch.isPrivate !== undefined) room.settings.isPrivate = patch.isPrivate;

    if (GAME_MODE_CONFIGS[room.settings.mode].randomEventsForced) {
      room.settings.randomEvents = true;
    }

    if (patch.password !== undefined) {
      if (patch.password === null || patch.password === '') {
        room.passwordHash = null;
        room.settings.hasPassword = false;
      } else {
        room.passwordHash = hashRoomPassword(patch.password, this.secret);
        room.settings.hasPassword = true;
      }
    }

    if (patch.botCount !== undefined) {
      const currentBots = room.members.filter((m) => m.isBot);
      const maxAllowedBots = Math.max(
        0,
        room.settings.maxPlayers - room.members.filter((m) => !m.isBot).length,
      );
      const targetBots = Math.min(patch.botCount, maxAllowedBots);

      if (targetBots > currentBots.length) {
        const diff = targetBots - currentBots.length;
        for (let i = 0; i < diff; i += 1) {
          room.members.push(this.createBotMember(room, room.settings.botDifficulty));
        }
      } else if (targetBots < currentBots.length) {
        let toRemove = currentBots.length - targetBots;
        for (let i = room.members.length - 1; i >= 0 && toRemove > 0; i -= 1) {
          if (room.members[i]?.isBot) {
            room.members.splice(i, 1);
            toRemove -= 1;
          }
        }
      }
      this.syncBotCount(room);
    }

    room.lastActivityAt = this.now();
    return room;
  }

  addBot(
    playerId: PlayerId,
    options?: { difficulty?: BotDifficulty; personality?: BotPersonality },
  ): { room: RoomRecord; bot: RoomMember } {
    const room = this.requireRoomByPlayer(playerId);
    this.ensureHost(room, playerId);

    if (room.status !== 'lobby') {
      throw new TavernaError('GAME_ALREADY_STARTED', 'Só é possível adicionar bots no lobby.');
    }

    if (room.members.length >= room.settings.maxPlayers) {
      throw new TavernaError('ROOM_FULL', 'A sala está cheia.');
    }

    const bot = this.createBotMember(room, options?.difficulty, options?.personality);
    room.members.push(bot);
    this.syncBotCount(room);
    room.lastActivityAt = this.now();
    return { room, bot };
  }

  removeBot(playerId: PlayerId, botId: PlayerId): RoomRecord {
    const room = this.requireRoomByPlayer(playerId);
    this.ensureHost(room, playerId);

    if (room.status !== 'lobby') {
      throw new TavernaError('GAME_ALREADY_STARTED', 'Só é possível remover bots no lobby.');
    }

    const idx = room.members.findIndex((m) => m.id === botId && m.isBot);
    if (idx === -1) {
      throw new TavernaError('INVALID_TARGET', 'Bot não encontrado na sala.');
    }

    room.members.splice(idx, 1);
    this.syncBotCount(room);
    room.lastActivityAt = this.now();
    return room;
  }

  updateBot(
    playerId: PlayerId,
    params: { botId: PlayerId; difficulty?: BotDifficulty; personality?: BotPersonality },
  ): RoomRecord {
    const room = this.requireRoomByPlayer(playerId);
    this.ensureHost(room, playerId);

    if (room.status !== 'lobby') {
      throw new TavernaError('GAME_ALREADY_STARTED', 'Só é possível editar bots no lobby.');
    }

    const bot = room.members.find((m) => m.id === params.botId && m.isBot);
    if (!bot) {
      throw new TavernaError('INVALID_TARGET', 'Bot não encontrado na sala.');
    }

    if (params.difficulty !== undefined) bot.botDifficulty = params.difficulty;
    if (params.personality !== undefined) bot.botPersonality = params.personality;
    room.lastActivityAt = this.now();
    return room;
  }

  kickPlayer(hostId: PlayerId, targetPlayerId: PlayerId): { room: RoomRecord; kicked: RoomMember } {
    const room = this.requireRoomByPlayer(hostId);
    this.ensureHost(room, hostId);

    if (room.status !== 'lobby') {
      throw new TavernaError('GAME_ALREADY_STARTED', 'Não é possível expulsar durante a partida.');
    }
    if (hostId === targetPlayerId) {
      throw new TavernaError('INVALID_TARGET', 'O anfitrião não pode expulsar a si mesmo.');
    }

    const idx = room.members.findIndex((m) => m.id === targetPlayerId);
    if (idx === -1) {
      throw new TavernaError('INVALID_TARGET', 'Participante não encontrado na sala.');
    }

    const [kicked] = room.members.splice(idx, 1);
    if (!kicked) {
      throw new TavernaError('INVALID_TARGET', 'Participante não encontrado na sala.');
    }

    if (!kicked.isBot) {
      this.playerToRoom.delete(kicked.id);
    } else {
      this.syncBotCount(room);
    }
    room.lastActivityAt = this.now();
    return { room, kicked };
  }

  transferHost(hostId: PlayerId, targetPlayerId: PlayerId): RoomRecord {
    const room = this.requireRoomByPlayer(hostId);
    const currentHost = this.ensureHost(room, hostId);

    if (hostId === targetPlayerId) {
      return room;
    }

    const target = room.members.find((m) => m.id === targetPlayerId);
    if (!target || target.isBot) {
      throw new TavernaError(
        'INVALID_TARGET',
        'Apenas outro jogador humano da sala pode se tornar anfitrião.',
      );
    }
    if (!target.connected) {
      throw new TavernaError(
        'INVALID_TARGET',
        'O jogador selecionado precisa estar conectado para receber o controle da sala.',
      );
    }

    currentHost.isHost = false;
    target.isHost = true;
    target.ready = true;
    room.lastActivityAt = this.now();
    return room;
  }

  handlePlayerDisconnect(playerId: PlayerId): { room: RoomRecord | null; newHostId: PlayerId | null; wasSpectator: boolean } {
    const code = this.playerToRoom.get(playerId);
    if (!code) return { room: null, newHostId: null, wasSpectator: false };
    const room = this.rooms.get(code);
    if (!room) return { room: null, newHostId: null, wasSpectator: false };

    const spectator = room.spectators.get(playerId);
    if (spectator) {
      spectator.connected = false;
      room.lastActivityAt = this.now();
      return { room, newHostId: null, wasSpectator: true };
    }

    const member = room.members.find((m) => m.id === playerId);
    if (!member) return { room: null, newHostId: null, wasSpectator: false };

    member.connected = false;
    room.lastActivityAt = this.now();

    const newHostId = member.isHost ? this.assignNewHostIfNeeded(room) : null;
    return { room, newHostId, wasSpectator: false };
  }

  handlePlayerReconnect(playerId: PlayerId): RoomRecord | null {
    const code = this.playerToRoom.get(playerId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room) return null;

    const spectator = room.spectators.get(playerId);
    if (spectator) {
      spectator.connected = true;
      room.lastActivityAt = this.now();
      return room;
    }

    const member = room.members.find((m) => m.id === playerId);
    if (!member) return null;

    member.connected = true;
    room.lastActivityAt = this.now();
    return room;
  }

  validateCanStartMatch(hostId: PlayerId): RoomRecord {
    const room = this.requireRoomByPlayer(hostId);
    this.ensureHost(room, hostId);

    if (room.status === 'in_game') {
      throw new TavernaError('GAME_ALREADY_STARTED', 'A partida já está em andamento.');
    }

    const humans = room.members.filter((m) => !m.isBot);
    if (humans.length < 1) {
      throw new TavernaError('INVALID_ACTION', 'É necessário pelo menos 1 jogador humano.');
    }

    if (room.members.length < GAME_CONFIG.players.min) {
      throw new TavernaError(
        'INVALID_ACTION',
        `São necessários pelo menos ${GAME_CONFIG.players.min} participantes para iniciar.`,
      );
    }

    if (room.members.length > GAME_CONFIG.players.max) {
      throw new TavernaError(
        'INVALID_ACTION',
        `O máximo permitido é ${GAME_CONFIG.players.max} participantes.`,
      );
    }

    const unready = room.members.find((m) => !m.isBot && !m.isHost && m.connected && !m.ready);
    if (unready) {
      throw new TavernaError(
        'INVALID_ACTION',
        `Aguardando ${unready.nickname} marcar como pronto.`,
      );
    }

    return room;
  }

  setRoomStatus(code: RoomCode, status: RoomStatus): RoomRecord | undefined {
    const room = this.rooms.get(code);
    if (!room) return undefined;
    room.status = status;
    room.lastActivityAt = this.now();
    return room;
  }

  touchRoom(code: RoomCode): void {
    const room = this.rooms.get(code);
    if (room) room.lastActivityAt = this.now();
  }

  getRoom(code: RoomCode): RoomRecord | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  getRoomByPlayer(playerId: PlayerId): RoomRecord | undefined {
    const code = this.playerToRoom.get(playerId);
    return code ? this.rooms.get(code) : undefined;
  }

  requireRoomByPlayer(playerId: PlayerId): RoomRecord {
    const room = this.getRoomByPlayer(playerId);
    if (!room) {
      throw new TavernaError('NOT_IN_ROOM', 'Você não está em nenhuma sala.');
    }
    return room;
  }

  listPublicRooms(): RoomSummary[] {
    const list: RoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.settings.isPrivate) continue;
      const host = room.members.find((m) => m.isHost) ?? room.members[0];
      list.push({
        code: room.code,
        hostNickname: host?.nickname ?? 'Anfitrião',
        members: room.members.length,
        maxPlayers: room.settings.maxPlayers,
        status: room.status,
        hasPassword: room.settings.hasPassword,
      });
    }
    return list;
  }

  toRoomState(room: RoomRecord): RoomState {
    let connectedSpectators = 0;
    for (const spec of room.spectators.values()) {
      if (spec.connected) connectedSpectators += 1;
    }
    return {
      code: room.code,
      status: room.status,
      settings: { ...room.settings },
      members: room.members.map((m) => ({ ...m })),
      spectators: connectedSpectators,
    };
  }

  /**
   * Remove salas abandonadas (sem humanos conectados há mais que idleMs, ou inativas há mais que idleMs).
   */
  cleanupAbandonedRooms(idleMs: number): RoomCode[] {
    const current = this.now();
    const removed: RoomCode[] = [];

    for (const [code, room] of this.rooms.entries()) {
      const hasConnectedHuman = room.members.some((m) => !m.isBot && m.connected);
      const idleElapsed = current - room.lastActivityAt;

      if ((!hasConnectedHuman && idleElapsed >= idleMs) || idleElapsed >= idleMs * 2) {
        for (const member of room.members) {
          if (!member.isBot) {
            this.playerToRoom.delete(member.id);
          }
        }
        for (const specId of room.spectators.keys()) {
          this.playerToRoom.delete(specId);
        }
        this.rooms.delete(code);
        removed.push(code);
      }
    }

    return removed;
  }

  getActiveRoomCount(): number {
    return this.rooms.size;
  }
}
