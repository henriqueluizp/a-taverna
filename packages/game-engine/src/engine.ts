import {
  CHARACTER_IDS,
  TavernaError,
  type BotObservation,
  type CardId,
  type CardView,
  type CharacterId,
  type HistoryEntry,
  type MatchStats,
  type PendingAction,
  type PlayerActionIntent,
  type PlayerId,
  type PrivateGameState,
  type PublicGameState,
  type PublicPlayer,
  type RandomGenerator,
  type ReactionIntent,
  type ReactionWindow,
  type RoomCode,
  type TavernEventId,
  type TurnPhase,
} from '@taverna/shared';
import { GAME_CONFIG } from '@taverna/config';
import { ACTION_LABELS, CHARACTERS } from '@taverna/game-content';
import { Deck, type DeckCard } from './deck.js';
import { applyTavernEvent, pickRandomTavernEvent } from './events.js';
import { createCryptoRng, nextInt, pickRandom, sampleDistinct } from './rng.js';
import { ACTION_RULES, clampSuspicion, getActionCost, isValidBlockForAction } from './rules.js';
import type {
  CommandOptions,
  CommandResult,
  EngineEvent,
  GameEngine,
  GameEngineOptions,
} from './types.js';

interface HandCard {
  id: CardId;
  character: CharacterId;
  revealed: boolean;
}

interface InternalPlayer {
  id: PlayerId;
  nickname: string;
  avatar: string;
  isBot: boolean;
  botDifficulty?: PublicPlayer['botDifficulty'];
  botPersonality?: PublicPlayer['botPersonality'];
  connected: boolean;
  coins: number;
  luckToken: boolean;
  suspicion: number;
  hand: HandCard[];
  eliminated: boolean;
  protectedFromAssassin: boolean;
  protectorId: PlayerId | null;
  seat: number;
  knowledge: { about: PlayerId; character: CharacterId; at: number }[];
}

type PendingChoiceContinuation =
  | { kind: 'after_action_challenge_truthful' }
  | { kind: 'after_block_challenge_failed_block' }
  | { kind: 'end_turn' };

interface PendingChoiceInternal {
  playerId: PlayerId;
  kind: 'lose_influence' | 'alchemist_return' | 'illusionist_swap';
  options: CardId[];
  mustPick: number;
  eliminatorId?: PlayerId;
  drawnCards?: DeckCard[];
  continuation: PendingChoiceContinuation;
}

interface PendingActionInternal extends PendingAction {
  isActionBluff: boolean;
  isBlockBluff: boolean;
}

export class TavernaGameEngine implements GameEngine {
  private readonly roomCode: RoomCode;
  private readonly randomEventsEnabled: boolean;
  private readonly eventIntervalRounds: number;
  private readonly rng: RandomGenerator;
  private readonly now: () => number;
  private readonly turnSeconds: number;
  private readonly reactionSeconds: number;
  private readonly maxDurationMinutes: number | null;
  private readonly maxTurns: number | null;
  private readonly startedAt: number;

  private readonly deck: Deck;
  private readonly players: InternalPlayer[];
  private readonly playerMap: Map<PlayerId, InternalPlayer>;
  private readonly stats: Record<PlayerId, MatchStats>;
  private readonly processedActionIds = new Set<string>();

  private _stateVersion = 1;
  private phase: TurnPhase = 'action_declaration';
  private round = 1;
  private completedRounds = 0;
  private turnCount = 0;
  private turnPlayerId: PlayerId | null = null;
  private turnDeadline: number | null = null;
  private pendingAction: PendingActionInternal | null = null;
  private reactionWindow: ReactionWindow | null = null;
  private pendingChoice: PendingChoiceInternal | null = null;
  private activeEvent: TavernEventId | null = null;
  private history: HistoryEntry[] = [];
  private historySeq = 0;
  private winnerId: PlayerId | null = null;

  constructor(options: GameEngineOptions) {
    const count = options.players.length;
    if (count < GAME_CONFIG.players.min || count > GAME_CONFIG.players.max) {
      throw new TavernaError(
        'INVALID_PAYLOAD',
        `A partida requer entre ${GAME_CONFIG.players.min} e ${GAME_CONFIG.players.max} participantes (recebido: ${count}).`,
      );
    }

    const seenIds = new Set<string>();
    for (const p of options.players) {
      if (!p.id || seenIds.has(p.id)) {
        throw new TavernaError('INVALID_PAYLOAD', `ID de jogador inválido ou duplicado: ${p.id}`);
      }
      seenIds.add(p.id);
    }

    this.roomCode = options.roomCode;
    this.randomEventsEnabled = options.randomEvents ?? true;
    this.eventIntervalRounds = Math.max(
      1,
      Math.floor(options.eventIntervalRounds ?? GAME_CONFIG.events.everyRounds),
    );
    const initialCoins = Math.max(0, Math.floor(options.initialCoins ?? GAME_CONFIG.start.coins));
    this.rng = options.rng ?? createCryptoRng();
    this.now = options.now ?? (() => Date.now());
    this.turnSeconds = options.turnSeconds ?? GAME_CONFIG.timers.turnSeconds;
    this.reactionSeconds = options.reactionSeconds ?? GAME_CONFIG.timers.reactionSeconds;
    this.maxDurationMinutes = options.maxDurationMinutes ?? null;
    this.maxTurns = options.maxTurns ?? null;
    this.startedAt = this.now();

    this.deck = new Deck(count, this.rng);
    this.players = [];
    this.playerMap = new Map();
    this.stats = {};

    for (let seat = 0; seat < options.players.length; seat++) {
      const cfg = options.players[seat]!;
      const dealt = this.deck.drawMany(GAME_CONFIG.start.cards);
      if (dealt.length !== GAME_CONFIG.start.cards) {
        throw new TavernaError('INTERNAL', 'Baralho insuficiente para distribuição inicial.');
      }

      const internal: InternalPlayer = {
        id: cfg.id,
        nickname: cfg.nickname,
        avatar: cfg.avatar,
        isBot: cfg.isBot,
        botDifficulty: cfg.botDifficulty,
        botPersonality: cfg.botPersonality,
        connected: cfg.connected ?? true,
        coins: initialCoins,
        luckToken: GAME_CONFIG.start.luckTokens > 0,
        suspicion: GAME_CONFIG.start.suspicion,
        hand: dealt.map((c) => ({ id: c.id, character: c.character, revealed: false })),
        eliminated: false,
        protectedFromAssassin: false,
        protectorId: null,
        seat,
        knowledge: [],
      };

      this.players.push(internal);
      this.playerMap.set(internal.id, internal);
      this.stats[internal.id] = {
        bluffs: 0,
        bluffsSucceeded: 0,
        challengesCorrect: 0,
        challengesWrong: 0,
        goldEarned: 0,
        eliminations: 0,
      };
    }

    const firstPlayer = this.players[0]!;
    this.turnPlayerId = firstPlayer.id;
    this.turnDeadline = this.now() + this.turnSeconds * 1000;
    this.addHistory('game_started', `Partida iniciada com ${count} aventureiros na taverna.`);
  }

