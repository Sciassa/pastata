/**
 * Regole condivise tra sito e server per gli account personali: username, avatar, ciò che gli altri vedono di una persona.
 * Il server le applica sempre; il sito le usa solo per dare un riscontro immediato.
 */

/** Avatar già pronti (le illustrazioni di PASTATA?!): nessun caricamento, nessuna foto del profilo Google mostrata ad altri. */
export const AVATARS = ['seppia', 'scimmia', 'chef', 'affamata', 'peperone', 'robiola', 'speck', 'pastata'] as const;
export type Avatar = (typeof AVATARS)[number];
export const DEFAULT_AVATAR: Avatar = 'pastata';
export const isAvatar = (v: unknown): v is Avatar => typeof v === 'string' && (AVATARS as readonly string[]).includes(v);

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
/** Minuscole, cifre, punto e trattino basso; inizia e finisce con lettera o cifra; mai due separatori di fila. */
export const USERNAME_RE = /^[a-z0-9](?:[a-z0-9]|[._](?=[a-z0-9])){2,19}$/;

/** Nomi che nessuno può prendere: ruoli, parole del sito, cose che sembrano ufficiali. */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  'admin', 'administrator', 'amministratore', 'root', 'system', 'sistema', 'staff', 'moderatore', 'mod', 'support', 'supporto',
  'help', 'aiuto', 'info', 'api', 'null', 'undefined', 'me', 'io', 'tu', 'owner', 'proprietario', 'proprietaria', 'collaboratore',
  'pastata', 'pastata.it', 'ricettario', 'regalo', 'diario', 'amici', 'profilo', 'notifiche', 'privacy', 'anonimo', 'utente',
  'google', 'cloudflare', 'ufficiale', 'official', 'everyone', 'tutti',
]);
/** Riservato a chi riceve il regalo: lo può scegliere solo l'account che lo ha riscattato. */
export const GIFT_USERNAMES: ReadonlySet<string> = new Set(['seppia']);

/** Ciò che si scrive (anche «@Mario.Rossi ») → forma unica: senza chiocciola, senza spazi, minuscolo. */
export const normalizeUsername = (raw: string): string => raw.trim().replace(/^@+/, '').toLowerCase();

export type UsernameProblem = 'short' | 'long' | 'chars' | 'reserved';
export function usernameProblem(username: string): UsernameProblem | null {
  if (username.length < USERNAME_MIN) return 'short';
  if (username.length > USERNAME_MAX) return 'long';
  if (!USERNAME_RE.test(username)) return 'chars';
  if (RESERVED_USERNAMES.has(username)) return 'reserved';
  return null;
}
export const USERNAME_HELP: Record<UsernameProblem, string> = {
  short: `Almeno ${USERNAME_MIN} caratteri.`,
  long: `Al massimo ${USERNAME_MAX} caratteri.`,
  chars: 'Solo lettere minuscole, cifre, punto e trattino basso; inizia e finisce con una lettera o una cifra.',
  reserved: 'Questo nome non si può usare: scegline un altro.',
};

/** Proposta di username a partire dal nome («Giorgio De Rossi» → «giorgio.derossi»). Può risultare occupato: decide il server. */
export function suggestUsername(name: string): string {
  const parts = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .map((p) => p.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean);
  const [first, ...rest] = parts;
  let out = first ? (rest.length ? `${first}.${rest.join('')}` : first) : '';
  out = out.slice(0, USERNAME_MAX).replace(/[._]+$/, '');
  while (out.length > 0 && out.length < USERNAME_MIN) out += '0';
  return usernameProblem(out) ? '' : out;
}

export const DISPLAY_NAME_MAX = 40;
/** Stati che il diario può conservare per account («lista della spesa», «in casa»): l'elenco è chiuso. */
export const STATE_KEYS = ['shopping', 'pantry'] as const;
export type StateKey = (typeof STATE_KEYS)[number];
