import {
  computeReactionDelayMs,
  createBotAgent,
  type BotAgent,
} from '@taverna/bot-engine';
import { GAME_CONFIG, GAME_MODE_CONFIGS } from '@taverna/config';
import type { BotPhraseContext } from '@taverna/game-content';
import {
  createCryptoRng,
  TavernaGameEngine,
  type CommandResult,
  type EngineEvent,
  type EnginePlayerConfig,
} from '@taverna/game-engine';
import type { ServerEventName, ServerPayload } from '@taverna/protocol';
import {
  TavernaError,
  type ActionType,
  type BlockType,
  type CardId,
  type CharacterId,
  type ChatMessage,
  type PlayerId,
  type PrivateGameState,
  type PublicGameState,
  type RandomGenerator,
  type RoomCode,
} from '@taverna/shared';
import { generateId } from '../security/crypto.js';
import type { RoomRecord } from '../rooms/roomManager.js';
import type { MatchPersistenceHooks } from './types.js';

export interface MatchEmitter {
  emitToRoom<K extends ServerEventName>(
    roomCode: RoomCode,
    event: K,
    payload: ServerPayload<K>,
  ): void;
  emitToPlayer<K extends ServerEventName>(
    playerId: PlayerId,
    event: K,
    payload: ServerPayload<K>,
  ): void;
  onMatchFinished(roomCode: RoomCode): void;
}

export interface MatchControllerOptions {
  room: RoomRecord;
  emitter: MatchEmitter;
  disconnectBotTakeoverMs?: number;
  botDelayScale?: number;
  turnTimeoutMsOverride?: number;
  reactionTimeoutMsOverride?: number;
  rng?: RandomGenerator;
  hooks?: MatchPersistenceHooks;
}

export class MatchController {
  readonly roomCode: RoomCode;
  private readonly engine: TavernaGameEngine;
  private readonly emitter: MatchEmitter;
  private readonly rng: RandomGenerator;
  private readonly hooks?: MatchPersistenceHooks;
  private readonly chatEnabled: boolean;
  private readonly mode: RoomRecord['settings']['mode'];
  private readonly turnSeconds: number;
  private readonly reactionSeconds: number;
  private readonly maxDurationMinutes: number;
  private readonly disconnectBotTakeoverMs: number;
  private readonly botDelayScale: number;
  private readonly turnTimeoutMsOverride?: number;
  private readonly reactionTimeoutMsOverride?: number;
  private readonly playerConfigs: EnginePlayerConfig[];

  private readonly permanentBots = new Map<PlayerId, BotAgent>();
  private readonly temporaryTakeoverBots = new Map<PlayerId, BotAgent>();
  private readonly disconnectTimers = new Map<PlayerId, ReturnType<typeof setTimeout>>();
  private readonly botActionTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(options: MatchControllerOptions) {
    const { room, emitter } = options;
    this.roomCode = room.code;
    this.emitter = emitter;
    this.rng = options.rng ?? createCryptoRng();
    this.hooks = options.hooks;
    this.chatEnabled = room.settings.chatEnabled;
    this.mode = room.settings.mode;
    this.turnSeconds = room.settings.turnSeconds;
    this.reactionSeconds = room.settings.reactionSeconds;
    this.maxDurationMinutes = room.settings.maxDurationMinutes;
    const modeCfg = GAME_MODE_CONFIGS[room.settings.mode];
    this.disconnectBotTakeoverMs =
      options.disconnectBotTakeoverMs ?? GAME_CONFIG.timers.disconnectBotTakeoverSeconds * 1000;
    this.botDelayScale =
      options.botDelayScale === undefined
        ? modeCfg.botDelayScale
        : options.botDelayScale <= 0
          ? 0
          : options.botDelayScale * modeCfg.botDelayScale;
    this.turnTimeoutMsOverride = options.turnTimeoutMsOverride;
    this.reactionTimeoutMsOverride = options.reactionTimeoutMsOverride;

    this.playerConfigs = room.members.map((m) => ({
      id: m.id,
      nickname: m.nickname,
      avatar: m.avatar,
      isBot: m.isBot,
      botDifficulty: m.botDifficulty,
      botPersonality: m.botPersonality,
      connected: m.connected,
    }));

    this.engine = new TavernaGameEngine({
      roomCode: room.code,
      players: this.playerConfigs,
      randomEvents: modeCfg.randomEventsForced ? true : room.settings.randomEvents,
      eventIntervalRounds: modeCfg.eventIntervalRounds,
      initialCoins: modeCfg.initialCoins,
      rng: this.rng,
      turnSeconds: room.settings.turnSeconds,
      reactionSeconds: room.settings.reactionSeconds,
      maxDurationMinutes: room.settings.maxDurationMinutes,
    });

    for (const member of room.members) {
      if (member.isBot) {
        this.permanentBots.set(
          member.id,
          createBotAgent({
            id: member.id,
            difficulty: member.botDifficulty ?? room.settings.botDifficulty,
            personality: member.botPersonality ?? 'estrategista',
            rng: this.rng,
          }),
        );
      }
    }
  }

