import { create } from 'zustand';
import type { PlayerId, RoomCode } from '@taverna/shared';
import {
  getOrCreateDeviceToken,
  getStoredSessionToken,
  saveSessionToken,
} from '../services/storage.js';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface SessionState {
  deviceToken: string;
  sessionToken: string | null;
  playerId: PlayerId | null;
  roomCode: RoomCode | null;
  connectionStatus: ConnectionStatus;
  setConnectionStatus: (status: ConnectionStatus) => void;
  setSessionRestored: (data: {
    playerId: PlayerId;
    roomCode: RoomCode | null;
    sessionToken?: string;
  }) => void;
  clearRoom: () => void;
  clearSessionToken: () => void;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  deviceToken: getOrCreateDeviceToken(),
  sessionToken: getStoredSessionToken(),
  playerId: null,
  roomCode: null,
  connectionStatus: 'connecting',
  setConnectionStatus(connectionStatus) {
    set({ connectionStatus });
  },
  setSessionRestored({ playerId, roomCode, sessionToken }) {
    const nextToken = sessionToken ?? get().sessionToken;
    if (sessionToken) {
      saveSessionToken(sessionToken);
    }
    set({
      playerId,
      roomCode,
      sessionToken: nextToken,
    });
  },
  clearRoom() {
    set({ roomCode: null });
  },
  clearSessionToken() {
    saveSessionToken(null);
    set({ sessionToken: null });
  },
}));
