import { z } from 'zod';

export const BotDifficultySchema = z.enum(['facil', 'normal', 'dificil', 'mestre']);
export const BotPersonalitySchema = z.enum([
  'agressivo',
  'medroso',
  'mentiroso',
  'detetive',
  'estrategista',
  'caotico',
]);
export const CharacterSchema = z.enum([
  'mercador',
  'ladina',
  'guardiao',
  'assassina',
  'alquimista',
  'oraculo',
  'barbaro',
  'ilusionista',
]);
export const ActionTypeSchema = z.enum([
  'trabalhar',
  'explorar',
  'contratar_mercenario',
  'comprar_informacao',
  'apostar_sorte',
  'habilidade_mercador',
  'habilidade_ladina',
  'habilidade_guardiao',
  'habilidade_assassina',
  'habilidade_alquimista',
  'habilidade_oraculo',
  'habilidade_barbaro',
  'habilidade_ilusionista',
]);
export const BlockTypeSchema = z.enum([
  'bloquear_explorar',
  'bloquear_roubo',
  'bloquear_assassinato',
]);
export const TurnPhaseSchema = z.enum([
  'lobby',
  'action_declaration',
  'action_challenge_window',
  'challenge_resolution',
  'block_window',
  'block_challenge_window',
  'block_resolution',
  'action_resolution',
  'choose_card',
  'victory_check',
  'turn_end',
  'finished',
]);
export const TavernEventIdSchema = z.enum([
  'rodada_cerveja',
  'fiscal_reino',
  'noite_tempestade',
  'festival_medieval',
  'cacadores_recompensa',
  'sorte_viajante',
  'cofre_perdido',
]);
export const GameModeSchema = z.enum(['classico', 'relampago', 'caos']);
export const RoomStatusSchema = z.enum(['lobby', 'in_game', 'finished']);
export const RoomCodeSchema = z.string().regex(/^[A-Z0-9]{6}$/);
export const NicknameSchema = z.string().trim().min(2).max(20);

/** Todo comando de jogo carrega actionId (idempotência) e stateVersion (ordem). */
const Envelope = {
  actionId: z.string().min(8).max(64),
  stateVersion: z.number().int().nonnegative(),
};

export const SettingsPatchSchema = z
  .object({
    maxPlayers: z.number().int().min(2).max(10),
    turnSeconds: z.number().int().min(10).max(120),
    reactionSeconds: z.number().int().min(3).max(60),
    botCount: z.number().int().min(0).max(9),
    botDifficulty: BotDifficultySchema,
    randomEvents: z.boolean(),
    maxDurationMinutes: z.number().int().min(3).max(60),
    chatEnabled: z.boolean(),
    mode: GameModeSchema,
    isPrivate: z.boolean(),
    password: z.string().max(64).nullable(),
  })
  .partial();

export const RoomSettingsSchema = z.object({
  maxPlayers: z.number().int().min(2).max(10),
  turnSeconds: z.number().int().min(10).max(120),
  reactionSeconds: z.number().int().min(3).max(60),
  botCount: z.number().int().min(0).max(9),
  botDifficulty: BotDifficultySchema,
  randomEvents: z.boolean(),
  maxDurationMinutes: z.number().int().min(3).max(60),
  chatEnabled: z.boolean(),
  mode: GameModeSchema,
  isPrivate: z.boolean(),
  hasPassword: z.boolean(),
});

export const RoomMemberSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  avatar: z.string(),
  isBot: z.boolean(),
  botDifficulty: BotDifficultySchema.optional(),
  botPersonality: BotPersonalitySchema.optional(),
  isHost: z.boolean(),
  ready: z.boolean(),
  connected: z.boolean(),
});

export const RoomStateSchema = z.object({
  code: RoomCodeSchema,
  status: RoomStatusSchema,
  settings: RoomSettingsSchema,
  members: z.array(RoomMemberSchema),
  spectators: z.number().int().nonnegative(),
});

export const RoomSummarySchema = z.object({
  code: RoomCodeSchema,
  hostNickname: z.string(),
  members: z.number().int().nonnegative(),
  maxPlayers: z.number().int().min(2).max(10),
  status: RoomStatusSchema,
  hasPassword: z.boolean(),
});

