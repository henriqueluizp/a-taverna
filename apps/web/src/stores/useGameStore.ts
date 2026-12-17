import { create } from 'zustand';
import type {
  CharacterId,
  MatchStats,
  PlayerId,
  PrivateGameState,
  PublicGameState,
  TavernEventId,
} from '@taverna/shared';

export interface ActiveEventBanner {
  eventId: TavernEventId;
  name: string;
  description: string;
  triggeredAt: number;
}

export interface FinishedMatchSummary {
  winner: PlayerId;
  durationSeconds: number;
  stats: Record<PlayerId, MatchStats>;
}

export interface RecentBanner {
  id: string;
  tone: 'info' | 'gold' | 'danger' | 'success' | 'arcane';
  text: string;
  at: number;
}

interface GameStoreState {
  publicState: PublicGameState | null;
  privateState: PrivateGameState | null;
  eventBanner: ActiveEventBanner | null;
  finishedSummary: FinishedMatchSummary | null;
  recentBanner: RecentBanner | null;
  lastKnowledgeCount: number;
  latestKnowledge: { about: PlayerId; character: CharacterId; at: number }[] | null;
  setPublicState: (state: PublicGameState | null) => void;
  setPrivateState: (state: PrivateGameState | null) => void;
  setEventBanner: (banner: ActiveEventBanner | null) => void;
  setFinishedSummary: (summary: FinishedMatchSummary | null) => void;
  pushBanner: (tone: RecentBanner['tone'], text: string) => void;
  dismissKnowledge: () => void;
  resetGame: () => void;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  publicState: null,
  privateState: null,
  eventBanner: null,
  finishedSummary: null,
  recentBanner: null,
  lastKnowledgeCount: 0,
  latestKnowledge: null,
  setPublicState(publicState) {
    const prev = get();
    // Se iniciou nova partida (round 1 ou phase !== finished), limpa summary anterior
    const shouldClearFinished =
      publicState && publicState.phase !== 'finished' && prev.finishedSummary !== null;
    set({
      publicState,
      ...(shouldClearFinished ? { finishedSummary: null } : {}),
    });
  },
  setPrivateState(privateState) {
    const prevCount = get().lastKnowledgeCount;
    const nextKnowledge = privateState?.knowledge ?? [];
    let latestKnowledge = get().latestKnowledge;
    if (nextKnowledge.length > prevCount) {
      latestKnowledge = nextKnowledge.slice(prevCount);
    }
    set({
      privateState,
      lastKnowledgeCount: nextKnowledge.length,
      latestKnowledge,
    });
  },
  setEventBanner(eventBanner) {
    set({ eventBanner });
  },
  setFinishedSummary(finishedSummary) {
    set({ finishedSummary });
  },
  pushBanner(tone, text) {
    set({
      recentBanner: {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        tone,
        text,
        at: Date.now(),
      },
    });
  },
  dismissKnowledge() {
    set({ latestKnowledge: null });
  },
  resetGame() {
    set({
      publicState: null,
      privateState: null,
      eventBanner: null,
      finishedSummary: null,
      recentBanner: null,
      lastKnowledgeCount: 0,
      latestKnowledge: null,
    });
  },
}));
