import { useEffect, useState } from 'react';
import { useTableFxStore, type ShakeIntensity } from './tableAnimations.js';

export function useTableShake(reducedMotion: boolean): string {
  const shake = useTableFxStore((s) => s.shake);
  const [activeShake, setActiveShake] = useState<ShakeIntensity | null>(null);

  useEffect(() => {
    if (!shake || reducedMotion) {
      setActiveShake(null);
      return;
    }

    setActiveShake(shake.intensity);
    const duration = shake.intensity === 'heavy' ? 350 : 270;
    const timer = window.setTimeout(() => {
      setActiveShake(null);
    }, duration);

    return () => {
      window.clearTimeout(timer);
    };
  }, [shake, reducedMotion]);

  if (!activeShake || reducedMotion) return '';
  return activeShake === 'heavy' ? 'tavern-shake-heavy' : 'tavern-shake-light';
}
