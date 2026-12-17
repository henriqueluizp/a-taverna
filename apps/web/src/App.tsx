import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { HomePage } from './features/home/HomePage.js';
import { LobbyPage } from './features/lobby/LobbyPage.js';
import { GamePage } from './features/game/GamePage.js';
import { TutorialPage } from './features/tutorial/TutorialPage.js';
import { PlayableOnboardingPage } from './features/onboarding/PlayableOnboardingPage.js';
import { RankingPage } from './features/ranking/RankingPage.js';
import { SettingsPage } from './features/settings/SettingsPage.js';
import { ConnectionBanner } from './components/ConnectionBanner.js';
import { ToastContainer } from './components/ToastContainer.js';
import { useSocketSync } from './hooks/useSocketSync.js';
import { useSettingsStore } from './stores/useSettingsStore.js';
import { soundManager } from './audio/soundManager.js';
import { preloadDefaultTavernAssets } from './rendering/textureRegistry.js';
import { useTableFxStore } from './animations/tableAnimations.js';

export function App() {
  useSocketSync();
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const musicVolume = useSettingsStore((s) => s.musicVolume);
  const sfxVolume = useSettingsStore((s) => s.sfxVolume);
  const ambientVolume = useSettingsStore((s) => s.ambientVolume);
  const musicMuted = useSettingsStore((s) => s.musicMuted);
  const sfxMuted = useSettingsStore((s) => s.sfxMuted);
  const ambientMuted = useSettingsStore((s) => s.ambientMuted);
  const liveAnnouncement = useTableFxStore((s) => s.liveAnnouncement);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    void preloadDefaultTavernAssets();
    const unbind = soundManager.bindUserGestureUnlock();
    return () => {
      unbind();
      soundManager.dispose();
    };
  }, []);

  useEffect(() => {
    soundManager.syncSettings({
      musicVolume,
      sfxVolume,
      ambientVolume,
      musicMuted,
      sfxMuted,
      ambientMuted,
    });
  }, [musicVolume, sfxVolume, ambientVolume, musicMuted, sfxMuted, ambientMuted]);

  return (
    <>
      {/* Região aria-live para anúncios acessíveis de turno, ações, desafios e eventos */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      <ConnectionBanner />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/entrar/:code" element={<HomePage />} />
        <Route path="/lobby/:code" element={<LobbyPage />} />
        <Route path="/game/:code" element={<GamePage />} />
        <Route path="/como-jogar" element={<TutorialPage />} />
        <Route path="/tutorial-jogavel" element={<PlayableOnboardingPage />} />
        <Route path="/ranking" element={<RankingPage />} />
        <Route path="/configuracoes" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ToastContainer />
    </>
  );
}