  /** Inicia a partida: emite estados iniciais, arma timers e bots. */
  start(): void {
    if (this.disposed) return;

    void this.hooks?.onMatchStarted?.({
      roomCode: this.roomCode,
      mode: this.mode,
      players: this.playerConfigs,
      startedAt: Date.now(),
    });

    const pub = this.engine.getPublicState();
    if (pub.turnPlayer && pub.turnDeadline) {
      this.emitter.emitToRoom(this.roomCode, 'game:turn-started', {
        stateVersion: pub.stateVersion,
        playerId: pub.turnPlayer,
        deadline: pub.turnDeadline,
      });
    }

    this.broadcastStates();
    this.maybeTriggerGreetingChat();
    this.scheduleMaxDurationTimer();
    this.schedulePhaseTimer();
    this.scheduleBots();
  }

  getPublicState(): PublicGameState {
    return this.engine.getPublicState();
  }

  getPrivateState(playerId: PlayerId): PrivateGameState {
    return this.engine.getPrivateState(playerId);
  }

  isFinished(): boolean {
    return this.engine.getPublicState().phase === 'finished';
  }

  isBotTakeoverActive(playerId: PlayerId): boolean {
    return this.temporaryTakeoverBots.has(playerId);
  }

  /** Ressincroniza estado público + privado exclusivamente para um jogador. */
  syncPlayer(playerId: PlayerId): void {
    const pub = this.engine.getPublicState();
    this.emitter.emitToPlayer(playerId, 'game:public-state', pub);
    const isParticipant = pub.players.some((p) => p.id === playerId);
    if (isParticipant) {
      this.emitter.emitToPlayer(playerId, 'game:private-state', this.engine.getPrivateState(playerId));
    }
  }

  /** Sincroniza APENAS o estado público para um espectador (privacidade estrita). */
  syncSpectator(playerId: PlayerId): void {
    const pub = this.engine.getPublicState();
    this.emitter.emitToPlayer(playerId, 'game:public-state', pub);
  }

  handleAction(
    playerId: PlayerId,
    params: { actionId: string; stateVersion: number; type: ActionType; target?: PlayerId },
  ): CommandResult {
    const result = this.engine.declareAction(
      { playerId, type: params.type, target: params.target },
      { actionId: params.actionId, expectedStateVersion: params.stateVersion },
    );
    if (!result.duplicate) {
      this.afterEngineTransition(result.events);
    }
    return result;
  }

  handleChallenge(
    playerId: PlayerId,
    params: { actionId: string; stateVersion: number },
  ): CommandResult {
    const result = this.engine.submitReaction(
      { kind: 'challenge', playerId },
      { actionId: params.actionId, expectedStateVersion: params.stateVersion },
    );
    if (!result.duplicate) {
      this.afterEngineTransition(result.events);
    }
    return result;
  }

