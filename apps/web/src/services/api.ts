import type { PlayerRankingEntry, RoomSummary } from '@taverna/shared';

export interface NetworkInterfaceInfo {
  name: string;
  address: string;
  family: 'IPv4';
  url: string;
}

export interface NetworkSummary {
  port: number;
  selectedHostIp: string | null;
  localUrl: string;
  primaryLanUrl: string | null;
  lanUrls: string[];
  interfaces: NetworkInterfaceInfo[];
}

export interface QrCodeResponse {
  url: string;
  svg: string;
  dataUrl: string;
}

export type RankingScope = 'global' | 'weekly' | 'bots';

export interface RankingEntryDetail extends PlayerRankingEntry {
  bestStreak?: number;
  bluffs?: number;
  bluffsSucceeded?: number;
  challengesCorrect?: number;
  challengesWrong?: number;
  goldEarned?: number;
  eliminations?: number;
}

export interface RankingResponse {
  available: boolean;
  scope: RankingScope;
  entries: RankingEntryDetail[];
  unlockedAchievements?: string[];
  message?: string;
}

export interface MatchPlayerSummary {
  playerId: string;
  nickname: string;
  avatar: string;
  isBot: boolean;
  botDifficulty: string | null;
  botPersonality: string | null;
  placement: number;
  won: boolean;
  bluffs: number;
  bluffsSucceeded: number;
  challengesCorrect: number;
  challengesWrong: number;
  goldEarned: number;
  eliminations: number;
}

export interface MatchHistorySummary {
  id: string;
  roomCode: string;
  mode: string;
  isCompetitive: boolean;
  startedAt: number;
  finishedAt: number;
  durationSeconds: number;
  winnerPlayerId: string;
  winnerNickname: string;
  winnerIsBot: boolean;
  totalRounds: number;
  playerCount: number;
  humanCount: number;
  players: MatchPlayerSummary[];
}

export interface PlayerCategoryStats {
  matchesPlayed: number;
  wins: number;
  winRate: number;
  bluffs: number;
  bluffsSucceeded: number;
  bluffSuccessRate: number;
  challengesCorrect: number;
  challengesWrong: number;
  challengeSuccessRate: number;
  currentStreak: number;
  bestStreak: number;
  goldEarned: number;
  eliminations: number;
}

export interface UnlockedAchievementRecord {
  achievementId: string;
  unlockedAt: number;
  matchId: string | null;
}

export interface PlayerProfileResponse {
  player: {
    id: string;
    nickname: string;
    avatar: string;
    createdAt: number;
  };
  competitive: PlayerCategoryStats;
  bots: PlayerCategoryStats;
  achievements: UnlockedAchievementRecord[];
  recentMatches: MatchHistorySummary[];
}

export async function fetchPublicRooms(): Promise<RoomSummary[]> {
  const res = await fetch('/api/rooms');
  if (!res.ok) {
    throw new Error('Não foi possível carregar as salas públicas.');
  }
  const data = (await res.json()) as { rooms?: RoomSummary[] };
  return Array.isArray(data.rooms) ? data.rooms : [];
}

export async function fetchNetworkSummary(): Promise<NetworkSummary> {
  const res = await fetch('/api/network');
  if (!res.ok) {
    throw new Error('Não foi possível detectar os endereços de rede.');
  }
  return (await res.json()) as NetworkSummary;
}

export async function fetchQrCode(url: string): Promise<QrCodeResponse> {
  const params = new URLSearchParams({ url, format: 'json' });
  const res = await fetch(`/api/qrcode?${params.toString()}`);
  if (!res.ok) {
    throw new Error('Não foi possível gerar o QR Code.');
  }
  return (await res.json()) as QrCodeResponse;
}

export async function fetchRanking(
  scope: RankingScope,
  deviceToken?: string,
): Promise<RankingResponse> {
  try {
    const headers: Record<string, string> = {};
    if (deviceToken) {
      headers['x-device-token'] = deviceToken;
    }
    const res = await fetch(`/api/ranking?scope=${encodeURIComponent(scope)}`, { headers });
    if (!res.ok) {
      return {
        available: false,
        scope,
        entries: [],
        message: 'Ranking temporariamente indisponível.',
      };
    }
    const data = (await res.json()) as {
      entries?: RankingEntryDetail[];
      unlockedAchievements?: string[];
    };
    return {
      available: true,
      scope,
      entries: Array.isArray(data.entries) ? data.entries : [],
      unlockedAchievements: data.unlockedAchievements,
    };
  } catch {
    return {
      available: false,
      scope,
      entries: [],
      message: 'Não foi possível consultar o servidor de ranking.',
    };
  }
}

export async function fetchRecentMatches(limit = 30): Promise<{
  available: boolean;
  matches: MatchHistorySummary[];
  message?: string;
}> {
  try {
    const res = await fetch(`/api/matches?limit=${encodeURIComponent(String(limit))}`);
    if (!res.ok) {
      return {
        available: false,
        matches: [],
        message: 'Histórico de partidas temporariamente indisponível.',
      };
    }
    const data = (await res.json()) as { matches?: MatchHistorySummary[] };
    return {
      available: true,
      matches: Array.isArray(data.matches) ? data.matches : [],
    };
  } catch {
    return {
      available: false,
      matches: [],
      message: 'Não foi possível consultar o histórico de partidas.',
    };
  }
}

export async function fetchMyProfile(deviceToken: string): Promise<{
  found: boolean;
  profile: PlayerProfileResponse | null;
  error?: string;
}> {
  if (!deviceToken) {
    return { found: false, profile: null };
  }
  try {
    const res = await fetch('/api/players/me', {
      headers: { 'x-device-token': deviceToken },
    });
    if (res.status === 404) {
      return { found: false, profile: null };
    }
    if (!res.ok) {
      return { found: false, profile: null, error: 'Não foi possível carregar seu perfil.' };
    }
    const profile = (await res.json()) as PlayerProfileResponse;
    return { found: true, profile };
  } catch {
    return { found: false, profile: null, error: 'Erro de conexão ao consultar seu perfil.' };
  }
}
