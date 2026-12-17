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

export interface RankingResponse {
  available: boolean;
  entries: PlayerRankingEntry[];
  unlockedAchievements?: string[];
  message?: string;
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

export async function fetchRanking(tab: 'geral' | 'semanal' | 'bots'): Promise<RankingResponse> {
  try {
    const res = await fetch(`/api/ranking?scope=${encodeURIComponent(tab)}`);
    if (res.status === 404) {
      return {
        available: false,
        entries: [],
        message: 'O ranking persistente em banco SQLite será ativado na Fase 7.',
      };
    }
    if (!res.ok) {
      return {
        available: false,
        entries: [],
        message: 'Ranking temporariamente indisponível.',
      };
    }
    const data = (await res.json()) as {
      entries?: PlayerRankingEntry[];
      unlockedAchievements?: string[];
    };
    return {
      available: true,
      entries: Array.isArray(data.entries) ? data.entries : [],
      unlockedAchievements: data.unlockedAchievements,
    };
  } catch {
    return {
      available: false,
      entries: [],
      message: 'Não foi possível consultar o servidor de ranking.',
    };
  }
}
