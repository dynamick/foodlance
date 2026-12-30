import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Turns `idle` on after `timeoutMs` without calls to `wake()`.
 * Used to stop the camera stream when nobody is framing a plate, to save
 * battery and avoid overheating (design doc §8.2).
 */
export function useIdleTimeout(timeoutMs: number) {
  const [idle, setIdle] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const wake = useCallback(() => {
    setIdle(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setIdle(true), timeoutMs);
  }, [timeoutMs]);

  useEffect(() => {
    wake();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [wake]);

  return { idle, wake };
}
