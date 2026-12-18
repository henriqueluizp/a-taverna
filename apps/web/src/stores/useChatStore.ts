import { create } from 'zustand';
import type { ChatMessage } from '@taverna/shared';

export const SPEECH_BUBBLE_DURATION_MS = 4000;

export interface SpeechBubble {
  id: string;
  from: string;
  nickname: string;
  text: string;
  isBot: boolean;
  expiresAt: number;
}

interface ChatStoreState {
  messages: ChatMessage[];
  unreadCount: number;
  bubblesByPlayer: Record<string, SpeechBubble>;
  addMessage: (msg: ChatMessage, markUnread?: boolean) => void;
  dismissBubble: (playerId: string) => void;
  clearUnread: () => void;
  clearMessages: () => void;
}

const bubbleTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearBubbleTimer(playerId: string): void {
  const existing = bubbleTimers.get(playerId);
  if (existing) {
    clearTimeout(existing);
    bubbleTimers.delete(playerId);
  }
}

function clearAllBubbleTimers(): void {
  for (const timer of bubbleTimers.values()) {
    clearTimeout(timer);
  }
  bubbleTimers.clear();
}

export const useChatStore = create<ChatStoreState>((set) => ({
  messages: [],
  unreadCount: 0,
  bubblesByPlayer: {},
  addMessage(msg, markUnread = false) {
    let added = false;
    set((state) => {
      if (state.messages.some((m) => m.id === msg.id)) return state;
      added = true;
      const next = [...state.messages, msg].slice(-120);
      const bubble: SpeechBubble = {
        id: msg.id,
        from: msg.from,
        nickname: msg.nickname,
        text: msg.text,
        isBot: msg.isBot,
        expiresAt: Date.now() + SPEECH_BUBBLE_DURATION_MS,
      };
      return {
        messages: next,
        unreadCount: markUnread ? state.unreadCount + 1 : state.unreadCount,
        bubblesByPlayer: {
          ...state.bubblesByPlayer,
          [msg.from]: bubble,
        },
      };
    });

    if (added) {
      clearBubbleTimer(msg.from);
      const timer = setTimeout(() => {
        bubbleTimers.delete(msg.from);
        set((state) => {
          const current = state.bubblesByPlayer[msg.from];
          if (!current || current.id !== msg.id) return state;
          const nextBubbles = { ...state.bubblesByPlayer };
          delete nextBubbles[msg.from];
          return { bubblesByPlayer: nextBubbles };
        });
      }, SPEECH_BUBBLE_DURATION_MS);
      bubbleTimers.set(msg.from, timer);
    }
  },
  dismissBubble(playerId) {
    clearBubbleTimer(playerId);
    set((state) => {
      if (!state.bubblesByPlayer[playerId]) return state;
      const nextBubbles = { ...state.bubblesByPlayer };
      delete nextBubbles[playerId];
      return { bubblesByPlayer: nextBubbles };
    });
  },
  clearUnread() {
    set({ unreadCount: 0 });
  },
  clearMessages() {
    clearAllBubbleTimers();
    set({ messages: [], unreadCount: 0, bubblesByPlayer: {} });
  },
}));
