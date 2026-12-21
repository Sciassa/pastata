import { clearPersonalStores, keptStoreKeys } from './storage';

/**
 * Isolamento sul dispositivo. Quando si esce dall'account, quando l'account della sessione cambia e quando l'account
 * viene eliminato, dal dispositivo sparisce tutto ciò che è personale: raccolte, lista della spesa, «in casa», bozze,
 * diario in memoria, anteprime. Chi entra dopo sullo stesso dispositivo non trova niente di chi c'era prima.
 * Restano solo le preferenze non personali (il tema) e il catalogo pubblico.
 */

/** Chiavi che non sono di nessuno: il catalogo pubblico in copia. */
const PUBLIC_KEYS = [/^pastata:(live|demo):recipe-rows:/];
/**
 * Il backend delle prove tiene il suo finto «server» in localStorage: lo dichiara lui, da qui, così il suo nome
 * esiste solo nel build delle prove e mai in quello vero (lo controlla `check-build`).
 */
export function keepOnDevice(key: RegExp): void {
  PUBLIC_KEYS.push(key);
}
/** Di chi sono i dati personali su questo dispositivo (identificativo dell'account, mai l'email). */
const DEVICE_ACCOUNT = 'pastata:device-account';

const resetters = new Set<() => void>();
/** Lo stato tenuto in memoria (diario, notifiche, sincronizzazione) si iscrive qui per essere azzerato insieme al resto. */
export function onPersonalDataClear(fn: () => void): () => void {
  resetters.add(fn);
  return () => resetters.delete(fn);
}

export async function clearPersonalData() {
  // Prima la memoria (e i salvataggi in sospeso: una lista svuotata qui non deve svuotare quella sul server).
  resetters.forEach((r) => r());
  clearPersonalStores();
  try {
    const kept = keptStoreKeys();
    for (const k of Object.keys(localStorage)) {
      const ours = k.startsWith('pastata:') || k.startsWith('sb-');
      if (ours && !kept.has(k) && !PUBLIC_KEYS.some((re) => re.test(k))) localStorage.removeItem(k);
    }
    sessionStorage.clear();
  } catch {
    /* ignora */
  }
  if (typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith('pastata-private')).map((n) => caches.delete(n)));
    } catch {
      /* ignora */
    }
  }
}

function readDeviceAccount(): string | null {
  try {
    return localStorage.getItem(DEVICE_ACCOUNT);
  } catch {
    return null;
  }
}

/**
 * Da chiamare ogni volta che si sa con certezza chi è dentro (o che non c'è nessuno). Se sul dispositivo ci sono dati
 * di un altro account, li cancella prima che la nuova persona veda qualcosa. I dati di chi non aveva fatto l'accesso
 * (nessun account segnato) restano: sono di questo dispositivo, non di un'altra persona.
 * Restituisce true se ha cancellato.
 */
export async function adoptDeviceAccount(userId: string | null): Promise<boolean> {
  const before = readDeviceAccount();
  const changed = before !== null && before !== userId;
  if (changed) await clearPersonalData();
  try {
    if (userId) localStorage.setItem(DEVICE_ACCOUNT, userId);
    else localStorage.removeItem(DEVICE_ACCOUNT);
  } catch {
    /* ignora */
  }
  return changed;
}
