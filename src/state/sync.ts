import type { StateKey } from '@/domain/social';
import type { Backend } from '@/lib/backend';
import { isPantryEmpty, isPantryState, pantryStore } from './pantry';
import { onPersonalDataClear } from './privacy';
import { isShoppingEmpty, isShoppingState, shoppingStore } from './shopping';
import { createStore } from './storage';

/**
 * Lista della spesa e «in casa» seguono l'account.
 * - All'accesso: se il server ha un valore lo si adotta su questo dispositivo, altrimenti si carica quello locale.
 * - A ogni modifica: un solo salvataggio rimandato (mai una richiesta per tasto premuto), subito se la pagina va in secondo piano.
 * - All'uscita: tutto fermo prima che i dati locali vengano cancellati, così una lista svuotata qui non svuota quella sul server.
 * La lista si legge all'avvio (serve in più pagine); «in casa» solo quando si apre la sua pagina: una richiesta in meno a ogni apertura.
 */
const DEBOUNCE_MS = 1500;

interface Synced {
  store: { get: () => unknown; set: (v: never) => void; subscribe: (f: () => void) => () => void };
  valid: (v: unknown) => boolean;
  empty: (v: never) => boolean;
}
const SYNCED: Record<StateKey, Synced> = {
  shopping: { store: shoppingStore, valid: isShoppingState, empty: isShoppingEmpty },
  pantry: { store: pantryStore, valid: isPantryState, empty: isPantryEmpty },
};
const KEYS = Object.keys(SYNCED) as StateKey[];
const item = (key: StateKey) => SYNCED[key];

/** Modifiche fatte qui e non ancora arrivate al server (rete assente, scheda chiusa in fretta): al prossimo avvio vincono loro. */
const dirtyStore = createStore<StateKey[]>('pastata:private:sync-dirty', [], (v): v is StateKey[] => Array.isArray(v));
const isDirty = (key: StateKey) => dirtyStore.get().includes(key);
const setDirty = (key: StateKey, on: boolean) => {
  if (isDirty(key) !== on) dirtyStore.set((d) => (on ? [...d, key] : d.filter((k) => k !== key)));
};

let session: { backend: Backend; userId: string } | null = null;
/** true mentre si adotta il valore arrivato dal server: non è una modifica da rimandare indietro. */
let applying = false;
const timers = new Map<StateKey, number>();
const pulled = new Map<StateKey, Promise<void>>();

async function push(key: StateKey): Promise<void> {
  const s = session;
  window.clearTimeout(timers.get(key));
  timers.delete(key);
  if (!s) return;
  try {
    await s.backend.putState(key, item(key).store.get());
    // Solo se nel frattempo non è cambiato altro (c'è un nuovo salvataggio in attesa) e la sessione è la stessa.
    if (session === s && !timers.has(key)) setDirty(key, false);
  } catch {
    /* resta segnato: si riprova alla prossima modifica o al prossimo avvio */
  }
}

function schedule(key: StateKey) {
  if (!session || applying) return;
  setDirty(key, true);
  window.clearTimeout(timers.get(key));
  timers.set(
    key,
    window.setTimeout(() => void push(key), DEBOUNCE_MS),
  );
}

async function pull(s: NonNullable<typeof session>, key: StateKey): Promise<void> {
  const it = item(key);
  try {
    if (isDirty(key)) return await push(key);
    const remote = await s.backend.getState(key);
    // Se intanto la persona ha cambiato qualcosa (o è uscita), vale ciò che è stato fatto qui.
    if (session !== s || isDirty(key)) return;
    if (remote && it.valid(remote.value)) {
      applying = true;
      try {
        it.store.set(remote.value as never);
      } finally {
        applying = false;
      }
    } else if (!it.empty(it.store.get() as never)) await push(key);
  } catch {
    pulled.delete(key); // offline: resta il valore locale, si riproverà
  }
}

/** Legge dal server lo stato di una chiave, una volta per sessione. Senza accesso non fa nulla. */
export function pullPersonalState(key: StateKey): Promise<void> {
  const s = session;
  if (!s) return Promise.resolve();
  let p = pulled.get(key);
  if (!p) {
    p = pull(s, key);
    pulled.set(key, p);
  }
  return p;
}

export function startPersonalSync(backend: Backend, userId: string) {
  if (session?.backend === backend && session.userId === userId) return;
  stopPersonalSync();
  session = { backend, userId };
  void pullPersonalState('shopping');
  // «In casa» si legge quando serve; ma se qui c'è una modifica non ancora salvata, parte subito.
  if (isDirty('pantry')) void pullPersonalState('pantry');
}

/** Manda subito i salvataggi in attesa (prima di uscire, o quando la pagina va in secondo piano). */
export function flushPersonalSync(): Promise<void> {
  return Promise.all([...timers.keys()].map((k) => push(k))).then(() => undefined);
}

export function stopPersonalSync() {
  timers.forEach((t) => window.clearTimeout(t));
  timers.clear();
  pulled.clear();
  session = null;
}

for (const key of KEYS) item(key).store.subscribe(() => schedule(key));
onPersonalDataClear(stopPersonalSync);
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushPersonalSync();
  });
}
