import { useEffect, useState } from 'react';

export type WakeState = 'unsupported' | 'active' | 'released' | 'denied';

/** Tiene lo schermo acceso dove il browser lo permette (Screen Wake Lock API). Si riattiva al ritorno sulla pagina. */
export function useWakeLock(enabled: boolean): WakeState {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [state, setState] = useState<WakeState>(supported ? 'released' : 'unsupported');

  useEffect(() => {
    if (!enabled || !supported) return;
    let sentinel: WakeLockSentinel | null = null;
    let alive = true;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        sentinel = await navigator.wakeLock.request('screen');
        if (!alive) {
          void sentinel.release();
          return;
        }
        setState('active');
        sentinel.addEventListener('release', () => alive && setState('released'));
      } catch {
        if (alive) setState('denied');
      }
    };
    void request();
    const onVis = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release().catch(() => {});
    };
  }, [enabled, supported]);

  return state;
}
