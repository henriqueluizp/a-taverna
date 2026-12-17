import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { HomePage } from './features/home/HomePage.js';
import { LobbyPage } from './features/lobby/LobbyPage.js';
import { GamePage } from './features/game/GamePage.js';
import { TutorialPage } from './features/tutorial/TutorialPage.js';
import { RankingPage } from './features/ranking/RankingPage.js';
import { SettingsPage } from './features/settings/SettingsPage.js';
import { ConnectionBanner } from './components/ConnectionBanner.js';
import { ToastContainer } from './components/ToastContainer.js';
import { useSocketSync } from './hooks/useSocketSync.js';
import { useSettingsStore } from './stores/useSettingsStore.js';

export function App() {
  useSocketSync();
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
  }, [reducedMotion]);

  return (
    <>
      <ConnectionBanner />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/entrar/:code" element={<HomePage />} />
        <Route path="/lobby/:code" element={<LobbyPage />} />
        <Route path="/game/:code" element={<GamePage />} />
        <Route path="/como-jogar" element={<TutorialPage />} />
        <Route path="/ranking" element={<RankingPage />} />
        <Route path="/configuracoes" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ToastContainer />
    </>
  );
}
