import { create } from 'zustand';
import type { ActionType, CharacterId, PlayerId } from '@taverna/shared';

export interface CharacterSignatureMeta {
  title: string;
  banner: string;
  primary: string;
  secondary: string;
  text: string;
  badgeBg: string;
  description: string;
}

export const CHARACTER_SIGNATURE_META: Record<CharacterId, CharacterSignatureMeta> = {
  mercador: {
    title: 'Chuva de Ouro Real',
    banner: 'Aldren · Chuva de Ouro',
    primary: '#F4C95D',
    secondary: '#FF9E2C',
    text: '#FFF2C2',
    badgeBg: 'rgba(66, 42, 12, 0.92)',
    description: 'Aura âmbar no centro e cascata cintilante de moedas em arco até o Mercador.',
  },
  ladina: {
    title: 'Sombra Furtiva',
    banner: 'Nyra · Sombra Furtiva',
    primary: '#C93B5B',
    secondary: '#9B4DCA',
    text: '#FFD6E3',
    badgeBg: 'rgba(54, 16, 36, 0.92)',
    description: 'Rastro carmesim em curva S, brilho de adaga prateada e moedas puxadas em velocidade.',
  },
  guardiao: {
    title: 'Égide Real',
    banner: 'Thoran · Égide Real',
    primary: '#5AA8E6',
    secondary: '#F4D382',
    text: '#D4EEFF',
    badgeBg: 'rgba(18, 42, 68, 0.92)',
    description: 'Escudo dourado-e-azul com três anéis rúnicos giratórios e aura protetora.',
  },
  assassina: {
    title: 'Golpe das Sombras',
    banner: 'Vesper · Golpe das Sombras',
    primary: '#D92B3A',
    secondary: '#E2ECF8',
    text: '#FFD0D4',
    badgeBg: 'rgba(58, 12, 18, 0.94)',
    description: 'Névoa sombria sobre o alvo seguida de duplo corte luminoso em X e estilhaços.',
  },
  alquimista: {
    title: 'Transmutação Esmeralda',
    banner: 'Eldric · Transmutação',
    primary: '#3CD08B',
    secondary: '#F4D382',
    text: '#C8FCE2',
    badgeBg: 'rgba(14, 52, 36, 0.92)',
    description: 'Espiral de bolhas verde-esmeralda e fumaça alquímica com cartas orbitando a mão.',
  },
  oraculo: {
    title: 'Visão Arcana',
    banner: 'Morrigan · Visão Arcana',
    primary: '#9B6DFF',
    secondary: '#5AC8FA',
    text: '#E5D8FF',
    badgeBg: 'rgba(34, 20, 66, 0.92)',
    description: 'Olho místico pulsante sobre o alvo com raios estelares e constelação arcana.',
  },
  barbaro: {
    title: 'Machado Esmagador',
    banner: 'Brakk · Machado Esmagador',
    primary: '#FF6B2B',
    secondary: '#CBD5E1',
    text: '#FFD8BF',
    badgeBg: 'rgba(64, 24, 12, 0.94)',
    description: 'Arco pesado incandescente estilhaçando moedas em faíscas flamejantes.',
  },
  ilusionista: {
    title: 'Truque de Espelhos',
    banner: 'Silas · Truque de Espelhos',
    primary: '#B86BFF',
    secondary: '#F4D382',
    text: '#F2DEFF',
    badgeBg: 'rgba(42, 20, 58, 0.92)',
    description: 'Nuvem de fumaça roxa e dourada com cartas orbitando em vórtice duplo.',
  },
};

export function actionTypeToCharacterId(type: ActionType): CharacterId | null {
  switch (type) {
    case 'habilidade_mercador':
      return 'mercador';
    case 'habilidade_ladina':
      return 'ladina';
    case 'habilidade_guardiao':
      return 'guardiao';
    case 'habilidade_assassina':
      return 'assassina';
    case 'habilidade_alquimista':
      return 'alquimista';
    case 'habilidade_oraculo':
      return 'oraculo';
    case 'habilidade_barbaro':
      return 'barbaro';
    case 'habilidade_ilusionista':
      return 'ilusionista';
    default:
      return null;
  }
}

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
  | { id: string; kind: 'victory'; winner: PlayerId; at: number }
  | {
      id: string;
      kind: 'character_signature';
      characterId: CharacterId;
      actorId: PlayerId;
      targetId?: PlayerId;
      at: number;
    };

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
  | { kind: 'victory'; winner: PlayerId }
  | {
      kind: 'character_signature';
      characterId: CharacterId;
      actorId: PlayerId;
      targetId?: PlayerId;
    };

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
