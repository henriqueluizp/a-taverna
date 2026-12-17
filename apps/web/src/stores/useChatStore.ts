import { create } from 'zustand';
import type { ChatMessage } from '@taverna/shared';

interface ChatStoreState {
  messages: ChatMessage[];
  unreadCount: number;
  addMessage: (msg: ChatMessage, markUnread?: boolean) => void;
  clearUnread: () => void;
  clearMessages: () => void;
}

export const useChatStore = create<ChatStoreState>((set) => ({
  messages: [],
  unreadCount: 0,
  addMessage(msg, markUnread = false) {
    set((state) => {
      if (state.messages.some((m) => m.id === msg.id)) return state;
      const next = [...state.messages, msg].slice(-120);
      return {
        messages: next,
        unreadCount: markUnread ? state.unreadCount + 1 : state.unreadCount,
      };
    });
  },
  clearUnread() {
    set({ unreadCount: 0 });
  },
  clearMessages() {
    set({ messages: [], unreadCount: 0 });
  },
}));