export const CardViewSchema = z.object({
  id: z.string(),
  character: CharacterSchema.optional(),
  revealed: z.boolean(),
});

export const PublicPlayerSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  avatar: z.string(),
  isBot: z.boolean(),
  botDifficulty: BotDifficultySchema.optional(),
  botPersonality: BotPersonalitySchema.optional(),
  connected: z.boolean(),
  coins: z.number().int().nonnegative(),
  luckToken: z.boolean(),
  suspicion: z.number().int().min(0).max(100),
  influence: z.number().int().nonnegative(),
  revealedCards: z.array(CharacterSchema),
  eliminated: z.boolean(),
  protectedFromAssassin: z.boolean(),
  seat: z.number().int().nonnegative(),
});

export const PendingActionSchema = z.object({
  actor: z.string(),
  type: ActionTypeSchema,
  target: z.string().optional(),
  claimedCharacter: CharacterSchema.optional(),
  block: z
    .object({
      by: z.string(),
      type: BlockTypeSchema,
      claimedCharacter: CharacterSchema,
    })
    .optional(),
});

export const ReactionWindowSchema = z.object({
  kind: z.enum(['challenge_action', 'block', 'challenge_block']),
  eligible: z.array(z.string()),
  passed: z.array(z.string()),
  deadline: z.number(),
});

export const HistoryEntrySchema = z.object({
  seq: z.number().int().nonnegative(),
  at: z.number(),
  kind: z.string(),
  text: z.string(),
});

export const PublicGameStateSchema = z.object({
  roomCode: RoomCodeSchema,
  stateVersion: z.number().int().nonnegative(),
  phase: TurnPhaseSchema,
  round: z.number().int().nonnegative(),
  turnPlayer: z.string().nullable(),
  players: z.array(PublicPlayerSchema),
  pendingAction: PendingActionSchema.nullable(),
  reactionWindow: ReactionWindowSchema.nullable(),
  deckCount: z.number().int().nonnegative(),
  activeEvent: TavernEventIdSchema.nullable(),
  history: z.array(HistoryEntrySchema),
  winner: z.string().nullable(),
  turnDeadline: z.number().nullable(),
});

export const PrivateGameStateSchema = z.object({
  playerId: z.string(),
  stateVersion: z.number().int().nonnegative(),
  hand: z.array(CardViewSchema),
  knowledge: z.array(
    z.object({
      about: z.string(),
      character: CharacterSchema,
      at: z.number(),
    }),
  ),
  pendingChoice: z
    .object({
      kind: z.enum(['lose_influence', 'alchemist_return', 'illusionist_swap']),
      options: z.array(z.string()),
      mustPick: z.number().int().positive(),
    })
    .nullable(),
});

export const MatchStatsSchema = z.object({
  bluffs: z.number().int().nonnegative(),
  bluffsSucceeded: z.number().int().nonnegative(),
  challengesCorrect: z.number().int().nonnegative(),
  challengesWrong: z.number().int().nonnegative(),
  goldEarned: z.number().int().nonnegative(),
  eliminations: z.number().int().nonnegative(),
});

/** Client -> Server */
export const ClientEvents = {
  'room:create': z.object({
    nickname: NicknameSchema,
    avatar: z.string().max(32),
    settings: SettingsPatchSchema.optional(),
    deviceToken: z.string().min(16).max(128).optional(),
  }),
  'room:join': z.object({
    code: RoomCodeSchema,
    nickname: NicknameSchema,
    avatar: z.string().max(32),
    password: z.string().max(64).optional(),
    deviceToken: z.string().min(16).max(128).optional(),
  }),
  'room:leave': z.object({}),
  'room:ready': z.object({ ready: z.boolean() }),
  'room:update-settings': z.object({ settings: SettingsPatchSchema }),
  'room:kick': z.object({ playerId: z.string().min(1) }),
  'room:transfer-host': z.object({ playerId: z.string().min(1) }),
  'room:list': z.object({}),
  'bot:add': z.object({
    difficulty: BotDifficultySchema.optional(),
    personality: BotPersonalitySchema.optional(),
  }),
  'bot:remove': z.object({ botId: z.string().min(1) }),
  'bot:update': z.object({
    botId: z.string().min(1),
    difficulty: BotDifficultySchema.optional(),
    personality: BotPersonalitySchema.optional(),
  }),
  'game:start': z.object({}),
  'game:action': z.object({ ...Envelope, type: ActionTypeSchema, target: z.string().optional() }),
  'game:challenge': z.object({ ...Envelope }),
  'game:block': z.object({
    ...Envelope,
    type: BlockTypeSchema,
    claimedCharacter: CharacterSchema,
  }),
  'game:pass': z.object({ ...Envelope }),
  'game:choose-card': z.object({
    ...Envelope,
    cardIds: z.array(z.string().min(1)).min(1).max(3),
  }),
  'game:rematch': z.object({}),
  'chat:send': z.object({ text: z.string().trim().min(1).max(200) }),
  'session:resume': z.object({ token: z.string().min(16).max(128) }),
} as const;