  get stateVersion(): number {
    return this._stateVersion;
  }

  getCompletedRounds(): number {
    return this.completedRounds;
  }

  getTurnCount(): number {
    return this.turnCount;
  }

  setPlayerConnected(playerId: PlayerId, connected: boolean): void {
    const player = this.playerMap.get(playerId);
    if (!player) {
      throw new TavernaError('INVALID_PAYLOAD', `Jogador não encontrado: ${playerId}`);
    }
    player.connected = connected;
  }

  getPublicState(): PublicGameState {
    return {
      roomCode: this.roomCode,
      stateVersion: this._stateVersion,
      phase: this.phase,
      round: this.round,
      turnPlayer: this.turnPlayerId,
      players: this.players.map((p) => this.toPublicPlayer(p)),
      pendingAction: this.pendingAction
        ? {
            actor: this.pendingAction.actor,
            type: this.pendingAction.type,
            ...(this.pendingAction.target !== undefined ? { target: this.pendingAction.target } : {}),
            ...(this.pendingAction.claimedCharacter !== undefined
              ? { claimedCharacter: this.pendingAction.claimedCharacter }
              : {}),
            ...(this.pendingAction.block !== undefined ? { block: { ...this.pendingAction.block } } : {}),
          }
        : null,
      reactionWindow: this.reactionWindow
        ? {
            kind: this.reactionWindow.kind,
            eligible: [...this.reactionWindow.eligible],
            passed: [...this.reactionWindow.passed],
            deadline: this.reactionWindow.deadline,
          }
        : null,
      deckCount: this.deck.size,
      activeEvent: this.activeEvent,
      history: this.history.map((h) => ({ ...h })),
      winner: this.winnerId,
      turnDeadline: this.turnDeadline,
    };
  }

  getPrivateState(playerId: PlayerId): PrivateGameState {
    const player = this.requirePlayer(playerId);

    const hand: CardView[] = player.hand.map((c) => ({
      id: c.id,
      character: c.character,
      revealed: c.revealed,
    }));

    // Durante escolha do Alquimista, inclui as cartas temporariamente compradas para o próprio dono ver.
    if (
      this.pendingChoice &&
      this.pendingChoice.kind === 'alchemist_return' &&
      this.pendingChoice.playerId === playerId &&
      this.pendingChoice.drawnCards
    ) {
      for (const drawn of this.pendingChoice.drawnCards) {
        hand.push({
          id: drawn.id,
          character: drawn.character,
          revealed: false,
        });
      }
    }

    const pendingChoice =
      this.pendingChoice && this.pendingChoice.playerId === playerId
        ? {
            kind: this.pendingChoice.kind,
            options: [...this.pendingChoice.options],
            mustPick: this.pendingChoice.mustPick,
          }
        : null;

    return {
      playerId,
      stateVersion: this._stateVersion,
      hand,
      knowledge: player.knowledge.map((k) => ({ ...k })),
      pendingChoice,
    };
  }

  getBotObservation(playerId: PlayerId): BotObservation {
    return {
      selfId: playerId,
      publicState: this.getPublicState(),
      privateState: this.getPrivateState(playerId),
    };
  }

  getMatchStats(): Record<PlayerId, MatchStats> {
    const copy: Record<PlayerId, MatchStats> = {};
    for (const [id, st] of Object.entries(this.stats)) {
      copy[id] = { ...st };
    }
    return copy;
  }

  declareAction(intent: PlayerActionIntent, options?: CommandOptions): CommandResult {
    const dup = this.checkIdempotencyAndVersion(options);
    if (dup) return dup;

    if (this.phase === 'finished') {
      throw new TavernaError('OUT_OF_ORDER', 'A partida já foi encerrada.');
    }
    if (this.phase !== 'action_declaration') {
      throw new TavernaError('OUT_OF_ORDER', `Não é possível declarar ação na fase ${this.phase}.`);
    }

    const actor = this.requirePlayer(intent.playerId);
    if (actor.eliminated) {
      throw new TavernaError('FORBIDDEN', 'Jogadores eliminados não podem agir.');
    }
    if (this.turnPlayerId !== actor.id) {
      throw new TavernaError('NOT_YOUR_TURN', 'Não é o seu turno.');
    }

    // Obrigatoriedade de contratar mercenário com 10+ moedas
    if (
      actor.coins >= GAME_CONFIG.mercenaryMandatoryCoins &&
      intent.type !== 'contratar_mercenario'
    ) {
      throw new TavernaError(
        'MUST_HIRE_MERCENARY',
        `Com ${GAME_CONFIG.mercenaryMandatoryCoins} ou mais moedas, você deve contratar um mercenário.`,
      );
    }

    // Restrição de evento: Noite de tempestade bloqueia Comprar informação
    if (intent.type === 'comprar_informacao' && this.activeEvent === 'noite_tempestade') {
      throw new TavernaError(
        'INVALID_ACTION',
        'Comprar informação está indisponível durante a Noite de tempestade.',
      );
    }

    // Ficha de sorte obrigatória para Apostar a sorte
    if (intent.type === 'apostar_sorte' && !actor.luckToken) {
      throw new TavernaError('INVALID_ACTION', 'Você não possui ficha de sorte disponível.');
    }

    const rule = ACTION_RULES[intent.type];
    let targetPlayer: InternalPlayer | undefined;
    if (rule.requiresTarget) {
      if (!intent.target) {
        throw new TavernaError('INVALID_TARGET', 'Esta ação exige um jogador alvo.');
      }
      if (intent.target === actor.id) {
        throw new TavernaError('INVALID_TARGET', 'Você não pode escolher a si mesmo como alvo.');
      }
      targetPlayer = this.playerMap.get(intent.target);
      if (!targetPlayer || targetPlayer.eliminated) {
        throw new TavernaError('INVALID_TARGET', 'Alvo inválido ou já eliminado.');
      }
    } else if (intent.target !== undefined) {
      throw new TavernaError('INVALID_TARGET', 'Esta ação não aceita um alvo.');
    }

    const cost = getActionCost(intent.type, this.activeEvent);
    if (actor.coins < cost) {
      throw new TavernaError(
        'INSUFFICIENT_COINS',
        `Moedas insuficientes: necessário ${cost}, disponível ${actor.coins}.`,
      );
    }

    // Estado válido — iniciar mutação
    const events: EngineEvent[] = [];
    this.bumpVersion(options);

    // Reservar/descontar custo na declaração (D-03)
    if (cost > 0) {
      actor.coins -= cost;
    }
    if (intent.type === 'apostar_sorte') {
      actor.luckToken = false;
    }

    const isActionBluff =
      rule.claimedCharacter !== undefined && !this.hasActiveCard(actor, rule.claimedCharacter);
    if (isActionBluff) {
      this.stats[actor.id]!.bluffs += 1;
    }

    this.pendingAction = {
      actor: actor.id,
      type: intent.type,
      ...(targetPlayer ? { target: targetPlayer.id } : {}),
      ...(rule.claimedCharacter ? { claimedCharacter: rule.claimedCharacter } : {}),
      isActionBluff,
      isBlockBluff: false,
    };

    const actionText = targetPlayer
      ? `${actor.nickname} declarou ${ACTION_LABELS[intent.type]} contra ${targetPlayer.nickname}.`
      : `${actor.nickname} declarou ${ACTION_LABELS[intent.type]}.`;
    this.addHistory('action_declared', actionText);
    events.push({
      kind: 'action-declared',
      stateVersion: this._stateVersion,
      actor: actor.id,
      type: intent.type,
      ...(targetPlayer ? { target: targetPlayer.id } : {}),
      ...(rule.claimedCharacter ? { claimedCharacter: rule.claimedCharacter } : {}),
    });

    if (rule.challengeable) {
      this.openReactionWindow(
        'action_challenge_window',
        'challenge_action',
        this.getActivePlayerIdsExcept(actor.id),
        events,
      );
    } else if (rule.blockableBy.length > 0) {
      const eligible = rule.blockTargetOnly
        ? targetPlayer
          ? [targetPlayer.id]
          : []
        : this.getActivePlayerIdsExcept(actor.id);
      if (eligible.length > 0) {
        this.openReactionWindow('block_window', 'block', eligible, events);
      } else {
        this.resolvePendingAction(events);
      }
    } else {
      this.resolvePendingAction(events);
    }

    return { ok: true, stateVersion: this._stateVersion, duplicate: false, events };
  }

