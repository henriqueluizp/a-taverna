const DEVICE_TOKEN_KEY = 'taverna:deviceToken';
const SESSION_TOKEN_KEY = 'taverna:sessionToken';
const SETTINGS_KEY = 'taverna:settings';

function generateRandomHex(bytes = 24): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i += 1) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateActionId(): string {
  return `act_${Date.now().toString(36)}_${generateRandomHex(8)}`;
}

export function getOrCreateDeviceToken(): string {
  try {
    const existing = localStorage.getItem(DEVICE_TOKEN_KEY);
    if (existing && existing.length >= 16) return existing;
    const created = `dev_${generateRandomHex(20)}`;
    localStorage.setItem(DEVICE_TOKEN_KEY, created);
    return created;
  } catch {
    return `dev_${generateRandomHex(20)}`;
  }
}

export function getStoredSessionToken(): string | null {
  try {
    const token = localStorage.getItem(SESSION_TOKEN_KEY);
    return token && token.length >= 16 ? token : null;
  } catch {
    return null;
  }
}

export function saveSessionToken(token: string | null): void {
  try {
    if (!token) {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    } else {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    }
  } catch {
    // storage indisponível (modo privado restrito)
  }
}

export interface PersistedSettings {
  nickname: string;
  avatar: string;
  musicVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  musicMuted: boolean;
  sfxMuted: boolean;
  ambientMuted: boolean;
  reducedMotion: boolean;
  onboardingCompleted: boolean;
}

export const DEFAULT_SETTINGS: PersistedSettings = {
  nickname: 'Aventureiro',
  avatar: 'aventureiro',
  musicVolume: 0.45,
  sfxVolume: 0.75,
  ambientVolume: 0.4,
  musicMuted: false,
  sfxMuted: false,
  ambientMuted: false,
  reducedMotion: false,
  onboardingCompleted: false,
};

export function loadPersistedSettings(): PersistedSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PersistedSettings>;
    return {
      nickname:
        typeof parsed.nickname === 'string' && parsed.nickname.trim().length >= 2
          ? parsed.nickname.trim().slice(0, 20)
          : DEFAULT_SETTINGS.nickname,
      avatar: typeof parsed.avatar === 'string' ? parsed.avatar : DEFAULT_SETTINGS.avatar,
      musicVolume:
        typeof parsed.musicVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.musicVolume))
          : DEFAULT_SETTINGS.musicVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.sfxVolume))
          : DEFAULT_SETTINGS.sfxVolume,
      ambientVolume:
        typeof parsed.ambientVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.ambientVolume))
          : DEFAULT_SETTINGS.ambientVolume,
      musicMuted:
        typeof parsed.musicMuted === 'boolean'
          ? parsed.musicMuted
          : DEFAULT_SETTINGS.musicMuted,
      sfxMuted:
        typeof parsed.sfxMuted === 'boolean' ? parsed.sfxMuted : DEFAULT_SETTINGS.sfxMuted,
      ambientMuted:
        typeof parsed.ambientMuted === 'boolean'
          ? parsed.ambientMuted
          : DEFAULT_SETTINGS.ambientMuted,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : DEFAULT_SETTINGS.reducedMotion,
      onboardingCompleted:
        typeof parsed.onboardingCompleted === 'boolean'
          ? parsed.onboardingCompleted
          : DEFAULT_SETTINGS.onboardingCompleted,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function savePersistedSettings(settings: PersistedSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
