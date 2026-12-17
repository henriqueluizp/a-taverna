import { create } from 'zustand';
import type { RoomState, RoomSummary } from '@taverna/shared';

interface RoomStoreState {
  room: RoomState | null;
  publicRooms: RoomSummary[];
  setRoom: (room: RoomState | null) => void;
  setPublicRooms: (rooms: RoomSummary[]) => void;
}

export const useRoomStore = create<RoomStoreState>((set) => ({
  room: null,
  publicRooms: [],
  setRoom(room) {
    set({ room });
  },
  setPublicRooms(publicRooms) {
    set({ publicRooms });
  },
}));
