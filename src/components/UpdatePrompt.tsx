import { useEffect, useState } from 'react';

/** Avviso di aggiornamento della PWA: l'utente decide quando ricaricare (mai a metà di una ricetta). */
export function UpdatePrompt() {
  const [update, setUpdate] = useState<null | (() => Promise<void>)>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  useEffect(() => {
    if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    void import('virtual:pwa-register').then(({ registerSW }) => {
      if (cancelled) return;
      const updateSW = registerSW({
        onNeedRefresh: () => setUpdate(() => () => updateSW(true)),
        onOfflineReady: () => {
          setOfflineReady(true);
          window.setTimeout(() => setOfflineReady(false), 4000);
        },
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);
  if (update) {
    return (
      <div className="toast toast--update" role="status">
        <span>È disponibile una nuova versione di PASTATA?!</span>
        <button type="button" className="toast__action" onClick={() => void update()}>
          Aggiorna
        </button>
      </div>
    );
  }
  if (offlineReady) {
    return (
      <div className="toast toast--update" role="status">
        <span>Ricettario salvato: ora funziona anche offline.</span>
      </div>
    );
  }
  return null;
}
