/**
 * Codice monouso che trasferisce la gestione del ricettario. Viaggia soltanto dentro un QR.
 * - 32 caratteri da un alfabeto di 32 simboli: 160 bit casuali. Nel database c'è solo l'impronta SHA-256: chi leggesse
 *   D1 non risale al codice, e con 160 bit non può nemmeno cercarlo per tentativi.
 * - L'impronta include l'ambiente. In più i codici di prova iniziano con TEST e la produzione li rifiuta subito.
 * - Il QR lo crea `npm run gift:qr` sul computer di chi gestisce il sito: il codice non passa da nessuna pagina web.
 * - Nel QR il codice sta dopo «#»: il browser non lo invia al server quando apre la pagina, quindi non finisce in
 *   registri, anteprime di link o crawler. La pagina lo consegna con una POST e lo toglie dall'indirizzo.
 * Usato dal Worker e dagli script operativi (Web Crypto c'è in entrambi).
 */
type Where = { ENVIRONMENT: string };
const isProduction = (env: Where) => env.ENVIRONMENT === 'production';

export const GIFT_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LEN = 32;
const TEST_PREFIX = 'TEST';
/** La pagina che riceve il QR. */
export const GIFT_PATH = '/regalo';

export function generateGiftCode(env: Where): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  // 256 è multiplo di 32: nessuna distorsione nel prendere 5 bit per byte.
  const raw = [...bytes].map((b) => GIFT_ALPHABET[b & 31]).join('');
  return (isProduction(env) ? '' : TEST_PREFIX) + raw;
}

/** Il codice se la forma è quella giusta per questo ambiente, altrimenti null. */
export function readGiftCode(env: Where, input: string): string | null {
  const test = input.length === TEST_PREFIX.length + CODE_LEN && input.startsWith(TEST_PREFIX);
  if (test && isProduction(env)) return null;
  const body = test ? input.slice(TEST_PREFIX.length) : input;
  return body.length === CODE_LEN && [...body].every((c) => GIFT_ALPHABET.includes(c)) ? input : null;
}

export async function giftHash(env: Where, code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`pastata-gift:v2:${env.ENVIRONMENT}:${code}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const giftUrl = (origin: string, code: string): string => `${origin}${GIFT_PATH}#${code}`;
