import { Howl, Howler } from 'howler';

export type SfxId =
  | 'coin-drop'
  | 'card-slide'
  | 'wood-knock'
  | 'mug-clink'
  | 'challenge-tension'
  | 'block-shield'
  | 'attack-strike'
  | 'elimination'
  | 'event-fanfare'
  | 'victory-fanfare';

export interface AudioSettingsSnapshot {
  musicVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  musicMuted: boolean;
  sfxMuted: boolean;
  ambientMuted: boolean;
}

const SFX_URLS: Record<SfxId, string> = {
  'coin-drop': '/audio/coin-drop.wav',
  'card-slide': '/audio/card-slide.wav',
  'wood-knock': '/audio/wood-knock.wav',
  'mug-clink': '/audio/mug-clink.wav',
  'challenge-tension': '/audio/challenge-tension.wav',
  'block-shield': '/audio/block-shield.wav',
  'attack-strike': '/audio/attack-strike.wav',
  elimination: '/audio/elimination.wav',
  'event-fanfare': '/audio/event-fanfare.wav',
  'victory-fanfare': '/audio/victory-fanfare.wav',
};

class SoundManager {
  private unlocked = false;
  private boundGesture = false;
  private musicHowl: Howl | null = null;
  private ambientHowl: Howl | null = null;
  private sfxHowls = new Map<SfxId, Howl>();
  private settings: AudioSettingsSnapshot = {
    musicVolume: 0.45,
    sfxVolume: 0.75,
    ambientVolume: 0.4,
    musicMuted: false,
    sfxMuted: false,
    ambientMuted: false,
  };

  private readonly handleUnlockGesture = (): void => {
    this.unlock();
  };

  /**
   * Registra desbloqueio seguro de WebAudio no primeiro gesto do usuário,
   * evitando avisos/erros de autoplay no console do navegador.
   */
  bindUserGestureUnlock(): () => void {
    if (typeof window === 'undefined' || this.boundGesture) {
      return () => undefined;
    }
    this.boundGesture = true;
    window.addEventListener('pointerdown', this.handleUnlockGesture, { capture: true, passive: true });
    window.addEventListener('keydown', this.handleUnlockGesture, { capture: true, passive: true });

    return () => {
      this.unbindUserGestureUnlock();
    };
  }

  private unbindUserGestureUnlock(): void {
    if (typeof window === 'undefined' || !this.boundGesture) return;
    this.boundGesture = false;
    window.removeEventListener('pointerdown', this.handleUnlockGesture, { capture: true });
    window.removeEventListener('keydown', this.handleUnlockGesture, { capture: true });
  }

  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    this.unbindUserGestureUnlock();

    try {
      const ctx = Howler.ctx;
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
    } catch {
      // Ambientes headless sem WebAudio
    }

    this.applyLoopState();
  }

  syncSettings(next: AudioSettingsSnapshot): void {
    this.settings = { ...next };

    const effMusic = next.musicMuted ? 0 : next.musicVolume;
    const effAmbient = next.ambientMuted ? 0 : next.ambientVolume;
    const effSfx = next.sfxMuted ? 0 : next.sfxVolume;

    if (this.musicHowl) {
      this.musicHowl.volume(effMusic * 0.45);
    }
    if (this.ambientHowl) {
      this.ambientHowl.volume(effAmbient * 0.55);
    }
    for (const howl of this.sfxHowls.values()) {
      howl.volume(effSfx);
    }

    if (this.unlocked) {
      this.applyLoopState();
    }
  }

  private ensureMusicHowl(): Howl {
    if (!this.musicHowl) {
      const eff = this.settings.musicMuted ? 0 : this.settings.musicVolume;
      this.musicHowl = new Howl({
        src: ['/audio/music-tavern.wav'],
        loop: true,
        volume: eff * 0.45,
        preload: true,
      });
    }
    return this.musicHowl;
  }

  private ensureAmbientHowl(): Howl {
    if (!this.ambientHowl) {
      const eff = this.settings.ambientMuted ? 0 : this.settings.ambientVolume;
      this.ambientHowl = new Howl({
        src: ['/audio/ambient-tavern.wav'],
        loop: true,
        volume: eff * 0.55,
        preload: true,
      });
    }
    return this.ambientHowl;
  }

  private applyLoopState(): void {
    if (!this.unlocked) return;

    const wantMusic = !this.settings.musicMuted && this.settings.musicVolume > 0.005;
    if (wantMusic) {
      const m = this.ensureMusicHowl();
      m.volume(this.settings.musicVolume * 0.45);
      if (!m.playing()) {
        m.play();
      }
    } else if (this.musicHowl?.playing()) {
      this.musicHowl.pause();
    }

    const wantAmbient = !this.settings.ambientMuted && this.settings.ambientVolume > 0.005;
    if (wantAmbient) {
      const a = this.ensureAmbientHowl();
      a.volume(this.settings.ambientVolume * 0.55);
      if (!a.playing()) {
        a.play();
      }
    } else if (this.ambientHowl?.playing()) {
      this.ambientHowl.pause();
    }
  }

  playSfx(id: SfxId): void {
    if (!this.unlocked) return;
    if (this.settings.sfxMuted || this.settings.sfxVolume <= 0.005) return;

    let howl = this.sfxHowls.get(id);
    if (!howl) {
      howl = new Howl({
        src: [SFX_URLS[id]],
        volume: this.settings.sfxVolume,
        preload: true,
      });
      this.sfxHowls.set(id, howl);
    } else {
      howl.volume(this.settings.sfxVolume);
    }

    howl.play();
  }

  dispose(): void {
    this.unbindUserGestureUnlock();
    this.musicHowl?.unload();
    this.musicHowl = null;
    this.ambientHowl?.unload();
    this.ambientHowl = null;
    for (const howl of this.sfxHowls.values()) {
      howl.unload();
    }
    this.sfxHowls.clear();
    this.unlocked = false;
  }
}

export const soundManager = new SoundManager();
