/** Tipos de domínio compartilhados (motor, servidor, bots, cliente). */

export type CharacterId =
  | 'mercador'
  | 'ladina'
  | 'guardiao'
  | 'assassina'
  | 'alquimista'
  | 'oraculo'
  | 'barbaro'
  | 'ilusionista';

export const CHARACTER_IDS: readonly CharacterId[] = [
  'mercador',
  'ladina',
  'guardiao',
  'assassina',
  'alquimista',
  'oraculo',
  'barbaro',
  'ilusionista',
];

export type PlayerId = string;
export type RoomCode = string;
export type CardId = string;

/** Ações básicas e habilidades de personagem. */
export type ActionType =
  | 'trabalhar'
  | 'explorar'
  | 'contratar_mercenario'
  | 'comprar_informacao'
  | 'apostar_sorte'
  | 'habilidade_mercador'
  | 'habilidade_ladina'
  | 'habilidade_guardiao'
  | 'habilidade_assassina'
  | 'habilidade_alquimista'
  | 'habilidade_oraculo'
  | 'habilidade_barbaro'
  | 'habilidade_ilusionista';

export type BlockType = 'bloquear_explorar' | 'bloquear_roubo' | 'bloquear_assassinato';

/** Máquina de estados explícita do turno (seção 9). */
export type TurnPhase =
  | 'lobby'
  | 'action_declaration'
  | 'action_challenge_window'
  | 'challenge_resolution'
  | 'block_window'
  | 'block_challenge_window'
  | 'block_resolution'
  | 'action_resolution'
  | 'choose_card'
  | 'victory_check'
  | 'turn_end'
  | 'finished';

export type BotDifficulty = 'facil' | 'normal' | 'dificil' | 'mestre';
export type BotPersonality =
  | 'agressivo'
  | 'medroso'
  | 'mentiroso'
  | 'detetive'
  | 'estrategista'
  | 'caotico';

export type GameMode = 'classico' | 'relampago' | 'caos';
export type TavernEventId =
  | 'rodada_cerveja'
  | 'fiscal_reino'
  | 'noite_tempestade'
  | 'festival_medieval'
  | 'cacadores_recompensa'
  | 'sorte_viajante'
  | 'cofre_perdido';

export interface CardView {
  id: CardId;
  /** Presente apenas se revelada ou se for do próprio dono. */
  character?: CharacterId;
  revealed: boolean;
}

/** Projeção pública de um jogador (sem cartas ocultas). */
export interface PublicPlayer {
  id: PlayerId;
  nickname: string;
  avatar: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  botPersonality?: BotPersonality;
  connected: boolean;
  coins: number;
  luckToken: boolean;
  suspicion: number;
  influence: number;
  revealedCards: CharacterId[];
  eliminated: boolean;
  protectedFromAssassin: boolean;
  seat: number;
}

export interface PendingAction {
  actor: PlayerId;
  type: ActionType;
  target?: PlayerId;
  claimedCharacter?: CharacterId;
  block?: { by: PlayerId; type: BlockType; claimedCharacter: CharacterId };
}

export interface ReactionWindow {
  kind: 'challenge_action' | 'block' | 'challenge_block';
  eligible: PlayerId[];
  passed: PlayerId[];
  deadline: number; // epoch ms (relógio do servidor)
}

export interface HistoryEntry {
  seq: number;
  at: number;
  kind: string;
  text: string;
}

export interface PublicGameState {
  roomCode: RoomCode;
  stateVersion: number;
  phase: TurnPhase;
  round: number;
  turnPlayer: PlayerId | null;
  players: PublicPlayer[];
  pendingAction: PendingAction | null;
  reactionWindow: ReactionWindow | null;
  deckCount: number;
  activeEvent: TavernEventId | null;
  history: HistoryEntry[];
  winner: PlayerId | null;
  turnDeadline: number | null;
}

/** Estado privado: somente do próprio jogador (ou resultados de informação comprada). */
export interface PrivateGameState {
  playerId: PlayerId;
  stateVersion: number;
  hand: CardView[];
  /** Cartas vistas legitimamente por Comprar informação / Oráculo. */
  knowledge: { about: PlayerId; character: CharacterId; at: number }[];
  /** Escolha pendente (perda de influência, Alquimista ou Ilusionista). */
  pendingChoice: null | {
    kind: 'lose_influence' | 'alchemist_return' | 'illusionist_swap';
    options: CardId[];
    mustPick: number;
  };
}

export interface RoomSettings {
  maxPlayers: number;
  turnSeconds: number;
  reactionSeconds: number;
  botCount: number;
  botDifficulty: BotDifficulty;
  randomEvents: boolean;
  maxDurationMinutes: number;
  chatEnabled: boolean;
  mode: GameMode;
  isPrivate: boolean;
  hasPassword: boolean;
}

export interface RoomMember {
  id: PlayerId;
  nickname: string;
  avatar: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  botPersonality?: BotPersonality;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
}

export type RoomStatus = 'lobby' | 'in_game' | 'finished';

export interface RoomState {
  code: RoomCode;
  status: RoomStatus;
  settings: RoomSettings;
  members: RoomMember[];
  spectators: number;
}

export interface RoomSummary {
  code: RoomCode;
  hostNickname: string;
  members: number;
  maxPlayers: number;
  status: RoomStatus;
  hasPassword: boolean;
}

export interface Session {
  playerId: PlayerId;
  /** Token em texto puro existe só no cliente; o servidor guarda o hash. */
  tokenHash: string;
  roomCode: RoomCode | null;
  connectedSocketId: string | null;
  lastSeen: number;
}

export interface ChatMessage {
  id: string;
  from: PlayerId;
  nickname: string;
  text: string;
  at: number;
  isBot: boolean;
}

export interface MatchStats {
  bluffs: number;
  bluffsSucceeded: number;
  challengesCorrect: number;
  challengesWrong: number;
  goldEarned: number;
  eliminations: number;
}

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
}

/** Interface estrita de observação de um bot (apenas dados públicos + privados próprios). */
export interface BotObservation {
  selfId: PlayerId;
  publicState: PublicGameState;
  privateState: PrivateGameState;
}

/** Gerador de números pseudoaleatórios injetável no intervalo [0, 1). */
export type RandomGenerator = () => number;

/** Ação de jogador enviada ao motor de regras. */
export interface PlayerActionIntent {
  playerId: PlayerId;
  type: ActionType;
  target?: PlayerId;
}

/** Reação de jogador em uma janela de reação. */
export type ReactionIntent =
  | { kind: 'challenge'; playerId: PlayerId }
  | { kind: 'block'; playerId: PlayerId; blockType: BlockType; claimedCharacter: CharacterId }
  | { kind: 'pass'; playerId: PlayerId };

/** Estatísticas agregadas de um jogador (ranking). */
export interface PlayerRankingEntry {
  playerId: PlayerId;
  nickname: string;
  avatar: string;
  matchesPlayed: number;
  wins: number;
  winRate: number;
  bluffSuccessRate: number;
  challengeSuccessRate: number;
  winStreak: number;
}
