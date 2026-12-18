import type { BotDifficulty, BotPersonality, GameMode, TavernEventId } from '@taverna/shared';

/** Todos os valores de balanceamento centralizados (hipóteses a validar por simulação). */
export const GAME_CONFIG = {
  players: { min: 2, max: 10 },
  start: { cards: 3, coins: 3, luckTokens: 1, suspicion: 0 },
  mercenaryMandatoryCoins: 10,
  costs: {
    mercenario: 7,
    comprarInformacao: 3,
    assassina: 3,
    barbaro: 2,
    assassinaComCacadores: 2,
  },
  rewards: {
    trabalhar: 1,
    explorar: 2,
    mercador: 3,
    ladinaSteal: 2,
    guardiao: 1,
    barbaroDestroy: 3,
    desafioVencido: 1,
    festivalTrabalhar: 2,
  },
  oracleCards: 2,
  alchemistDraw: 2,
  luckToken: {
    max: 1,
    /** Distribuição: soma 1. delta = variação de moedas. */
    outcomes: [
      { p: 0.4, delta: 3 },
      { p: 0.3, delta: 2 },
      { p: 0.2, delta: -1 },
      { p: 0.1, delta: -2 },
    ],
  },
  suspicion: { min: 0, max: 100, bluffCaught: 25, wrongChallenge: 10, proven: -15, perRound: -5 },
  events: { everyRounds: 3, cervejaCoins: 2, fiscalLoss: 1, cofreCoins: 3 },
  timers: {
    turnSeconds: 30,
    reactionSeconds: 10,
    disconnectBotTakeoverSeconds: 20,
    maxDurationMinutes: 15,
    roomIdleCleanupMinutes: 30,
  },
  chat: { maxLength: 200, minIntervalMs: 800 },
  rateLimit: { eventsPerSecond: 10 },
  room: {
    codeLength: 6,
    nicknameMin: 2,
    nicknameMax: 20,
    passwordMax: 64,
    turnSecondsMin: 10,
    turnSecondsMax: 120,
    reactionSecondsMin: 3,
    reactionSecondsMax: 60,
    maxDurationMinutesMin: 3,
    maxDurationMinutesMax: 60,
  },
} as const;

export const PALETTE = {
  bgDark: '#17110F',
  woodDark: '#38251B',
  woodLight: '#805031',
  gold: '#E8B85C',
  parchment: '#EAD7AD',
  wineRed: '#873C42',
  mossGreen: '#526A49',
  arcaneBlue: '#517BA3',
} as const;

/** max(2, ceil((3 * participantes + 8) / 8)) */
export function copiesPerCharacter(participants: number): number {
  return Math.max(2, Math.ceil((3 * participants + 8) / 8));
}

export function deckSize(participants: number, characterCount = 8): number {
  return copiesPerCharacter(participants) * characterCount;
}

export const EVENT_ORDER: readonly TavernEventId[] = [
  'rodada_cerveja',
  'fiscal_reino',
  'noite_tempestade',
  'festival_medieval',
  'cacadores_recompensa',
  'sorte_viajante',
  'cofre_perdido',
];

export interface PersonalityProfile {
  aggression: number; // 0..1
  bluff: number;
  challenge: number;
  caution: number;
  randomness: number;
}

export const PERSONALITIES: Record<BotPersonality, PersonalityProfile> = {
  agressivo: { aggression: 0.9, bluff: 0.4, challenge: 0.5, caution: 0.2, randomness: 0.1 },
  medroso: { aggression: 0.2, bluff: 0.15, challenge: 0.15, caution: 0.9, randomness: 0.1 },
  mentiroso: { aggression: 0.5, bluff: 0.9, challenge: 0.4, caution: 0.3, randomness: 0.15 },
  detetive: { aggression: 0.4, bluff: 0.25, challenge: 0.85, caution: 0.5, randomness: 0.05 },
  estrategista: { aggression: 0.55, bluff: 0.45, challenge: 0.55, caution: 0.6, randomness: 0.03 },
  caotico: { aggression: 0.5, bluff: 0.5, challenge: 0.5, caution: 0.3, randomness: 0.7 },
};

export interface DifficultyProfile {
  /** Quantos eventos recentes o bot lembra (Infinity = tudo). */
  memoryEvents: number;
  /** Probabilidade de decisão aleatória / erro intencional. */
  mistakeRate: number;
  reactionMs: { min: number; max: number };
  /** Orçamento de CPU por decisão avançada (ms). */
  cpuBudgetMs: number;
  /** Amostras Monte Carlo (0 = desligado). */
  monteCarloSamples: number;
}

export const DIFFICULTIES: Record<BotDifficulty, DifficultyProfile> = {
  facil: { memoryEvents: 8, mistakeRate: 0.3, reactionMs: { min: 900, max: 2200 }, cpuBudgetMs: 5, monteCarloSamples: 0 },
  normal: { memoryEvents: 40, mistakeRate: 0.1, reactionMs: { min: 700, max: 1800 }, cpuBudgetMs: 15, monteCarloSamples: 0 },
  dificil: { memoryEvents: 200, mistakeRate: 0.03, reactionMs: { min: 600, max: 1500 }, cpuBudgetMs: 40, monteCarloSamples: 0 },
  mestre: { memoryEvents: Number.MAX_SAFE_INTEGER, mistakeRate: 0, reactionMs: { min: 500, max: 1300 }, cpuBudgetMs: 120, monteCarloSamples: 200 },
};

export const PERSONALITY_IDS = Object.keys(PERSONALITIES) as BotPersonality[];
export const DIFFICULTY_IDS = Object.keys(DIFFICULTIES) as BotDifficulty[];

export interface GameModeConfig {
  turnSeconds: number;
  reactionSeconds: number;
  eventIntervalRounds: number;
  initialCoins: number;
  botDelayScale: number;
  randomEventsForced: boolean;
  defaultBotPersonalities?: readonly BotPersonality[];
}

export const GAME_MODE_CONFIGS: Record<GameMode, GameModeConfig> = {
  classico: {
    turnSeconds: GAME_CONFIG.timers.turnSeconds,
    reactionSeconds: GAME_CONFIG.timers.reactionSeconds,
    eventIntervalRounds: GAME_CONFIG.events.everyRounds,
    initialCoins: GAME_CONFIG.start.coins,
    botDelayScale: 1,
    randomEventsForced: false,
  },
  relampago: {
    turnSeconds: 15,
    reactionSeconds: 7,
    eventIntervalRounds: GAME_CONFIG.events.everyRounds,
    initialCoins: GAME_CONFIG.start.coins,
    botDelayScale: 0.45,
    randomEventsForced: false,
  },
  caos: {
    turnSeconds: GAME_CONFIG.timers.turnSeconds,
    reactionSeconds: GAME_CONFIG.timers.reactionSeconds,
    eventIntervalRounds: 2,
    initialCoins: 4,
    botDelayScale: 1,
    randomEventsForced: true,
    defaultBotPersonalities: ['mentiroso', 'caotico', 'agressivo'],
  },
};

export const GAME_MODE_IDS: readonly GameMode[] = ['classico', 'relampago', 'caos'];
