import { useEffect, useState } from 'react';

const FIRST_BATCH = 12;
const NEXT_BATCH = 24;
/** Quante card mostrare: le prime subito, poi altre quando la sentinella in fondo alla griglia si avvicina allo schermo. */
export function useProgressive(total: number): [number, (el: HTMLElement | null) => void] {
  const [state, setState] = useState({ total, shown: Math.min(total, FIRST_BATCH) });
  // nuova lista (filtri cambiati): si riparte dal primo blocco
  if (state.total !== total) setState({ total, shown: Math.min(total, FIRST_BATCH) });
  const shown = state.total === total ? state.shown : Math.min(total, FIRST_BATCH);
  const [sentinel, setSentinel] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!sentinel || shown >= total) return;
    if (typeof IntersectionObserver !== 'function') {
      setState({ total, shown: total });
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setState((s) => (s.total === total ? { total, shown: Math.min(total, s.shown + NEXT_BATCH) } : s));
      },
      { rootMargin: '800px 0px' },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [sentinel, shown, total]);
  return [shown, setSentinel];
}
