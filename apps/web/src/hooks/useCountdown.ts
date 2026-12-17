import { useEffect, useState } from 'react';

export function useCountdown(deadlineMs: number | null): {
  remainingMs: number;
  remainingSeconds: number;
  isUrgent: boolean;
} {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!deadlineMs) return;
    setNow(Date.now());
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 200);
    return () => window.clearInterval(id);
  }, [deadlineMs]);

  if (!deadlineMs) {
    return { remainingMs: 0, remainingSeconds: 0, isUrgent: false };
  }

  const remainingMs = Math.max(0, deadlineMs - now);
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  return {
    remainingMs,
    remainingSeconds,
    isUrgent: remainingSeconds > 0 && remainingSeconds <= 5,
  };
}
