import { useSyncExternalStore } from 'react';
import type { Backend } from '@/lib/backend';
import { onPersonalDataClear } from './privacy';

/**
 * Numero delle notifiche non lette, per il segno sull'icona dell'account.
 * Nessun polling: si aggiorna all'avvio, dopo le azioni e quando la finestra torna visibile, e comunque
 * al massimo una volta ogni due minuti (ogni lettura è una richiesta al server).
 */
export const UNREAD_MIN_INTERVAL_MS = 120_000;

let count = 0;
let backend: Backend | null = null;
let last = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

export function setUnread(n: number) {
  const next = Math.max(0, Math.floor(n) || 0);
  if (next === count) return;
  count = next;
  emit();
}

/** All'avvio il numero arriva insieme al profilo: nessuna richiesta in più. */
export function startUnread(b: Backend, initial: number) {
  backend = b;
  last = Date.now();
  setUnread(initial);
}
export function stopUnread() {
  backend = null;
  last = 0;
  setUnread(0);
}

/** Chiede il numero al server solo se sono passati almeno due minuti dall'ultima volta. */
export async function refreshUnread(): Promise<void> {
  const b = backend;
  if (!b || Date.now() - last < UNREAD_MIN_INTERVAL_MS) return;
  last = Date.now();
  try {
    const n = await b.unreadCount();
    if (backend === b) setUnread(n);
  } catch {
    /* offline: resta l'ultimo numero noto */
  }
}

export function useUnread(): number {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => count,
    () => count,
  );
}

onPersonalDataClear(stopUnread);
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshUnread();
  });
}
