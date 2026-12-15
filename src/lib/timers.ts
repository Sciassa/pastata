/**
 * Timer di cucina calcolati da timestamp: se il telefono sospende la pagina, al ritorno il tempo è comunque giusto.
 * Nessuna promessa di notifiche in background: l'avviso scatta quando la pagina è visibile.
 */
export interface KitchenTimer {
  id: string;
  label: string;
  durationMs: number;
  /** Istante di fine se in corso; null se in pausa. */
  endsAt: number | null;
  /** Millisecondi restanti se in pausa. */
  remainingMs: number;
  done: boolean;
}

export function startTimer(label: string, minutes: number, now = Date.now()): KitchenTimer {
  const durationMs = Math.round(minutes * 60_000);
  return { id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`, label, durationMs, endsAt: now + durationMs, remainingMs: durationMs, done: false };
}

export function remaining(t: KitchenTimer, now = Date.now()): number {
  if (t.done) return 0;
  return t.endsAt === null ? t.remainingMs : Math.max(0, t.endsAt - now);
}

export function pauseTimer(t: KitchenTimer, now = Date.now()): KitchenTimer {
  if (t.endsAt === null || t.done) return t;
  return { ...t, endsAt: null, remainingMs: Math.max(0, t.endsAt - now) };
}

export function resumeTimer(t: KitchenTimer, now = Date.now()): KitchenTimer {
  if (t.endsAt !== null || t.done) return t;
  return { ...t, endsAt: now + t.remainingMs };
}

export function addTime(t: KitchenTimer, ms: number, now = Date.now()): KitchenTimer {
  if (t.done) return { ...t, done: false, endsAt: now + ms, remainingMs: ms, durationMs: t.durationMs + ms };
  return t.endsAt === null ? { ...t, remainingMs: t.remainingMs + ms } : { ...t, endsAt: t.endsAt + ms };
}

/** Segna come concluso ciò che è scaduto. Restituisce l'elenco aggiornato e quelli appena scaduti. */
export function tick(list: KitchenTimer[], now = Date.now()): { list: KitchenTimer[]; finished: KitchenTimer[] } {
  const finished: KitchenTimer[] = [];
  const next = list.map((t) => {
    if (!t.done && t.endsAt !== null && t.endsAt <= now) {
      const d = { ...t, done: true, remainingMs: 0 };
      finished.push(d);
      return d;
    }
    return t;
  });
  return { list: finished.length ? next : list, finished };
}

export function formatClock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