  handleBlock(
    playerId: PlayerId,
    params: {
      actionId: string;
      stateVersion: number;
      type: BlockType;
      claimedCharacter: CharacterId;
    },
  ): CommandResult {
    const result = this.engine.submitReaction(
      {
        kind: 'block',
        playerId,
        blockType: params.type,
        claimedCharacter: params.claimedCharacter,
      },
      { actionId: params.actionId, expectedStateVersion: params.stateVersion },
    );
    if (!result.duplicate) {
      this.afterEngineTransition(result.events);
    }
    return result;
  }

  handlePass(
    playerId: PlayerId,
    params: { actionId: string; stateVersion: number },
  ): CommandResult {
    const result = this.engine.submitReaction(
      { kind: 'pass', playerId },
      { actionId: params.actionId, expectedStateVersion: params.stateVersion },
    );
    if (!result.duplicate) {
      this.afterEngineTransition(result.events);
    }
    return result;
  }

  handleChooseCard(
    playerId: PlayerId,
    params: { actionId: string; stateVersion: number; cardIds: CardId[] },
  ): CommandResult {
    const result = this.engine.chooseCards(playerId, params.cardIds, {
      actionId: params.actionId,
      expectedStateVersion: params.stateVersion,
    });
    if (!result.duplicate) {
      this.afterEngineTransition(result.events);
    }
    return result;
  }

  /**
   * Desconectividade (seção 17):
   * - Marca jogador como desconectado
   * - Mantém temporizador da partida
   * - Após 20s (configurável), bot assume temporariamente
   */
  onHumanDisconnected(playerId: PlayerId): void {
    if (this.disposed || this.isFinished()) return;
    const pub = this.engine.getPublicState();
    if (!pub.players.some((p) => p.id === playerId && !p.isBot)) return;

    this.engine.setPlayerConnected(playerId, false);
    this.emitter.emitToRoom(this.roomCode, 'game:public-state', this.engine.getPublicState());

    this.clearDisconnectTimer(playerId);
    const timer = setTimeout(() => {
      this.disconnectTimers.delete(playerId);
      if (this.disposed || this.isFinished()) return;
      const currentPub = this.engine.getPublicState();
      const player = currentPub.players.find((p) => p.id === playerId);
      if (!player || player.connected || player.eliminated) return;

      this.temporaryTakeoverBots.set(
        playerId,
        createBotAgent({
          id: playerId,
          difficulty: 'normal',
          personality: 'estrategista',
          rng: this.rng,
        }),
      );
      this.scheduleBots();
    }, this.disconnectBotTakeoverMs);
    timer.unref?.();
    this.disconnectTimers.set(playerId, timer);
  }

  /**
   * Reconexão (seção 17):
   * - Cancela takeover pendente ou devolve controle ao humano em ponto seguro
   * - Ressincroniza estado público e privado
   */
  onHumanReconnected(playerId: PlayerId): void {
    if (this.disposed) return;
    const pub = this.engine.getPublicState();
    if (!pub.players.some((p) => p.id === playerId && !p.isBot)) return;

    this.clearDisconnectTimer(playerId);
    this.clearBotTimersForPlayer(playerId);
    this.temporaryTakeoverBots.delete(playerId);

    this.engine.setPlayerConnected(playerId, true);
    this.emitter.emitToRoom(this.roomCode, 'game:public-state', this.engine.getPublicState());
    this.emitter.emitToPlayer(playerId, 'game:private-state', this.engine.getPrivateState(playerId));
  }

  dispose(): void {
    this.disposed = true;
    this.clearPhaseTimer();
    this.clearMaxDurationTimer();
    this.clearAllBotTimers();
    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectTimers.clear();
  }

