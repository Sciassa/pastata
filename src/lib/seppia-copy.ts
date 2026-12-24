import { BackendError } from '@/lib/backend/types';

/** Copia di sicurezza su questo dispositivo delle modifiche non ancora arrivate al server (sparisce uscendo dall'account). */
export const seppiaCopyKey = (id: string) => `pastata:private:seppia-bozza:${id}`;

export function forgetSeppiaCopy(id: string) {
  try {
    localStorage.removeItem(seppiaCopyKey(id));
  } catch {
    /* ignora */
  }
}

/** La ricetta non c'è già più (eliminata da un altro dispositivo, o la risposta precedente si è persa). */
export const isGone = (e: unknown): boolean => e instanceof BackendError && e.detail.code === 'not_found';
