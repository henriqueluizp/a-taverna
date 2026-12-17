import { useEffect, useRef, useState } from 'react';

interface AnimatedStatValueProps {
  value: number;
  prefix?: string;
  toneMode?: 'coins' | 'suspicion';
  reducedMotion?: boolean;
  className?: string;
}

export function AnimatedStatValue({
  value,
  prefix = '',
  toneMode = 'coins',
  reducedMotion = false,
  className = '',
}: AnimatedStatValueProps) {
  const prevRef = useRef<number>(value);
  const [pulse, setPulse] = useState<{ key: number; tone: 'gold' | 'danger' } | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = value;
    if (reducedMotion || prev === value) return;

    const increased = value > prev;
    const tone: 'gold' | 'danger' =
      toneMode === 'coins' ? (increased ? 'gold' : 'danger') : increased ? 'danger' : 'gold';

    setPulse((curr) => ({ key: (curr?.key ?? 0) + 1, tone }));

    const timer = window.setTimeout(() => {
      setPulse(null);
    }, 440);

    return () => {
      window.clearTimeout(timer);
    };
  }, [value, toneMode, reducedMotion]);

  const animClass =
    pulse && !reducedMotion
      ? pulse.tone === 'gold'
        ? 'tavern-stat-pulse-gold'
        : 'tavern-stat-pulse-danger'
      : '';

  return (
    <span key={pulse?.key ?? 0} className={`tabular-nums ${animClass} ${className}`}>
      {prefix}
      {value}
    </span>
  );
}