  submitReaction(intent: ReactionIntent, options?: CommandOptions): CommandResult {
    const dup = this.checkIdempotencyAndVersion(options);
    if (dup) return dup;

    if (this.phase === 'finished') {
      throw new TavernaError('OUT_OF_ORDER', 'A partida já foi encerrada.');
    }

    if (
      this.phase !== 'action_challenge_window' &&
      this.phase !== 'block_window' &&
      this.phase !== 'block_challenge_window'
    ) {
      throw new TavernaError('WINDOW_CLOSED', 'Não há janela de reação aberta no momento.');
    }

    const window = this.reactionWindow;
    const pending = this.pendingAction;
    if (!window || !pending) {
      throw new TavernaError('INTERNAL', 'Estado inconsistente de janela de reação.');
    }

    const player = this.requirePlayer(intent.playerId);
    if (player.eliminated) {
      throw new TavernaError('FORBIDDEN', 'Jogadores eliminados não podem reagir.');
    }
    if (!window.eligible.includes(player.id)) {
      throw new TavernaError('FORBIDDEN', 'Você não é elegível para reagir nesta janela.');
    }
    if (window.passed.includes(player.id)) {
      throw new TavernaError('DUPLICATE_ACTION', 'Você já passou nesta janela de reação.');
    }

    // Validação específica por tipo de reação e fase
    if (intent.kind === 'challenge') {
      if (
        this.phase !== 'action_challenge_window' &&
        this.phase !== 'block_challenge_window'
      ) {
        throw new TavernaError('INVALID_ACTION', 'Não é possível desafiar nesta janela.');
      }
    } else if (intent.kind === 'block') {
      if (this.phase !== 'block_window') {
        throw new TavernaError('INVALID_ACTION', 'Não é possível bloquear nesta janela.');
      }
      if (!isValidBlockForAction(pending.type, intent.blockType, intent.claimedCharacter)) {
        throw new TavernaError(
          'INVALID_ACTION',
          `Bloqueio inválido (${intent.blockType} com ${intent.claimedCharacter}) para ${pending.type}.`,
        );
      }
    }

    const events: EngineEvent[] = [];
    this.bumpVersion(options);

    if (intent.kind === 'pass') {
      window.passed.push(player.id);
      if (window.passed.length >= window.eligible.length) {
        this.closeReactionWindowByAllPassed(events);
      }
      return { ok: true, stateVersion: this._stateVersion, duplicate: false, events };
    }

    if (intent.kind === 'challenge') {
      this.reactionWindow = null;
      if (this.phase === 'action_challenge_window') {
        this.resolveActionChallenge(player, events);
      } else {
        this.resolveBlockChallenge(player, events);
      }
      return { ok: true, stateVersion: this._stateVersion, duplicate: false, events };
    }

    // intent.kind === 'block'
    this.reactionWindow = null;
    const isBlockBluff = !this.hasActiveCard(player, intent.claimedCharacter);
    if (isBlockBluff) {
      this.stats[player.id]!.bluffs += 1;
    }
    pending.block = {
      by: player.id,
      type: intent.blockType,
      claimedCharacter: intent.claimedCharacter,
    };
    pending.isBlockBluff = isBlockBluff;

    const charDef = CHARACTERS[intent.claimedCharacter];
    this.addHistory(
      'block_declared',
      `${player.nickname} declarou bloqueio como ${charDef.name} (${charDef.title}).`,
    );

    this.openReactionWindow(
      'block_challenge_window',
      'challenge_block',
      this.getActivePlayerIdsExcept(player.id),
      events,
    );

    return { ok: true, stateVersion: this._stateVersion, duplicate: false, events };
  }

  chooseCards(playerId: PlayerId, cardIds: CardId[], options?: CommandOptions): CommandResult {
    const dup = this.checkIdempotencyAndVersion(options);
    if (dup) return dup;

    if (this.phase !== 'choose_card' || !this.pendingChoice) {
      throw new TavernaError('OUT_OF_ORDER', 'Não há escolha de carta pendente.');
    }

    const choice = this.pendingChoice;
    if (choice.playerId !== playerId) {
      throw new TavernaError('FORBIDDEN', 'Esta escolha de carta pertence a outro jogador.');
    }

    if (cardIds.length !== choice.mustPick) {
      throw new TavernaError(
        'INVALID_ACTION',
        `Você deve escolher exatamente ${choice.mustPick} carta(s).`,
      );
    }

    const uniqueIds = new Set(cardIds);
    if (uniqueIds.size !== cardIds.length) {
      throw new TavernaError('INVALID_ACTION', 'Não é permitido escolher a mesma carta duas vezes.');
    }

    for (const id of cardIds) {
      if (!choice.options.includes(id)) {
        throw new TavernaError('INVALID_ACTION', `Carta inválida para esta escolha: ${id}`);
      }
    }

    const events: EngineEvent[] = [];
    this.bumpVersion(options);
    const player = this.requirePlayer(playerId);

    if (choice.kind === 'lose_influence') {
      const cardId = cardIds[0]!;
      this.pendingChoice = null;
      this.revealPlayerCard(player, cardId, choice.eliminatorId, events);
      this.runContinuation(choice.continuation, events);
      return { ok: true, stateVersion: this._stateVersion, duplicate: false, events };
    }

    if (choice.kind === 'alchemist_return') {
      const drawn = choice.drawnCards ?? [];
      this.pendingChoice = null;

      const revealedCards = player.hand.filter((c) => c.revealed);
      const activePool: DeckCard[] = [
        ...player.hand
          .filter((c) => !c.revealed)
          .map((c) => ({ id: c.id, character: c.character })),
        ...drawn,
      ];

      const returned: DeckCard[] = [];
      const kept: HandCard[] = [];
      for (const card of activePool) {
        if (uniqueIds.has(card.id)) {
          returned.push(card);
        } else {
          kept.push({ id: card.id, character: card.character, revealed: false });
        }
      }

      player.hand = [...revealedCards, ...kept];
      this.deck.returnAndShuffle(returned);

      this.addHistory(
        'alchemist_resolved',
        `${player.nickname} reorganizou sua mão com o Alquimista e devolveu ${returned.length} carta(s) ao baralho.`,
      );
      this.runContinuation(choice.continuation, events);
      return { ok: true, stateVersion: this._stateVersion, duplicate: false, events };
    }

    // choice.kind === 'illusionist_swap'
    const chosenCardId = cardIds[0]!;
    this.pendingChoice = null;
    const pending = this.pendingAction;
    if (pending?.target) {
      const target = this.playerMap.get(pending.target);
      if (target && !target.eliminated) {
        this.executeIllusionistSwap(player, target, chosenCardId);
      }
    }
    this.runContinuation(choice.continuation, events);
    return { ok: true, stateVersion: this._stateVersion, duplicate: false, events };
  }