  private afterEngineTransition(events: EngineEvent[]): void {
    if (this.disposed) return;

    this.clearAllBotTimers();
    this.emitEngineEvents(events);
    this.broadcastStates();
    this.maybeTriggerEventChat(events);

    if (this.isFinished()) {
      this.clearPhaseTimer();
      this.clearMaxDurationTimer();
      this.emitter.onMatchFinished(this.roomCode);
      return;
    }

    this.schedulePhaseTimer();
    this.scheduleBots();
  }

  private emitEngineEvents(events: EngineEvent[]): void {
    const publicState = this.engine.getPublicState();
    for (const event of events) {
      void this.hooks?.onMatchEvent?.({ roomCode: this.roomCode, event, publicState });

      switch (event.kind) {
        case 'turn-started':
          this.emitter.emitToRoom(this.roomCode, 'game:turn-started', {
            stateVersion: event.stateVersion,
            playerId: event.playerId,
            deadline: event.deadline,
          });
          break;
        case 'action-declared':
          this.emitter.emitToRoom(this.roomCode, 'game:action-declared', {
            stateVersion: event.stateVersion,
            actor: event.actor,
            type: event.type,
            target: event.target,
            claimedCharacter: event.claimedCharacter,
          });
          break;
        case 'reaction-window':
          this.emitter.emitToRoom(this.roomCode, 'game:reaction-window', {
            stateVersion: event.stateVersion,
            kind: event.windowKind,
            eligible: event.eligible,
            deadline: event.deadline,
          });
          break;
        case 'challenge-result':
          this.emitter.emitToRoom(this.roomCode, 'game:challenge-result', {
            stateVersion: event.stateVersion,
            challenger: event.challenger,
            challenged: event.challenged,
            truthful: event.truthful,
            revealedCharacter: event.revealedCharacter,
          });
          break;
        case 'block-result':
          this.emitter.emitToRoom(this.roomCode, 'game:block-result', {
            stateVersion: event.stateVersion,
            blocker: event.blocker,
            type: event.blockType,
            succeeded: event.succeeded,
          });
          break;
        case 'card-revealed':
          this.emitter.emitToRoom(this.roomCode, 'game:card-revealed', {
            stateVersion: event.stateVersion,
            playerId: event.playerId,
            character: event.character,
          });
          break;
        case 'player-eliminated':
          this.emitter.emitToRoom(this.roomCode, 'game:player-eliminated', {
            stateVersion: event.stateVersion,
            playerId: event.playerId,
          });
          break;
        case 'event-triggered':
          this.emitter.emitToRoom(this.roomCode, 'game:event-triggered', {
            stateVersion: event.stateVersion,
            eventId: event.eventId,
            name: event.name,
            description: event.description,
          });
          break;
        case 'game-finished':
          this.emitter.emitToRoom(this.roomCode, 'game:finished', {
            stateVersion: event.stateVersion,
            winner: event.winner,
            durationSeconds: event.durationSeconds,
            stats: event.stats,
          });
          void this.hooks?.onMatchFinished?.({
            roomCode: this.roomCode,
            winner: event.winner,
            durationSeconds: event.durationSeconds,
            stats: event.stats,
            players: this.playerConfigs,
            publicState,
          });
          break;
      }
    }
  }

  /**
   * Segregação estrita de privacidade (seções 16 e 19):
   * - game:public-state vai para a sala
   * - game:private-state vai EXCLUSIVAMENTE ao socket do próprio jogador humano
   */
  private broadcastStates(): void {
    const pub = this.engine.getPublicState();
    this.emitter.emitToRoom(this.roomCode, 'game:public-state', pub);

    for (const player of pub.players) {
      if (player.isBot) continue;
      if (!player.connected) continue;
      const priv = this.engine.getPrivateState(player.id);
      this.emitter.emitToPlayer(player.id, 'game:private-state', priv);
    }
  }

