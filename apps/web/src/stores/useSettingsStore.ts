import { create } from 'zustand';
import {
  loadPersistedSettings,
  savePersistedSettings,
  type PersistedSettings,
} from '../services/storage.js';

interface SettingsState extends PersistedSettings {
  setNickname: (nickname: string) => void;
  setAvatar: (avatar: string) => void;
  setMusicVolume: (volume: number) => void;
  setSfxVolume: (volume: number) => void;
  setAmbientVolume: (volume: number) => void;
  setReducedMotion: (reduced: boolean) => void;
}

function persist(next: PersistedSettings) {
  savePersistedSettings(next);
}

const initial = loadPersistedSettings();

export const useSettingsStore = create<SettingsState>((set, get) => ({
  ...initial,
  setNickname(nickname) {
    const clean = nickname.slice(0, 20);
    set({ nickname: clean });
    persist({ ...get(), nickname: clean });
  },
  setAvatar(avatar) {
    set({ avatar });
    persist({ ...get(), avatar });
  },
  setMusicVolume(musicVolume) {
    const clamped = Math.max(0, Math.min(1, musicVolume));
    set({ musicVolume: clamped });
    persist({ ...get(), musicVolume: clamped });
  },
  setSfxVolume(sfxVolume) {
    const clamped = Math.max(0, Math.min(1, sfxVolume));
    set({ sfxVolume: clamped });
    persist({ ...get(), sfxVolume: clamped });
  },
  setAmbientVolume(ambientVolume) {
    const clamped = Math.max(0, Math.min(1, ambientVolume));
    set({ ambientVolume: clamped });
    persist({ ...get(), ambientVolume: clamped });
  },
  setReducedMotion(reducedMotion) {
    set({ reducedMotion });
    persist({ ...get(), reducedMotion });
  },
}));