  handleTimeout(): CommandResult {
    if (this.phase === 'finished') {
      return { ok: true, stateVersion: this._stateVersion, duplicate: false, events: [] };
    }

    if (this.phase === 'action_declaration' && this.turnPlayerId) {
      const actor = this.requirePlayer(this.turnPlayerId);
      if (actor.coins >= GAME_CONFIG.mercenaryMandatoryCoins) {
        const targets = this.getActivePlayerIdsExcept(actor.id);
        const target = pickRandom(targets, this.rng);
        return this.declareAction({
          playerId: actor.id,
          type: 'contratar_mercenario',
          target,
        });
      }
      return this.declareAction({
        playerId: actor.id,
        type: 'trabalhar',
      });
    }

    if (
      (this.phase === 'action_challenge_window' ||
        this.phase === 'block_window' ||
        this.phase === 'block_challenge_window') &&
      this.reactionWindow
    ) {
      const events: EngineEvent[] = [];
      this._stateVersion += 1;
      for (const id of this.reactionWindow.eligible) {
        if (!this.reactionWindow.passed.includes(id)) {
          this.reactionWindow.passed.push(id);
        }
      }
      this.closeReactionWindowByAllPassed(events);
      return { ok: true, stateVersion: this._stateVersion, duplicate: false, events };
    }

    if (this.phase === 'choose_card' && this.pendingChoice) {
      const picked = sampleDistinct(
        this.pendingChoice.options,
        this.pendingChoice.mustPick,
        this.rng,
      );
      return this.chooseCards(this.pendingChoice.playerId, picked);
    }

    return { ok: true, stateVersion: this._stateVersion, duplicate: false, events: [] };
  }

  assertInvariants(): void {
    const seenCardIds = new Set<CardId>();
    const countsByCharacter: Record<CharacterId, number> = {
      mercador: 0,
      ladina: 0,
      guardiao: 0,
      assassina: 0,
      alquimista: 0,
      oraculo: 0,
      barbaro: 0,
      ilusionista: 0,
    };

    const recordCard = (id: CardId, character: CharacterId) => {
      if (seenCardIds.has(id)) {
        throw new Error(`Invariante violada: carta duplicada ${id}`);
      }
      seenCardIds.add(id);
      countsByCharacter[character] += 1;
    };

    for (const card of this.deck.inspectCardsForInvariant()) {
      recordCard(card.id, card.character);
    }

    if (this.pendingChoice?.drawnCards) {
      for (const card of this.pendingChoice.drawnCards) {
        recordCard(card.id, card.character);
      }
    }

    for (const player of this.players) {
      if (player.coins < 0) {
        throw new Error(`Invariante violada: ${player.id} tem saldo negativo (${player.coins}).`);
      }
      if (player.suspicion < GAME_CONFIG.suspicion.min || player.suspicion > GAME_CONFIG.suspicion.max) {
        throw new Error(`Invariante violada: suspeita fora do limite em ${player.id} (${player.suspicion}).`);
      }
      let activeCount = 0;
      for (const card of player.hand) {
        recordCard(card.id, card.character);
        if (!card.revealed) activeCount += 1;
      }
      if (player.eliminated !== (activeCount === 0)) {
        throw new Error(
          `Invariante violada: estado eliminated de ${player.id} (${player.eliminated}) diverge de influências ativas (${activeCount}).`,
        );
      }
    }

    if (seenCardIds.size !== this.deck.totalCreated) {
      throw new Error(
        `Invariante violada: conservação de cartas falhou (${seenCardIds.size} !== ${this.deck.totalCreated}).`,
      );
    }

    for (const charId of CHARACTER_IDS) {
      if (countsByCharacter[charId] !== this.deck.copiesEach) {
        throw new Error(
          `Invariante violada: cópias de ${charId} = ${countsByCharacter[charId]} (esperado ${this.deck.copiesEach}).`,
        );
      }
    }
  }

  // ===== Fluxo interno da máquina de estados =====

  private checkIdempotencyAndVersion(options?: CommandOptions): CommandResult | null {
    if (options?.actionId && this.processedActionIds.has(options.actionId)) {
      return {
        ok: true,
        stateVersion: this._stateVersion,
        duplicate: true,
        events: [],
      };
    }
    if (
      options?.expectedStateVersion !== undefined &&
      options.expectedStateVersion !== this._stateVersion
    ) {
      throw new TavernaError(
        'STALE_STATE',
        `Versão de estado desatualizada: esperado ${options.expectedStateVersion}, atual ${this._stateVersion}.`,
      );
    }
    return null;
  }

  private bumpVersion(options?: CommandOptions): void {
    this._stateVersion += 1;
    if (options?.actionId) {
      this.processedActionIds.add(options.actionId);
    }
  }

  private openReactionWindow(
    phase: 'action_challenge_window' | 'block_window' | 'block_challenge_window',
    kind: ReactionWindow['kind'],
    eligible: PlayerId[],
    events: EngineEvent[],
  ): void {
    const deadline = this.now() + this.reactionSeconds * 1000;
    this.phase = phase;
    this.reactionWindow = {
      kind,
      eligible,
      passed: [],
      deadline,
    };
    events.push({
      kind: 'reaction-window',
      stateVersion: this._stateVersion,
      windowKind: kind,
      eligible: [...eligible],
      deadline,
    });
  }