  private getActiveBot(playerId: PlayerId): BotAgent | undefined {
    return this.permanentBots.get(playerId) ?? this.temporaryTakeoverBots.get(playerId);
  }

  private computeBotDelay(bot: BotAgent): number {
    if (this.botDelayScale <= 0) return 0;
    const base = computeReactionDelayMs(bot.difficulty, this.rng);
    return Math.max(0, Math.round(base * this.botDelayScale));
  }

  private scheduleBots(): void {
    if (this.disposed || this.isFinished()) return;

    const pub = this.engine.getPublicState();
    const expectedVersion = pub.stateVersion;

    if (pub.phase === 'action_declaration' && pub.turnPlayer) {
      const bot = this.getActiveBot(pub.turnPlayer);
      if (bot) {
        const delay = this.computeBotDelay(bot);
        const key = `${pub.turnPlayer}:action:${expectedVersion}`;
        const timer = setTimeout(() => {
          this.botActionTimers.delete(key);
          this.executeBotAction(bot, expectedVersion);
        }, delay);
        timer.unref?.();
        this.botActionTimers.set(key, timer);
      }
      return;
    }

    if (
      (pub.phase === 'action_challenge_window' ||
        pub.phase === 'block_window' ||
        pub.phase === 'block_challenge_window') &&
      pub.reactionWindow
    ) {
      for (const eligibleId of pub.reactionWindow.eligible) {
        if (pub.reactionWindow.passed.includes(eligibleId)) continue;
        const bot = this.getActiveBot(eligibleId);
        if (!bot) continue;

        const delay = this.computeBotDelay(bot);
        const key = `${eligibleId}:reaction:${expectedVersion}`;
        const timer = setTimeout(() => {
          this.botActionTimers.delete(key);
          this.executeBotReaction(bot, expectedVersion);
        }, delay);
        timer.unref?.();
        this.botActionTimers.set(key, timer);
      }
      return;
    }

    if (pub.phase === 'choose_card') {
      for (const player of pub.players) {
        const bot = this.getActiveBot(player.id);
        if (!bot) continue;
        const priv = this.engine.getPrivateState(player.id);
        if (!priv.pendingChoice) continue;

        const delay = this.computeBotDelay(bot);
        const key = `${player.id}:choose:${expectedVersion}`;
        const timer = setTimeout(() => {
          this.botActionTimers.delete(key);
          this.executeBotChooseCard(bot, expectedVersion);
        }, delay);
        timer.unref?.();
        this.botActionTimers.set(key, timer);
        break;
      }
    }
  }

  private executeBotAction(bot: BotAgent, expectedVersion: number): void {
    if (this.disposed || this.isFinished()) return;
    if (!this.getActiveBot(bot.id)) return;
    const pub = this.engine.getPublicState();
    if (pub.stateVersion !== expectedVersion || pub.phase !== 'action_declaration' || pub.turnPlayer !== bot.id) {
      return;
    }

    const observation = this.engine.getBotObservation(bot.id);
    const intent = bot.decideAction({
      difficulty: bot.difficulty,
      personality: bot.personality,
      observation,
      rng: this.rng,
    });

    try {
      const result = this.engine.declareAction(intent, { expectedStateVersion: expectedVersion });
      if (!result.duplicate) {
        this.afterEngineTransition(result.events);
      }
    } catch (err) {
      if (err instanceof TavernaError && (err.code === 'STALE_STATE' || err.code === 'NOT_YOUR_TURN')) {
        return;
      }
      // Fallback seguro: executa ação padrão válida via timeout
      const fallback = this.engine.handleTimeout();
      this.afterEngineTransition(fallback.events);
    }
  }

