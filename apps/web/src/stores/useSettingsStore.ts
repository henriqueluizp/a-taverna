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
  setMusicMuted: (muted: boolean) => void;
  setSfxMuted: (muted: boolean) => void;
  setAmbientMuted: (muted: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  setOnboardingCompleted: (completed: boolean) => void;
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
    set({ musicVolume: clamped, ...(clamped > 0 ? { musicMuted: false } : {}) });
    persist({ ...get(), musicVolume: clamped, ...(clamped > 0 ? { musicMuted: false } : {}) });
  },
  setSfxVolume(sfxVolume) {
    const clamped = Math.max(0, Math.min(1, sfxVolume));
    set({ sfxVolume: clamped, ...(clamped > 0 ? { sfxMuted: false } : {}) });
    persist({ ...get(), sfxVolume: clamped, ...(clamped > 0 ? { sfxMuted: false } : {}) });
  },
  setAmbientVolume(ambientVolume) {
    const clamped = Math.max(0, Math.min(1, ambientVolume));
    set({ ambientVolume: clamped, ...(clamped > 0 ? { ambientMuted: false } : {}) });
    persist({ ...get(), ambientVolume: clamped, ...(clamped > 0 ? { ambientMuted: false } : {}) });
  },
  setMusicMuted(musicMuted) {
    set({ musicMuted });
    persist({ ...get(), musicMuted });
  },
  setSfxMuted(sfxMuted) {
    set({ sfxMuted });
    persist({ ...get(), sfxMuted });
  },
  setAmbientMuted(ambientMuted) {
    set({ ambientMuted });
    persist({ ...get(), ambientMuted });
  },
  setReducedMotion(reducedMotion) {
    set({ reducedMotion });
    persist({ ...get(), reducedMotion });
  },
  setOnboardingCompleted(onboardingCompleted) {
    set({ onboardingCompleted });
    persist({ ...get(), onboardingCompleted });
  },
}));