  private closeReactionWindowByAllPassed(events: EngineEvent[]): void {
    const prevPhase = this.phase;
    this.reactionWindow = null;
    const pending = this.pendingAction;
    if (!pending) return;

    if (prevPhase === 'action_challenge_window') {
      if (pending.isActionBluff) {
        this.stats[pending.actor]!.bluffsSucceeded += 1;
      }
      this.proceedAfterActionChallengePassed(events);
      return;
    }

    if (prevPhase === 'block_window') {
      this.resolvePendingAction(events);
      return;
    }

    if (prevPhase === 'block_challenge_window' && pending.block) {
      if (pending.isBlockBluff) {
        this.stats[pending.block.by]!.bluffsSucceeded += 1;
      }
      this.phase = 'block_resolution';
      const blocker = this.requirePlayer(pending.block.by);
      this.addHistory('block_succeeded', `Bloqueio de ${blocker.nickname} foi aceito. Ação cancelada.`);
      events.push({
        kind: 'block-result',
        stateVersion: this._stateVersion,
        blocker: blocker.id,
        blockType: pending.block.type,
        succeeded: true,
      });
      this.finishTurn(events);
    }
  }

  private resolveActionChallenge(challenger: InternalPlayer, events: EngineEvent[]): void {
    const pending = this.pendingAction;
    if (!pending || !pending.claimedCharacter) return;

    this.phase = 'challenge_resolution';
    const actor = this.requirePlayer(pending.actor);
    const claimed = pending.claimedCharacter;
    const matchedCard = actor.hand.find((c) => !c.revealed && c.character === claimed);

    if (matchedCard) {
      // Declarante possuía a carta: comprova, devolve ao baralho, compra substituta; desafiante perde influência
      this.stats[challenger.id]!.challengesWrong += 1;
      actor.suspicion = clampSuspicion(actor.suspicion + GAME_CONFIG.suspicion.proven);
      challenger.suspicion = clampSuspicion(
        challenger.suspicion + GAME_CONFIG.suspicion.wrongChallenge,
      );

      this.replaceProvenCard(actor, matchedCard);

      const charDef = CHARACTERS[claimed];
      this.addHistory(
        'challenge_lost',
        `${challenger.nickname} desafiou ${actor.nickname}, mas ${actor.nickname} comprovou ${charDef.name} (${charDef.title})!`,
      );
      events.push({
        kind: 'challenge-result',
        stateVersion: this._stateVersion,
        challenger: challenger.id,
        challenged: actor.id,
        truthful: true,
        revealedCharacter: claimed,
      });

      this.requestInfluenceLoss(
        challenger,
        actor.id,
        { kind: 'after_action_challenge_truthful' },
        events,
      );
    } else {
      // Blefe descoberto: declarante perde influência, ação cancelada, desafiante ganha 1 moeda
      this.stats[challenger.id]!.challengesCorrect += 1;
      challenger.coins += GAME_CONFIG.rewards.desafioVencido;
      this.stats[challenger.id]!.goldEarned += GAME_CONFIG.rewards.desafioVencido;
      actor.suspicion = clampSuspicion(actor.suspicion + GAME_CONFIG.suspicion.bluffCaught);

      this.addHistory(
        'challenge_won',
        `${challenger.nickname} desmascarou o blefe de ${actor.nickname} e recebeu ${GAME_CONFIG.rewards.desafioVencido} moeda!`,
      );
      events.push({
        kind: 'challenge-result',
        stateVersion: this._stateVersion,
        challenger: challenger.id,
        challenged: actor.id,
        truthful: false,
      });

      this.requestInfluenceLoss(actor, challenger.id, { kind: 'end_turn' }, events);
    }
  }

  private resolveBlockChallenge(challenger: InternalPlayer, events: EngineEvent[]): void {
    const pending = this.pendingAction;
    if (!pending?.block) return;

    this.phase = 'block_resolution';
    const blocker = this.requirePlayer(pending.block.by);
    const claimed = pending.block.claimedCharacter;
    const blockType = pending.block.type;
    const matchedCard = blocker.hand.find((c) => !c.revealed && c.character === claimed);

    if (matchedCard) {
      // Bloqueio verdadeiro: bloqueador comprova, ação cancelada, desafiante perde influência
      this.stats[challenger.id]!.challengesWrong += 1;
      blocker.suspicion = clampSuspicion(blocker.suspicion + GAME_CONFIG.suspicion.proven);
      challenger.suspicion = clampSuspicion(
        challenger.suspicion + GAME_CONFIG.suspicion.wrongChallenge,
      );

      this.replaceProvenCard(blocker, matchedCard);

      const charDef = CHARACTERS[claimed];
      this.addHistory(
        'block_challenge_lost',
        `${challenger.nickname} desafiou o bloqueio de ${blocker.nickname}, mas ${blocker.nickname} comprovou ${charDef.name}!`,
      );
      events.push({
        kind: 'challenge-result',
        stateVersion: this._stateVersion,
        challenger: challenger.id,
        challenged: blocker.id,
        truthful: true,
        revealedCharacter: claimed,
      });
      events.push({
        kind: 'block-result',
        stateVersion: this._stateVersion,
        blocker: blocker.id,
        blockType,
        succeeded: true,
      });

      this.requestInfluenceLoss(challenger, blocker.id, { kind: 'end_turn' }, events);
    } else {
      // Bloqueio era blefe: bloqueador perde influência, desafiante ganha 1 moeda, ação original continua
      this.stats[challenger.id]!.challengesCorrect += 1;
      challenger.coins += GAME_CONFIG.rewards.desafioVencido;
      this.stats[challenger.id]!.goldEarned += GAME_CONFIG.rewards.desafioVencido;
      blocker.suspicion = clampSuspicion(blocker.suspicion + GAME_CONFIG.suspicion.bluffCaught);

      this.addHistory(
        'block_challenge_won',
        `${challenger.nickname} desmascarou o bloqueio falso de ${blocker.nickname} e recebeu ${GAME_CONFIG.rewards.desafioVencido} moeda!`,
      );
      events.push({
        kind: 'challenge-result',
        stateVersion: this._stateVersion,
        challenger: challenger.id,
        challenged: blocker.id,
        truthful: false,
      });
      events.push({
        kind: 'block-result',
        stateVersion: this._stateVersion,
        blocker: blocker.id,
        blockType,
        succeeded: false,
      });

      this.requestInfluenceLoss(
        blocker,
        challenger.id,
        { kind: 'after_block_challenge_failed_block' },
        events,
      );
    }
  }

  private proceedAfterActionChallengePassed(events: EngineEvent[]): void {
    const pending = this.pendingAction;
    if (!pending) {
      this.finishTurn(events);
      return;
    }

    const rule = ACTION_RULES[pending.type];
    const target = pending.target ? this.playerMap.get(pending.target) : undefined;

    // D-04: se alvo já foi eliminado durante resolução de desafio, encerra sem efeito adicional
    if (rule.requiresTarget && (!target || target.eliminated)) {
      this.addHistory(
        'action_cancelled',
        `Ação ${ACTION_LABELS[pending.type]} encerrada pois o alvo já foi eliminado.`,
      );
      this.finishTurn(events);
      return;
    }

    // D-01: proteção ativa do Guardião consome-se automaticamente contra ataque da Assassina
    if (pending.type === 'habilidade_assassina' && target && target.protectedFromAssassin) {
      target.protectedFromAssassin = false;
      target.protectorId = null;
      this.addHistory(
        'guardian_protection_triggered',
        `A proteção do Guardião absorveu o ataque da Assassina contra ${target.nickname}!`,
      );
      this.finishTurn(events);
      return;
    }

    if (rule.blockableBy.length > 0) {
      const eligible = rule.blockTargetOnly
        ? target
          ? [target.id]
          : []
        : this.getActivePlayerIdsExcept(pending.actor);

      if (eligible.length > 0) {
        this.openReactionWindow('block_window', 'block', eligible, events);
        return;
      }
    }

    this.resolvePendingAction(events);
  }

