/**
 * Il codice portato dal QR (`/regalo#…`). Questo modulo va importato PRIMA del router: legge il codice e lo toglie subito
 * dall'indirizzo, così non resta nella barra, nella cronologia o in uno screenshot. Il codice vive solo in memoria finché
 * non viene consegnato al server, che lo tiene in un cookie HttpOnly cifrato. Mai in localStorage o sessionStorage.
 */
let code: string | null = null;
let delivery: Promise<void> | null = null;

export function captureGiftCode(): boolean {
  if (__DEMO__ || location.pathname !== '/regalo' || location.hash.length < 2) return false;
  code = location.hash.slice(1);
  delivery = null;
  history.replaceState(history.state, '', location.pathname);
  return true;
}
captureGiftCode();

/** Consegna il codice una volta sola. Se la rete manca lo conserva in memoria, così «Riprova» funziona. */
export function deliverGiftCode(hold: (code: string) => Promise<void>): Promise<void> {
  if (code !== null) {
    const c = code;
    code = null;
    delivery = hold(c).catch((e: unknown) => {
      delivery = null;
      code ??= c;
      throw e;
    });
  }
  return delivery ?? Promise.resolve();
}