export type ClientEventName = keyof typeof ClientEvents;
export type ClientPayload<K extends ClientEventName> = z.infer<(typeof ClientEvents)[K]>;

/** Acknowledgement padrão de todo evento cliente. */
export const AckSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    stateVersion: z.number().int().nonnegative().optional(),
    duplicate: z.boolean().optional(),
  }),
  z.object({
    ok: z.literal(false),
    code: z.string(),
    message: z.string(),
  }),
]);
export type Ack = z.infer<typeof AckSchema>;

const V = { stateVersion: z.number().int().nonnegative() };

/** Server -> Client */
export const ServerEvents = {
  'room:state': RoomStateSchema,
  'room:list': z.object({ rooms: z.array(RoomSummarySchema) }),
  'room:error': z.object({ code: z.string(), message: z.string() }),
  'game:public-state': PublicGameStateSchema,
  'game:private-state': PrivateGameStateSchema,
  'game:turn-started': z.object({ ...V, playerId: z.string(), deadline: z.number() }),
  'game:action-declared': z.object({
    ...V,
    actor: z.string(),
    type: ActionTypeSchema,
    target: z.string().optional(),
    claimedCharacter: CharacterSchema.optional(),
  }),
  'game:reaction-window': z.object({
    ...V,
    kind: z.enum(['challenge_action', 'block', 'challenge_block']),
    eligible: z.array(z.string()),
    deadline: z.number(),
  }),
  'game:challenge-result': z.object({
    ...V,
    challenger: z.string(),
    challenged: z.string(),
    truthful: z.boolean(),
    revealedCharacter: CharacterSchema.optional(),
  }),
  'game:block-result': z.object({
    ...V,
    blocker: z.string(),
    type: BlockTypeSchema,
    succeeded: z.boolean(),
  }),
  'game:card-revealed': z.object({ ...V, playerId: z.string(), character: CharacterSchema }),
  'game:player-eliminated': z.object({ ...V, playerId: z.string() }),
  'game:event-triggered': z.object({
    ...V,
    eventId: TavernEventIdSchema,
    name: z.string(),
    description: z.string(),
  }),
  'game:finished': z.object({
    ...V,
    winner: z.string(),
    durationSeconds: z.number().int().nonnegative(),
    stats: z.record(z.string(), MatchStatsSchema),
  }),
  'session:restored': z.object({
    playerId: z.string(),
    roomCode: RoomCodeSchema.nullable(),
    sessionToken: z.string().optional(),
  }),
  'chat:message': z.object({
    id: z.string(),
    from: z.string(),
    nickname: z.string(),
    text: z.string(),
    at: z.number(),
    isBot: z.boolean(),
  }),
} as const;

export type ServerEventName = keyof typeof ServerEvents;
export type ServerPayload<K extends ServerEventName> = z.infer<(typeof ServerEvents)[K]>;

/** Valida um payload recebido do cliente; retorna resultado tipado (nunca lança). */
export function parseClientEvent<K extends ClientEventName>(name: K, payload: unknown) {
  return ClientEvents[name].safeParse(payload);
}

/** Valida um payload recebido do servidor; retorna resultado tipado (nunca lança). */
export function parseServerEvent<K extends ServerEventName>(name: K, payload: unknown) {
  return ServerEvents[name].safeParse(payload);
}

export const PROTOCOL_VERSION = 1;