  private resolvePendingAction(events: EngineEvent[]): void {
    const pending = this.pendingAction;
    if (!pending) {
      this.finishTurn(events);
      return;
    }

    this.phase = 'action_resolution';
    const actor = this.requirePlayer(pending.actor);
    const target = pending.target ? this.playerMap.get(pending.target) : undefined;

    switch (pending.type) {
      case 'trabalhar': {
        const gain =
          this.activeEvent === 'festival_medieval'
            ? GAME_CONFIG.rewards.festivalTrabalhar
            : GAME_CONFIG.rewards.trabalhar;
        actor.coins += gain;
        this.stats[actor.id]!.goldEarned += gain;
        this.addHistory('action_resolved', `${actor.nickname} trabalhou e recebeu ${gain} moeda(s).`);
        this.finishTurn(events);
        return;
      }

      case 'explorar': {
        const gain = GAME_CONFIG.rewards.explorar;
        actor.coins += gain;
        this.stats[actor.id]!.goldEarned += gain;
        this.addHistory('action_resolved', `${actor.nickname} explorou e recebeu ${gain} moedas.`);
        this.finishTurn(events);
        return;
      }

      case 'contratar_mercenario': {
        if (!target || target.eliminated) {
          this.finishTurn(events);
          return;
        }
        this.addHistory(
          'action_resolved',
          `${actor.nickname} contratou um mercenário contra ${target.nickname}.`,
        );
        this.requestInfluenceLoss(target, actor.id, { kind: 'end_turn' }, events);
        return;
      }

      case 'comprar_informacao': {
        if (target && !target.eliminated) {
          const activeCards = target.hand.filter((c) => !c.revealed);
          if (activeCards.length > 0) {
            const seen = pickRandom(activeCards, this.rng);
            actor.knowledge.push({
              about: target.id,
              character: seen.character,
              at: this.now(),
            });
          }
          this.addHistory(
            'action_resolved',
            `${actor.nickname} comprou informação secreta sobre ${target.nickname}.`,
          );
        }
        this.finishTurn(events);
        return;
      }

      case 'apostar_sorte': {
        const delta = this.rollLuckOutcome();
        const prevCoins = actor.coins;
        actor.coins = Math.max(0, actor.coins + delta);
        const actualDiff = actor.coins - prevCoins;
        if (actualDiff > 0) {
          this.stats[actor.id]!.goldEarned += actualDiff;
        }
        const desc =
          delta >= 0
            ? `ganhou ${delta} moeda(s)`
            : `perdeu ${Math.abs(actualDiff)} moeda(s)`;
        this.addHistory('action_resolved', `${actor.nickname} apostou a sorte e ${desc}.`);
        this.finishTurn(events);
        return;
      }

      case 'habilidade_mercador': {
        const gain = GAME_CONFIG.rewards.mercador;
        actor.coins += gain;
        this.stats[actor.id]!.goldEarned += gain;
        this.addHistory(
          'action_resolved',
          `${actor.nickname} usou o Mercador e recebeu ${gain} moedas do tesouro.`,
        );
        this.finishTurn(events);
        return;
      }

      case 'habilidade_ladina': {
        if (target && !target.eliminated) {
          const stolen = Math.min(GAME_CONFIG.rewards.ladinaSteal, target.coins);
          target.coins -= stolen;
          actor.coins += stolen;
          this.stats[actor.id]!.goldEarned += stolen;
          this.addHistory(
            'action_resolved',
            `${actor.nickname} usou a Ladina e roubou ${stolen} moeda(s) de ${target.nickname}.`,
          );
        }
        this.finishTurn(events);
        return;
      }

      case 'habilidade_guardiao': {
        const gain = GAME_CONFIG.rewards.guardiao;
        actor.coins += gain;
        this.stats[actor.id]!.goldEarned += gain;
        if (target && !target.eliminated) {
          // Limpa eventual proteção anterior concedida por este mesmo Guardião
          this.clearProtectionsBy(actor.id);
          target.protectedFromAssassin = true;
          target.protectorId = actor.id;
          this.addHistory(
            'action_resolved',
            `${actor.nickname} usou o Guardião, recebeu ${gain} moeda e protegeu ${target.nickname} contra o próximo ataque da Assassina.`,
          );
        }
        this.finishTurn(events);
        return;
      }

      case 'habilidade_assassina': {
        if (!target || target.eliminated) {
          this.finishTurn(events);
          return;
        }
        this.addHistory(
          'action_resolved',
          `${actor.nickname} executou o ataque da Assassina contra ${target.nickname}.`,
        );
        this.requestInfluenceLoss(target, actor.id, { kind: 'end_turn' }, events);
        return;
      }

      case 'habilidade_alquimista': {
        const drawn = this.deck.drawMany(GAME_CONFIG.alchemistDraw);
        if (drawn.length === 0) {
          this.addHistory(
            'action_resolved',
            `${actor.nickname} usou o Alquimista, mas não havia cartas disponíveis no baralho.`,
          );
          this.finishTurn(events);
          return;
        }

        const activeHandIds = actor.hand.filter((c) => !c.revealed).map((c) => c.id);
        const options = [...activeHandIds, ...drawn.map((c) => c.id)];

        this.phase = 'choose_card';
        this.pendingChoice = {
          playerId: actor.id,
          kind: 'alchemist_return',
          options,
          mustPick: drawn.length,
          drawnCards: drawn,
          continuation: { kind: 'end_turn' },
        };
        return;
      }

      case 'habilidade_oraculo': {
        if (target && !target.eliminated) {
          const activeCards = target.hand.filter((c) => !c.revealed);
          const seen = sampleDistinct(activeCards, GAME_CONFIG.oracleCards, this.rng);
          const timestamp = this.now();
          for (const card of seen) {
            actor.knowledge.push({
              about: target.id,
              character: card.character,
              at: timestamp,
            });
          }
          this.addHistory(
            'action_resolved',
            `${actor.nickname} usou a Oráculo e vislumbrou ${seen.length} carta(s) ativa(s) de ${target.nickname}.`,
          );
        }
        this.finishTurn(events);
        return;
      }

      case 'habilidade_barbaro': {
        if (target && !target.eliminated) {
          const destroyed = Math.min(GAME_CONFIG.rewards.barbaroDestroy, target.coins);
          target.coins -= destroyed;
          this.addHistory(
            'action_resolved',
            `${actor.nickname} usou o Bárbaro e destruiu ${destroyed} moeda(s) de ${target.nickname}.`,
          );
        }
        this.finishTurn(events);
        return;
      }

      case 'habilidade_ilusionista': {
        if (!target || target.eliminated) {
          this.finishTurn(events);
          return;
        }
        const actorActive = actor.hand.filter((c) => !c.revealed);
        const targetActive = target.hand.filter((c) => !c.revealed);
        if (actorActive.length === 0 || targetActive.length === 0) {
          this.finishTurn(events);
          return;
        }

        if (actorActive.length === 1) {
          this.executeIllusionistSwap(actor, target, actorActive[0]!.id);
          this.finishTurn(events);
          return;
        }

        this.phase = 'choose_card';
        this.pendingChoice = {
          playerId: actor.id,
          kind: 'illusionist_swap',
          options: actorActive.map((c) => c.id),
          mustPick: 1,
          continuation: { kind: 'end_turn' },
        };
        return;
      }
    }
  }