  private executeBotReaction(bot: BotAgent, expectedVersion: number): void {
    if (this.disposed || this.isFinished()) return;
    if (!this.getActiveBot(bot.id)) return;
    const pub = this.engine.getPublicState();
    if (pub.stateVersion !== expectedVersion || !pub.reactionWindow) {
      return;
    }
    if (
      !pub.reactionWindow.eligible.includes(bot.id) ||
      pub.reactionWindow.passed.includes(bot.id)
    ) {
      return;
    }

    const observation = this.engine.getBotObservation(bot.id);
    const reaction = bot.decideReaction({
      difficulty: bot.difficulty,
      personality: bot.personality,
      observation,
      rng: this.rng,
    });

    try {
      const result = this.engine.submitReaction(reaction, { expectedStateVersion: expectedVersion });
      if (!result.duplicate) {
        this.afterEngineTransition(result.events);
      }
    } catch (err) {
      if (
        err instanceof TavernaError &&
        (err.code === 'STALE_STATE' || err.code === 'WINDOW_CLOSED' || err.code === 'OUT_OF_ORDER')
      ) {
        return;
      }
      // Fallback seguro: passar
      try {
        const passResult = this.engine.submitReaction({ kind: 'pass', playerId: bot.id });
        if (!passResult.duplicate) {
          this.afterEngineTransition(passResult.events);
        }
      } catch {
        // Janela pode já ter sido fechada por outro participante
      }
    }
  }

  private executeBotChooseCard(bot: BotAgent, expectedVersion: number): void {
    if (this.disposed || this.isFinished()) return;
    if (!this.getActiveBot(bot.id)) return;
    const pub = this.engine.getPublicState();
    if (pub.stateVersion !== expectedVersion || pub.phase !== 'choose_card') return;

    const observation = this.engine.getBotObservation(bot.id);
    const choice = observation.privateState.pendingChoice;
    if (!choice) return;

    const picked = bot.decideCards(
      {
        difficulty: bot.difficulty,
        personality: bot.personality,
        observation,
        rng: this.rng,
      },
      choice.options,
      choice.mustPick,
    );

    try {
      const result = this.engine.chooseCards(bot.id, picked, { expectedStateVersion: expectedVersion });
      if (!result.duplicate) {
        this.afterEngineTransition(result.events);
      }
    } catch (err) {
      if (err instanceof TavernaError && err.code === 'STALE_STATE') return;
      const fallback = this.engine.handleTimeout();
      this.afterEngineTransition(fallback.events);
    }
  }

  private schedulePhaseTimer(): void {
    this.clearPhaseTimer();
    if (this.disposed || this.isFinished()) return;

    const pub = this.engine.getPublicState();
    const expectedVersion = pub.stateVersion;
    const now = Date.now();
    let delayMs: number | null = null;

    if (pub.phase === 'action_declaration') {
      delayMs =
        this.turnTimeoutMsOverride ??
        Math.max(50, (pub.turnDeadline ?? now + this.turnSeconds * 1000) - now);
    } else if (
      pub.phase === 'action_challenge_window' ||
      pub.phase === 'block_window' ||
      pub.phase === 'block_challenge_window'
    ) {
      delayMs =
        this.reactionTimeoutMsOverride ??
        Math.max(50, (pub.reactionWindow?.deadline ?? now + this.reactionSeconds * 1000) - now);
    } else if (pub.phase === 'choose_card') {
      delayMs = this.turnTimeoutMsOverride ?? this.turnSeconds * 1000;
    }

    if (delayMs === null) return;

    this.phaseTimer = setTimeout(() => {
      this.phaseTimer = null;
      if (this.disposed || this.isFinished()) return;
      if (this.engine.stateVersion !== expectedVersion) return;
      const result = this.engine.handleTimeout();
      this.afterEngineTransition(result.events);
    }, delayMs);
    this.phaseTimer.unref?.();
  }

