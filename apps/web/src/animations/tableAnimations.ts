import { create } from 'zustand';
import type { CharacterId, PlayerId } from '@taverna/shared';

export type TableFxEvent =
  | { id: string; kind: 'deal'; at: number }
  | { id: string; kind: 'coin_transfer'; from: PlayerId | 'treasury'; to: PlayerId | 'treasury'; amount: number; at: number }
  | { id: string; kind: 'card_swap'; actor: PlayerId; target?: PlayerId; at: number }
  | { id: string; kind: 'attack'; actor: PlayerId; target: PlayerId; label: string; at: number }
  | { id: string; kind: 'block'; blocker: PlayerId; succeeded: boolean; at: number }
  | { id: string; kind: 'challenge'; challenger: PlayerId; challenged: PlayerId; truthful: boolean; at: number }
  | { id: string; kind: 'card_reveal'; playerId: PlayerId; character: CharacterId; at: number }
  | { id: string; kind: 'elimination'; playerId: PlayerId; at: number }
  | { id: string; kind: 'event'; name: string; at: number }
  | { id: string; kind: 'victory'; winner: PlayerId; at: number };

type NewTableFxEvent =
  | { kind: 'deal' }
  | { kind: 'coin_transfer'; from: PlayerId | 'treasury'; to: PlayerId | 'treasury'; amount: number }
  | { kind: 'card_swap'; actor: PlayerId; target?: PlayerId }
  | { kind: 'attack'; actor: PlayerId; target: PlayerId; label: string }
  | { kind: 'block'; blocker: PlayerId; succeeded: boolean }
  | { kind: 'challenge'; challenger: PlayerId; challenged: PlayerId; truthful: boolean }
  | { kind: 'card_reveal'; playerId: PlayerId; character: CharacterId }
  | { kind: 'elimination'; playerId: PlayerId }
  | { kind: 'event'; name: string }
  | { kind: 'victory'; winner: PlayerId };

export type ShakeIntensity = 'light' | 'heavy';

export interface TableShakeSignal {
  id: number;
  intensity: ShakeIntensity;
  at: number;
}

interface TableFxStoreState {
  queue: TableFxEvent[];
  liveAnnouncement: string;
  shake: TableShakeSignal | null;
  victoryActive: boolean;
  enqueueFx: (event: NewTableFxEvent) => void;
  consumeFx: (ids: string[]) => void;
  triggerShake: (intensity?: ShakeIntensity) => void;
  announce: (message: string) => void;
  clearFx: () => void;
}

let fxSeq = 0;
let shakeSeq = 0;

export const useTableFxStore = create<TableFxStoreState>((set) => ({
  queue: [],
  liveAnnouncement: '',
  shake: null,
  victoryActive: false,
  enqueueFx(event) {
    fxSeq += 1;
    const item: TableFxEvent = {
      ...event,
      id: `fx_${fxSeq}_${Date.now()}`,
      at: Date.now(),
    };
    set((s) => ({
      queue: [...s.queue.slice(-32), item],
      victoryActive:
        event.kind === 'victory' ? true : event.kind === 'deal' ? false : s.victoryActive,
    }));
  },
  consumeFx(ids) {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    set((s) => ({
      queue: s.queue.filter((ev) => !idSet.has(ev.id)),
    }));
  },
  triggerShake(intensity = 'light') {
    shakeSeq += 1;
    set({
      shake: {
        id: shakeSeq,
        intensity,
        at: Date.now(),
      },
    });
  },
  announce(liveAnnouncement) {
    set({ liveAnnouncement });
  },
  clearFx() {
    set({ queue: [], shake: null, victoryActive: false });
  },
}));