  private executeIllusionistSwap(
    actor: InternalPlayer,
    target: InternalPlayer,
    actorCardId: CardId,
  ): void {
    const actorIndex = actor.hand.findIndex((c) => c.id === actorCardId && !c.revealed);
    const targetActiveIndices: number[] = [];
    for (let i = 0; i < target.hand.length; i++) {
      if (!target.hand[i]!.revealed) targetActiveIndices.push(i);
    }
    if (actorIndex === -1 || targetActiveIndices.length === 0) return;

    const targetIndex = pickRandom(targetActiveIndices, this.rng);
    const actorCard = actor.hand[actorIndex]!;
    const targetCard = target.hand[targetIndex]!;

    actor.hand[actorIndex] = targetCard;
    target.hand[targetIndex] = actorCard;

    this.addHistory(
      'illusionist_swap',
      `${actor.nickname} usou o Ilusionista e realizou uma troca secreta de carta com ${target.nickname}.`,
    );
  }

  private requestInfluenceLoss(
    victim: InternalPlayer,
    eliminatorId: PlayerId | undefined,
    continuation: PendingChoiceContinuation,
    events: EngineEvent[],
  ): void {
    const activeCards = victim.hand.filter((c) => !c.revealed);
    if (activeCards.length === 0) {
      this.runContinuation(continuation, events);
      return;
    }

    if (activeCards.length === 1) {
      this.revealPlayerCard(victim, activeCards[0]!.id, eliminatorId, events);
      this.runContinuation(continuation, events);
      return;
    }

    this.phase = 'choose_card';
    this.pendingChoice = {
      playerId: victim.id,
      kind: 'lose_influence',
      options: activeCards.map((c) => c.id),
      mustPick: 1,
      eliminatorId,
      continuation,
    };
  }

  private revealPlayerCard(
    victim: InternalPlayer,
    cardId: CardId,
    eliminatorId: PlayerId | undefined,
    events: EngineEvent[],
  ): void {
    const card = victim.hand.find((c) => c.id === cardId && !c.revealed);
    if (!card) {
      throw new TavernaError('INTERNAL', `Carta ${cardId} não encontrada ou já revelada.`);
    }

    card.revealed = true;
    const charDef = CHARACTERS[card.character];
    this.addHistory(
      'card_revealed',
      `${victim.nickname} perdeu uma influência e revelou ${charDef.name} (${charDef.title}).`,
    );
    events.push({
      kind: 'card-revealed',
      stateVersion: this._stateVersion,
      playerId: victim.id,
      character: card.character,
    });

    const remainingActive = victim.hand.filter((c) => !c.revealed).length;
    if (remainingActive === 0) {
      victim.eliminated = true;
      victim.protectedFromAssassin = false;
      victim.protectorId = null;
      // D-01: se o jogador eliminado havia protegido alguém como Guardião, a proteção expira
      this.clearProtectionsBy(victim.id);

      if (eliminatorId && eliminatorId !== victim.id && this.stats[eliminatorId]) {
        this.stats[eliminatorId]!.eliminations += 1;
      }

      this.addHistory('player_eliminated', `${victim.nickname} foi eliminado da taverna!`);
      events.push({
        kind: 'player-eliminated',
        stateVersion: this._stateVersion,
        playerId: victim.id,
      });
    }
  }

  private runContinuation(continuation: PendingChoiceContinuation, events: EngineEvent[]): void {
    if (this.checkAndFinalizeVictory(events)) {
      return;
    }

    switch (continuation.kind) {
      case 'after_action_challenge_truthful': {
        this.proceedAfterActionChallengePassed(events);
        return;
      }
      case 'after_block_challenge_failed_block': {
        const pending = this.pendingAction;
        if (pending) {
          const rule = ACTION_RULES[pending.type];
          const target = pending.target ? this.playerMap.get(pending.target) : undefined;
          if (rule.requiresTarget && (!target || target.eliminated)) {
            this.addHistory(
              'action_cancelled',
              `Ação ${ACTION_LABELS[pending.type]} encerrada pois o alvo foi eliminado durante o desafio.`,
            );
            this.finishTurn(events);
            return;
          }
          this.resolvePendingAction(events);
          return;
        }
        this.finishTurn(events);
        return;
      }
      case 'end_turn': {
        this.finishTurn(events);
        return;
      }
    }
  }

  private finishTurn(events: EngineEvent[]): void {
    this.phase = 'victory_check';
    this.pendingAction = null;
    this.reactionWindow = null;
    this.pendingChoice = null;
    this.turnCount += 1;

    if (this.checkAndFinalizeVictory(events)) {
      return;
    }

    // D-06: limite de duração da partida ou limite de turnos
    if (this.isMatchLimitReached()) {
      const winner = this.resolveTiebreakerWinner();
      this.finalizeMatch(winner.id, events);
      return;
    }

    this.phase = 'turn_end';
    const currentSeat = this.turnPlayerId ? this.requirePlayer(this.turnPlayerId).seat : -1;
    const nextPlayer = this.findNextActivePlayer(currentSeat);

    if (!nextPlayer) {
      const fallback = this.resolveTiebreakerWinner();
      this.finalizeMatch(fallback.id, events);
      return;
    }

    // Detecta conclusão de rodada completa quando a vez dá a volta na mesa
    if (nextPlayer.seat <= currentSeat) {
      this.onRoundCompleted(events);
    }

    // D-01: proteção concedida pelo Guardião expira no início de seu próximo turno
    this.clearProtectionsBy(nextPlayer.id);

    this.turnPlayerId = nextPlayer.id;
    this.phase = 'action_declaration';
    this.turnDeadline = this.now() + this.turnSeconds * 1000;

    events.push({
      kind: 'turn-started',
      stateVersion: this._stateVersion,
      playerId: nextPlayer.id,
      deadline: this.turnDeadline,
    });
  }