  private scheduleMaxDurationTimer(): void {
    this.clearMaxDurationTimer();
    if (this.disposed || this.maxDurationMinutes <= 0) return;

    const delayMs = this.maxDurationMinutes * 60_000;
    this.maxDurationTimer = setTimeout(() => {
      this.maxDurationTimer = null;
      if (this.disposed || this.isFinished()) return;
      // Ao expirar o limite de duração, força avanço via timeout até o motor concluir
      let guard = 0;
      while (!this.isFinished() && guard < 20) {
        guard += 1;
        const result = this.engine.handleTimeout();
        this.afterEngineTransition(result.events);
      }
    }, delayMs);
    this.maxDurationTimer.unref?.();
  }

  private maybeTriggerGreetingChat(): void {
    if (!this.chatEnabled) return;
    for (const [botId, bot] of this.permanentBots.entries()) {
      this.tryEmitBotChat(botId, bot, 'greeting');
    }
  }

  private maybeTriggerEventChat(events: EngineEvent[]): void {
    if (!this.chatEnabled) return;
    for (const event of events) {
      if (event.kind === 'challenge-result') {
        const challengedBot = this.permanentBots.get(event.challenged);
        const challengerBot = this.permanentBots.get(event.challenger);
        if (!event.truthful) {
          if (challengedBot) this.tryEmitBotChat(event.challenged, challengedBot, 'bluff_caught');
          if (challengerBot) this.tryEmitBotChat(event.challenger, challengerBot, 'challenge_won');
        } else if (challengerBot) {
          this.tryEmitBotChat(event.challenger, challengerBot, 'challenge_lost');
        }
      } else if (event.kind === 'action-declared' && event.target) {
        const targetBot = this.permanentBots.get(event.target);
        if (
          targetBot &&
          (event.type === 'contratar_mercenario' ||
            event.type === 'habilidade_assassina' ||
            event.type === 'habilidade_ladina' ||
            event.type === 'habilidade_barbaro')
        ) {
          this.tryEmitBotChat(event.target, targetBot, 'attacked');
        }
      } else if (event.kind === 'player-eliminated') {
        const bot = this.permanentBots.get(event.playerId);
        if (bot) this.tryEmitBotChat(event.playerId, bot, 'eliminated');
      } else if (event.kind === 'event-triggered') {
        const firstBot = this.permanentBots.entries().next().value;
        if (firstBot) {
          this.tryEmitBotChat(firstBot[0], firstBot[1], 'event');
        }
      } else if (event.kind === 'game-finished') {
        const winnerBot = this.permanentBots.get(event.winner);
        if (winnerBot) this.tryEmitBotChat(event.winner, winnerBot, 'victory');
      }
    }
  }

  private tryEmitBotChat(botId: PlayerId, bot: BotAgent, trigger: BotPhraseContext): void {
    const obs = this.engine.getBotObservation(botId);
    const text = bot.maybeSpeak(trigger, obs, Date.now());
    if (!text) return;

    const player = obs.publicState.players.find((p) => p.id === botId);
    const message: ChatMessage = {
      id: generateId('msg'),
      from: botId,
      nickname: player?.nickname ?? 'Bot',
      text,
      at: Date.now(),
      isBot: true,
    };
    this.emitter.emitToRoom(this.roomCode, 'chat:message', message);
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private clearMaxDurationTimer(): void {
    if (this.maxDurationTimer) {
      clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }
  }

  private clearDisconnectTimer(playerId: PlayerId): void {
    const existing = this.disconnectTimers.get(playerId);
    if (existing) {
      clearTimeout(existing);
      this.disconnectTimers.delete(playerId);
    }
  }

  private clearBotTimersForPlayer(playerId: PlayerId): void {
    for (const [key, timer] of this.botActionTimers.entries()) {
      if (key.startsWith(`${playerId}:`)) {
        clearTimeout(timer);
        this.botActionTimers.delete(key);
      }
    }
  }

  private clearAllBotTimers(): void {
    for (const timer of this.botActionTimers.values()) {
      clearTimeout(timer);
    }
    this.botActionTimers.clear();
  }
}