  private onRoundCompleted(events: EngineEvent[]): void {
    this.completedRounds += 1;
    this.round = this.completedRounds + 1;

    // Reduz suspeita de todos os jogadores ativos em 5 pontos por rodada completa
    for (const p of this.players) {
      if (!p.eliminated) {
        p.suspicion = clampSuspicion(p.suspicion + GAME_CONFIG.suspicion.perRound);
      }
    }

    // Expira evento temporário da rodada anterior
    this.activeEvent = null;

    if (
      this.randomEventsEnabled &&
      this.completedRounds % this.eventIntervalRounds === 0
    ) {
      const eventId = pickRandomTavernEvent(this.rng);
      const applied = applyTavernEvent(eventId, this.players, this.stats, this.rng);
      this.activeEvent = applied.persistentEvent;
      this.addHistory('tavern_event', applied.summaryText);
      events.push({
        kind: 'event-triggered',
        stateVersion: this._stateVersion,
        eventId: applied.eventId,
        name: applied.name,
        description: applied.description,
      });
    }
  }

  private checkAndFinalizeVictory(events: EngineEvent[]): boolean {
    const active = this.players.filter((p) => !p.eliminated);
    if (active.length <= 1) {
      const winner = active[0] ?? this.players[0]!;
      this.finalizeMatch(winner.id, events);
      return true;
    }
    return false;
  }

  private finalizeMatch(winnerId: PlayerId, events: EngineEvent[]): void {
    this.winnerId = winnerId;
    this.phase = 'finished';
    this.turnPlayerId = null;
    this.turnDeadline = null;
    this.pendingAction = null;
    this.reactionWindow = null;
    this.pendingChoice = null;

    const winner = this.requirePlayer(winnerId);
    const durationSeconds = Math.max(0, Math.floor((this.now() - this.startedAt) / 1000));
    this.addHistory('game_finished', `${winner.nickname} venceu a partida!`);
    events.push({
      kind: 'game-finished',
      stateVersion: this._stateVersion,
      winner: winnerId,
      durationSeconds,
      stats: this.getMatchStats(),
    });
  }

  private isMatchLimitReached(): boolean {
    if (this.maxTurns !== null && this.turnCount >= this.maxTurns) {
      return true;
    }
    if (this.maxDurationMinutes !== null) {
      const elapsedMs = this.now() - this.startedAt;
      if (elapsedMs >= this.maxDurationMinutes * 60_000) {
        return true;
      }
    }
    return false;
  }

  /** D-06: (1) maior influência, (2) maior moedas, (3) menor suspeita, (4) sorteio determinístico. */
  private resolveTiebreakerWinner(): InternalPlayer {
    const active = this.players.filter((p) => !p.eliminated);
    const pool = active.length > 0 ? active : this.players;

    const maxInfluence = Math.max(...pool.map((p) => this.activeInfluence(p)));
    const byInfluence = pool.filter((p) => this.activeInfluence(p) === maxInfluence);
    if (byInfluence.length === 1) return byInfluence[0]!;

    const maxCoins = Math.max(...byInfluence.map((p) => p.coins));
    const byCoins = byInfluence.filter((p) => p.coins === maxCoins);
    if (byCoins.length === 1) return byCoins[0]!;

    const minSuspicion = Math.min(...byCoins.map((p) => p.suspicion));
    const bySuspicion = byCoins.filter((p) => p.suspicion === minSuspicion);
    if (bySuspicion.length === 1) return bySuspicion[0]!;

    return pickRandom(bySuspicion, this.rng);
  }

  private replaceProvenCard(player: InternalPlayer, matchedCard: HandCard): void {
    const idx = player.hand.findIndex((c) => c.id === matchedCard.id);
    if (idx === -1) return;

    this.deck.returnAndShuffle([{ id: matchedCard.id, character: matchedCard.character }]);
    const replacement = this.deck.draw();
    if (!replacement) {
      throw new TavernaError('INTERNAL', 'Baralho vazio ao substituir carta comprovada.');
    }
    player.hand[idx] = {
      id: replacement.id,
      character: replacement.character,
      revealed: false,
    };
  }

  private rollLuckOutcome(): number {
    const roll = this.rng();
    let acc = 0;
    for (const outcome of GAME_CONFIG.luckToken.outcomes) {
      acc += outcome.p;
      if (roll < acc) {
        return outcome.delta;
      }
    }
    return GAME_CONFIG.luckToken.outcomes[GAME_CONFIG.luckToken.outcomes.length - 1]!.delta;
  }

  private clearProtectionsBy(protectorId: PlayerId): void {
    for (const p of this.players) {
      if (p.protectorId === protectorId) {
        p.protectedFromAssassin = false;
        p.protectorId = null;
      }
    }
  }

  private findNextActivePlayer(afterSeat: number): InternalPlayer | null {
    const total = this.players.length;
    for (let offset = 1; offset <= total; offset++) {
      const idx = (afterSeat + offset) % total;
      const candidate = this.players[idx]!;
      if (!candidate.eliminated) {
        return candidate;
      }
    }
    return null;
  }

  private getActivePlayerIdsExcept(excludedId: PlayerId): PlayerId[] {
    return this.players.filter((p) => !p.eliminated && p.id !== excludedId).map((p) => p.id);
  }

  private hasActiveCard(player: InternalPlayer, character: CharacterId): boolean {
    return player.hand.some((c) => !c.revealed && c.character === character);
  }

  private activeInfluence(player: InternalPlayer): number {
    let count = 0;
    for (const c of player.hand) {
      if (!c.revealed) count += 1;
    }
    return count;
  }

  private toPublicPlayer(player: InternalPlayer): PublicPlayer {
    const revealedCards: CharacterId[] = [];
    let influence = 0;
    for (const card of player.hand) {
      if (card.revealed) {
        revealedCards.push(card.character);
      } else {
        influence += 1;
      }
    }

    return {
      id: player.id,
      nickname: player.nickname,
      avatar: player.avatar,
      isBot: player.isBot,
      ...(player.botDifficulty !== undefined ? { botDifficulty: player.botDifficulty } : {}),
      ...(player.botPersonality !== undefined ? { botPersonality: player.botPersonality } : {}),
      connected: player.connected,
      coins: player.coins,
      luckToken: player.luckToken,
      suspicion: player.suspicion,
      influence,
      revealedCards,
      eliminated: player.eliminated,
      protectedFromAssassin: player.protectedFromAssassin,
      seat: player.seat,
    };
  }

  private requirePlayer(playerId: PlayerId): InternalPlayer {
    const player = this.playerMap.get(playerId);
    if (!player) {
      throw new TavernaError('INVALID_PAYLOAD', `Jogador não encontrado: ${playerId}`);
    }
    return player;
  }

  private addHistory(kind: string, text: string): void {
    this.historySeq += 1;
    this.history.push({
      seq: this.historySeq,
      at: this.now(),
      kind,
      text,
    });
  }
}

export function createGameEngine(options: GameEngineOptions): TavernaGameEngine {
  return new TavernaGameEngine(options);
}

/** Re-export útil para testes e consumidores que precisem de sortear inteiros. */
export { nextInt };
