/**
 * Account personali, amici, ricordi condivisi, notifiche e stato personale senza server: le stesse regole del Worker,
 * tenute nel browser. Le usano la demo (IndexedDB) e i test dell'interfaccia (memoria); la versione vera parla con
 * l'API e questo file non entra nel suo pacchetto.
 *
 * Modulo puro: ogni funzione riceve lo stato e chi sta agendo, controlla i permessi e modifica lo stato.
 * Chi lo usa decide dove salvarlo. Le funzioni che tolgono foto restituiscono i percorsi dei file da cancellare.
 *
 * Regola di fondo: ogni contenuto ha un solo proprietario e nasce privato. Il ruolo nel ricettario qui non esiste
 * nemmeno: nessuna funzione lo guarda, quindi non può aprire nulla.
 */
import { SERVINGS_MAX, SERVINGS_MIN, byMemoryDate } from '@/domain/diary';
import { DEFAULT_AVATAR, DISPLAY_NAME_MAX, GIFT_USERNAMES, STATE_KEYS, USERNAME_HELP, isAvatar, normalizeUsername, usernameProblem, type Avatar, type StateKey } from '@/domain/social';
import {
  BackendError,
  type AppNotification,
  type CollectionKind,
  type DiaryEntry,
  type DiaryEntryInput,
  type DiaryPhoto,
  type DiaryRating,
  type FriendsOverview,
  type MemoryInvite,
  type MemoryPerson,
  type NotificationKind,
  type Person,
  type PersonCard,
  type Profile,
  type Relation,
  type SessionUser,
} from './types';

export interface LocalUser {
  id: string;
  email: string;
  username: string | null;
  displayName: string;
  avatar: Avatar;
  joinedAt: string;
}
export interface LocalRating {
  participant: string;
  score: number;
  /** Chi ha messo il voto. */
  by: string;
}
export interface LocalPhoto {
  id: string;
  path: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
  caption: string | null;
  /** Chi l'ha caricata (null: quell'account non c'è più). */
  by: string | null;
  createdAt: string;
}
export interface LocalMemoryPerson {
  userId: string;
  status: MemoryPerson['status'];
  invitedAt: string;
}
export interface LocalEntry {
  id: string;
  ownerId: string;
  number: number;
  recipeId: string | null;
  customTitle: string | null;
  cookedOn: string | null;
  datePrecision: DiaryEntry['datePrecision'];
  participants: string[];
  servings: number | null;
  notes: string | null;
  changes: string | null;
  wouldRedo: DiaryEntry['wouldRedo'];
  createdAt: string;
  updatedAt: string;
  ratings: LocalRating[];
  photos: LocalPhoto[];
  people: LocalMemoryPerson[];
  /** Fa parte del regalo: chi lo riscatta lo riceve condiviso. */
  gift?: boolean;
}
export interface LocalFriendship {
  /** Sempre a < b: una riga sola per coppia. */
  a: string;
  b: string;
  status: 'pending' | 'accepted';
  requestedBy: string;
  at: string;
}
export interface LocalNotification {
  id: string;
  userId: string;
  kind: NotificationKind;
  at: string;
  read: boolean;
  fromId: string | null;
  entryId: string | null;
}

export interface SocialStore {
  users: LocalUser[];
  friendships: LocalFriendship[];
  blocks: Array<{ blocker: string; blocked: string }>;
  entries: LocalEntry[];
  notifications: LocalNotification[];
  personal: Array<{ userId: string; key: StateKey; value: unknown; updatedAt: string }>;
  collections: Array<{ userId: string; recipeId: string; kind: CollectionKind }>;
}

export const emptySocial = (): SocialStore => ({ users: [], friendships: [], blocks: [], entries: [], notifications: [], personal: [], collections: [] });

export const MAX_MEMORY_PEOPLE = 12;
export const MAX_PARTICIPANTS = 12;
const SERVINGS_RANGE = [SERVINGS_MIN, SERVINGS_MAX] as const;

const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const invalid = (m: string) => new BackendError(m, 'invalid');
const forbidden = (m = 'Non hai i permessi per questa operazione.') => new BackendError(m, 'forbidden');
const notFound = () => new BackendError('Nessuno con questo username.', 'invalid', { code: 'not_found' });
const goneMemory = () => new BackendError('Questo ricordo non c’è più, oppure non è condiviso con te.', 'invalid', { code: 'not_found' });

/* ---------- persone ---------- */

const byId = (s: SocialStore, id: string | null | undefined) => (id ? s.users.find((u) => u.id === id) : undefined);
const byUsername = (s: SocialStore, raw: string) => {
  const name = normalizeUsername(raw);
  return name ? s.users.find((u) => u.username === name) : undefined;
};
function me(s: SocialStore, uid: string | null | undefined): LocalUser {
  const u = byId(s, uid);
  if (!u) throw new BackendError('Accesso richiesto.', 'auth');
  return u;
}
/** Amici e ricordi condivisi chiedono un profilo completo: senza username nessuno può trovarti né invitarti. */
function onboarded(s: SocialStore, uid: string | null | undefined): LocalUser {
  const u = me(s, uid);
  if (!u.username) throw forbidden('Prima scegli come ti chiamiamo in cucina.');
  return u;
}
const toPerson = (u: LocalUser | undefined): Person | null => (u?.username ? { username: u.username, displayName: u.displayName, avatar: u.avatar } : null);
const byName = (a: Person, b: Person) => a.displayName.localeCompare(b.displayName, 'it') || a.username.localeCompare(b.username);

/** Crea l'account al primo accesso (come fa il server con Google). Non tocca un account che esiste già. */
export function ensureUser(s: SocialStore, u: SessionUser, opts: { username?: string | null; avatar?: Avatar } = {}): LocalUser {
  const cur = byId(s, u.id);
  if (cur) return cur;
  const displayName = (u.name?.trim() || u.email.split('@')[0] || 'Senza nome').slice(0, DISPLAY_NAME_MAX);
  const user: LocalUser = { id: u.id, email: u.email, username: opts.username ?? null, displayName, avatar: opts.avatar ?? DEFAULT_AVATAR, joinedAt: now() };
  s.users.push(user);
  return user;
}

/** Username libero a partire da una base («owner» è riservato → «owner1»; se occupato → «mario2», «mario3»…). */
export function freeUsername(s: SocialStore, base: string): string {
  let root = normalizeUsername(base).replace(/[^a-z0-9._]/g, '').replace(/^[._]+|[._]+$/g, '').replace(/[._]{2,}/g, '.').slice(0, 16);
  while (root.length < 3) root += '0';
  for (let i = 0; i < 1000; i++) {
    const name = i === 0 ? root : `${root}${i}`;
    if (!usernameProblem(name) && !GIFT_USERNAMES.has(name) && !s.users.some((u) => u.username === name)) return name;
  }
  return `cuoco${Date.now() % 100000}`;
}

export function profileOf(s: SocialStore, uid: string | null | undefined): Profile | null {
  const u = byId(s, uid);
  return u ? { username: u.username, displayName: u.displayName, avatar: u.avatar, joinedAt: u.joinedAt } : null;
}

/** `gift`: questo account ha riscattato il regalo (solo lui può chiamarsi come i nomi riservati al regalo). */
export function updateProfile(s: SocialStore, uid: string | null, patch: Partial<Pick<Profile, 'username' | 'displayName' | 'avatar'>>, opts: { gift?: boolean } = {}): Profile {
  const u = me(s, uid);
  if (patch.displayName !== undefined) {
    const name = String(patch.displayName).trim().replace(/\s+/g, ' ');
    if (!name || name.length > DISPLAY_NAME_MAX) throw invalid(`Il nome deve avere da 1 a ${DISPLAY_NAME_MAX} caratteri.`);
    u.displayName = name;
  }
  if (patch.avatar !== undefined) {
    if (!isAvatar(patch.avatar)) throw invalid('Avatar sconosciuto.');
    u.avatar = patch.avatar;
  }
  if (patch.username !== undefined && patch.username !== u.username) {
    const name = normalizeUsername(String(patch.username ?? ''));
    const problem = usernameProblem(name);
    if (problem) throw invalid(USERNAME_HELP[problem]);
    if (GIFT_USERNAMES.has(name) && !opts.gift) throw new BackendError('Questo username è già preso.', 'conflict');
    if (s.users.some((x) => x.username === name && x.id !== u.id)) throw new BackendError('Questo username è già preso.', 'conflict');
    u.username = name;
  }
  return profileOf(s, u.id)!;
}

/* ---------- amici e blocchi ---------- */

const pair = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x]);
const friendship = (s: SocialStore, x: string, y: string) => {
  const [a, b] = pair(x, y);
  return s.friendships.find((f) => f.a === a && f.b === b);
};
const dropFriendship = (s: SocialStore, x: string, y: string) => {
  const [a, b] = pair(x, y);
  s.friendships = s.friendships.filter((f) => !(f.a === a && f.b === b));
};
const blocks = (s: SocialStore, blocker: string, blocked: string) => s.blocks.some((k) => k.blocker === blocker && k.blocked === blocked);
const blockedEither = (s: SocialStore, x: string, y: string) => blocks(s, x, y) || blocks(s, y, x);
const areFriends = (s: SocialStore, x: string, y: string) => friendship(s, x, y)?.status === 'accepted';

function relationOf(s: SocialStore, uid: string, other: string): Relation {
  if (uid === other) return 'self';
  if (blocks(s, uid, other)) return 'blocked';
  const f = friendship(s, uid, other);
  if (!f) return 'none';
  if (f.status === 'accepted') return 'friends';
  return f.requestedBy === uid ? 'sent' : 'received';
}

function notify(s: SocialStore, userId: string, kind: NotificationKind, fromId: string, entryId: string | null = null) {
  // Una sola notifica non letta dello stesso tipo, dalla stessa persona, per lo stesso ricordo: dieci foto non fanno dieci avvisi.
  if (s.notifications.some((n) => n.userId === userId && n.kind === kind && n.fromId === fromId && n.entryId === entryId && !n.read)) return;
  s.notifications.push({ id: uuid(), userId, kind, at: now(), read: false, fromId, entryId });
}
const dropNotifications = (s: SocialStore, match: (n: LocalNotification) => boolean) => {
  s.notifications = s.notifications.filter((n) => !match(n));
};

export function friendsOverview(s: SocialStore, uid: string | null): FriendsOverview {
  const u = me(s, uid);
  const out: FriendsOverview = { friends: [], received: [], sent: [], blocked: [] };
  for (const f of s.friendships) {
    if (f.a !== u.id && f.b !== u.id) continue;
    const other = toPerson(byId(s, f.a === u.id ? f.b : f.a));
    if (!other) continue;
    if (f.status === 'accepted') out.friends.push(other);
    else if (f.requestedBy === u.id) out.sent.push(other);
    else out.received.push(other);
  }
  for (const k of s.blocks) {
    if (k.blocker !== u.id) continue;
    const other = toPerson(byId(s, k.blocked));
    if (other) out.blocked.push(other);
  }
  out.friends.sort(byName);
  out.received.sort(byName);
  out.sent.sort(byName);
  out.blocked.sort(byName);
  return out;
}

/** Ricerca per username esatto. Chi mi ha bloccato per me non esiste. */
export function findPerson(s: SocialStore, uid: string | null, raw: string): PersonCard | null {
  const u = me(s, uid);
  const other = byUsername(s, raw);
  const p = toPerson(other);
  if (!other || !p) return null;
  if (blocks(s, other.id, u.id)) return null;
  return { ...p, relation: relationOf(s, u.id, other.id) };
}

function target(s: SocialStore, u: LocalUser, raw: string): LocalUser {
  const other = byUsername(s, raw);
  if (!other || blocks(s, other.id, u.id)) throw notFound();
  if (other.id === u.id) throw invalid('Questo sei tu.');
  return other;
}

export function requestFriend(s: SocialStore, uid: string | null, raw: string): Relation {
  const u = onboarded(s, uid);
  const other = target(s, u, raw);
  if (blocks(s, u.id, other.id)) throw forbidden('Hai bloccato questa persona: sbloccala, se vuoi chiederle l’amicizia.');
  const f = friendship(s, u.id, other.id);
  if (f?.status === 'accepted') return 'friends';
  if (f && f.requestedBy === u.id) return 'sent';
  if (f) {
    // Due richieste incrociate: diventiamo amici subito.
    f.status = 'accepted';
    f.at = now();
    dropNotifications(s, (n) => n.userId === u.id && n.kind === 'friend_request' && n.fromId === other.id);
    notify(s, other.id, 'friend_accepted', u.id);
    return 'friends';
  }
  const [a, b] = pair(u.id, other.id);
  s.friendships.push({ a, b, status: 'pending', requestedBy: u.id, at: now() });
  notify(s, other.id, 'friend_request', u.id);
  return 'sent';
}

export function answerFriend(s: SocialStore, uid: string | null, raw: string, accept: boolean) {
  const u = onboarded(s, uid);
  const other = target(s, u, raw);
  const f = friendship(s, u.id, other.id);
  if (!f || f.status !== 'pending' || f.requestedBy !== other.id) throw invalid('Questa richiesta non c’è più.');
  dropNotifications(s, (n) => n.userId === u.id && n.kind === 'friend_request' && n.fromId === other.id);
  if (accept) {
    f.status = 'accepted';
    f.at = now();
    notify(s, other.id, 'friend_accepted', u.id);
  } else dropFriendship(s, u.id, other.id);
}

export function cancelFriendRequest(s: SocialStore, uid: string | null, raw: string) {
  const u = me(s, uid);
  const other = target(s, u, raw);
  const f = friendship(s, u.id, other.id);
  if (!f || f.status !== 'pending' || f.requestedBy !== u.id) return;
  dropFriendship(s, u.id, other.id);
  dropNotifications(s, (n) => n.userId === other.id && n.kind === 'friend_request' && n.fromId === u.id);
}

/** Via l'amicizia: gli inviti in sospeso tra i due si annullano, i ricordi già accettati restano. */
export function removeFriend(s: SocialStore, uid: string | null, raw: string) {
  const u = me(s, uid);
  const other = target(s, u, raw);
  if (!areFriends(s, u.id, other.id)) return;
  dropFriendship(s, u.id, other.id);
  for (const e of s.entries) {
    const guest = e.ownerId === u.id ? other.id : e.ownerId === other.id ? u.id : null;
    if (!guest) continue;
    const before = e.people.length;
    e.people = e.people.filter((p) => !(p.userId === guest && p.status === 'invited'));
    if (e.people.length !== before) dropNotifications(s, (n) => n.userId === guest && n.kind === 'memory_invite' && n.entryId === e.id);
  }
}

/** Toglie una persona da un ricordo: accesso, foto e voti che ci aveva messo. Restituisce i file da cancellare. */
function detach(s: SocialStore, e: LocalEntry, userId: string): string[] {
  e.people = e.people.filter((p) => p.userId !== userId);
  const gone = e.photos.filter((p) => p.by === userId).map((p) => p.path);
  e.photos = e.photos.filter((p) => p.by !== userId);
  e.ratings = e.ratings.filter((r) => r.by !== userId);
  dropNotifications(s, (n) => n.entryId === e.id && (n.userId === userId || n.fromId === userId));
  return gone;
}

/** Via amicizia, richieste, inviti e ricordi condivisi tra i due, in entrambi i sensi; e non si possono ricreare. */
export function blockPerson(s: SocialStore, uid: string | null, raw: string): string[] {
  const u = me(s, uid);
  const other = byUsername(s, raw);
  if (!other) throw notFound();
  if (other.id === u.id) throw invalid('Questo sei tu.');
  if (!blocks(s, u.id, other.id)) s.blocks.push({ blocker: u.id, blocked: other.id });
  dropFriendship(s, u.id, other.id);
  const gone: string[] = [];
  for (const e of s.entries) {
    if (e.ownerId === u.id) gone.push(...detach(s, e, other.id));
    else if (e.ownerId === other.id) gone.push(...detach(s, e, u.id));
  }
  dropNotifications(s, (n) => (n.userId === u.id && n.fromId === other.id) || (n.userId === other.id && n.fromId === u.id));
  return gone;
}

export function unblockPerson(s: SocialStore, uid: string | null, raw: string) {
  const u = me(s, uid);
  const other = byUsername(s, raw);
  if (!other) return;
  s.blocks = s.blocks.filter((k) => !(k.blocker === u.id && k.blocked === other.id));
}

/* ---------- diario e ricordi condivisi ---------- */

const accepted = (e: LocalEntry, uid: string) => e.people.some((p) => p.userId === uid && p.status === 'accepted');
const canRead = (e: LocalEntry, uid: string) => e.ownerId === uid || accepted(e, uid);

function readable(s: SocialStore, uid: string | null, entryId: string): { u: LocalUser; e: LocalEntry } {
  const u = me(s, uid);
  const e = s.entries.find((x) => x.id === entryId);
  // Un ricordo che non posso leggere per me non esiste: stessa risposta, per non rivelarne l'esistenza.
  if (!e || !canRead(e, u.id)) throw goneMemory();
  return { u, e };
}
function owned(s: SocialStore, uid: string | null, entryId: string): { u: LocalUser; e: LocalEntry } {
  const r = readable(s, uid, entryId);
  if (r.e.ownerId !== r.u.id) throw forbidden('Solo chi ha scritto il ricordo può farlo.');
  return r;
}

function toPhoto(s: SocialStore, e: LocalEntry, p: LocalPhoto, uid: string): DiaryPhoto {
  return { id: p.id, entryId: e.id, path: p.path, width: p.width, height: p.height, bytes: p.bytes, caption: p.caption, mine: p.by === uid, by: byId(s, p.by)?.username ?? null, createdAt: p.createdAt };
}

function toEntry(s: SocialStore, e: LocalEntry, uid: string): DiaryEntry {
  const mine = e.ownerId === uid;
  const people: MemoryPerson[] = [];
  for (const p of e.people) {
    // Chi ha scritto il ricordo vede tutti gli stati; gli altri solo chi ha accettato.
    if (!mine && p.status !== 'accepted') continue;
    const person = toPerson(byId(s, p.userId));
    if (person) people.push({ ...person, status: p.status });
  }
  return structuredClone({
    id: e.id,
    number: e.number,
    recipeId: e.recipeId,
    customTitle: e.customTitle,
    cookedOn: e.cookedOn,
    datePrecision: e.datePrecision,
    participants: e.participants,
    servings: e.servings,
    notes: e.notes,
    changes: e.changes,
    wouldRedo: e.wouldRedo,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    ratings: e.ratings.map((r) => ({ participant: r.participant, score: r.score, mine: r.by === uid })),
    photos: e.photos.map((p) => toPhoto(s, e, p, uid)),
    owner: toPerson(byId(s, e.ownerId)),
    mine,
    people,
    ...(mine && e.gift ? { gift: true } : {}),
  });
}

/** I miei ricordi e quelli condivisi con me che ho accettato. Mai quelli di altri, qualunque ruolo io abbia. */
export function listDiary(s: SocialStore, uid: string | null): DiaryEntry[] {
  const u = me(s, uid);
  return s.entries
    .filter((e) => canRead(e, u.id))
    .map((e) => toEntry(s, e, u.id))
    .sort(byMemoryDate);
}

export function nextDiaryNumber(s: SocialStore, uid: string | null): number {
  const u = me(s, uid);
  return s.entries.filter((e) => e.ownerId === u.id).reduce((m, e) => Math.max(m, e.number), 0) + 1;
}

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
function cleanInput(e: DiaryEntryInput) {
  if (!Number.isInteger(e.number) || e.number < 1 || e.number > 9999) throw invalid('Il numero della pastata deve essere tra 1 e 9999.');
  const servings = e.servings ?? null;
  if (servings !== null && (!Number.isInteger(servings) || servings < SERVINGS_RANGE[0] || servings > SERVINGS_RANGE[1])) throw invalid(`«In quanti eravate» va da ${SERVINGS_RANGE[0]} a ${SERVINGS_RANGE[1]}.`);
  const precision = (['day', 'month', 'year', 'unknown'] as const).includes(e.datePrecision) ? e.datePrecision : 'unknown';
  const cookedOn = typeof e.cookedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.cookedOn) && precision !== 'unknown' ? e.cookedOn : null;
  const participants = [...new Set((Array.isArray(e.participants) ? e.participants : []).map((p) => String(p).trim().slice(0, 40)).filter(Boolean))].slice(0, MAX_PARTICIPANTS);
  return {
    number: e.number,
    recipeId: text(e.recipeId, 80),
    customTitle: text(e.customTitle, 120),
    cookedOn,
    datePrecision: cookedOn ? precision : ('unknown' as const),
    participants,
    servings,
    notes: text(e.notes, 4000),
    changes: text(e.changes, 2000),
    wouldRedo: e.wouldRedo === 'si' || e.wouldRedo === 'no' || e.wouldRedo === 'forse' ? e.wouldRedo : null,
  };
}

export function saveDiaryEntry(s: SocialStore, uid: string | null, input: DiaryEntryInput): DiaryEntry {
  const u = me(s, uid);
  const data = cleanInput(input);
  if (s.entries.some((x) => x.ownerId === u.id && x.number === data.number && x.id !== input.id)) throw invalid('Hai già una pastata con questo numero.');
  if (input.id) {
    const { e } = owned(s, u.id, input.id);
    Object.assign(e, data, { updatedAt: now() });
    return toEntry(s, e, u.id);
  }
  const e: LocalEntry = { ...data, id: uuid(), ownerId: u.id, createdAt: now(), updatedAt: now(), ratings: [], photos: [], people: [] };
  s.entries.push(e);
  return toEntry(s, e, u.id);
}

/** Sparisce per tutti: testo, voti, foto, inviti, notifiche. */
export function deleteDiaryEntry(s: SocialStore, uid: string | null, entryId: string): string[] {
  const { e } = owned(s, uid, entryId);
  return dropEntry(s, e);
}
function dropEntry(s: SocialStore, e: LocalEntry): string[] {
  s.entries = s.entries.filter((x) => x.id !== e.id);
  dropNotifications(s, (n) => n.entryId === e.id);
  return e.photos.map((p) => p.path);
}

/** Ognuno cambia solo i propri voti: quelli messi da altri restano com'erano, qualunque cosa arrivi. */
export function setRatings(s: SocialStore, uid: string | null, entryId: string, ratings: DiaryRating[]) {
  const { u, e } = readable(s, uid, entryId);
  const wanted = new Map<string, number>();
  for (const r of ratings.slice(0, 40)) {
    const name = String(r.participant ?? '').trim().slice(0, 40);
    if (name && Number.isInteger(r.score) && r.score >= 1 && r.score <= 10) wanted.set(name, r.score);
  }
  const others = e.ratings.filter((r) => r.by !== u.id);
  const taken = new Set(others.map((r) => r.participant));
  const mine: LocalRating[] = [];
  for (const [participant, score] of wanted) if (!taken.has(participant)) mine.push({ participant, score, by: u.id });
  e.ratings = [...others, ...mine].sort((a, b) => a.participant.localeCompare(b.participant, 'it'));
}

/**
 * L'elenco completo degli amici collegati al ricordo: invita i nuovi (solo amici), toglie chi manca
 * (con le foto e i voti che aveva aggiunto). Chi aveva rifiutato e torna nell'elenco viene invitato di nuovo.
 */
export function setMemoryPeople(s: SocialStore, uid: string | null, entryId: string, usernames: string[]): { entry: DiaryEntry; removed: string[] } {
  const r = owned(s, uid, entryId);
  const u = onboarded(s, r.u.id);
  const e = r.e;
  const wanted: LocalUser[] = [];
  for (const raw of usernames) {
    const other = byUsername(s, raw);
    if (!other || other.id === u.id || blockedEither(s, u.id, other.id)) throw invalid('Una delle persone scelte non si può invitare.');
    if (!wanted.includes(other)) wanted.push(other);
  }
  if (wanted.length > MAX_MEMORY_PEOPLE) throw invalid(`Al massimo ${MAX_MEMORY_PEOPLE} persone per ricordo.`);
  for (const other of wanted) {
    const cur = e.people.find((p) => p.userId === other.id);
    if (cur && cur.status !== 'declined') continue;
    // Si invita solo chi è amico: l'amicizia serve a questo e a nient'altro.
    if (!areFriends(s, u.id, other.id)) throw forbidden('Puoi invitare a un ricordo solo i tuoi amici.');
    if (cur) Object.assign(cur, { status: 'invited', invitedAt: now() });
    else e.people.push({ userId: other.id, status: 'invited', invitedAt: now() });
    notify(s, other.id, 'memory_invite', u.id, e.id);
  }
  const removed: string[] = [];
  for (const p of [...e.people]) if (!wanted.some((w) => w.id === p.userId)) removed.push(...detach(s, e, p.userId));
  return { entry: toEntry(s, e, u.id), removed };
}

/** Inviti in arrivo: solo il minimo per capire di che cosa si tratta. Niente note, niente foto, niente altri invitati. */
export function listMemoryInvites(s: SocialStore, uid: string | null): MemoryInvite[] {
  const u = me(s, uid);
  const out: MemoryInvite[] = [];
  for (const e of s.entries) {
    const p = e.people.find((x) => x.userId === u.id && x.status === 'invited');
    const from = toPerson(byId(s, e.ownerId));
    if (p && from) out.push({ entryId: e.id, from, number: e.number, recipeId: e.recipeId, customTitle: e.customTitle, cookedOn: e.cookedOn, datePrecision: e.datePrecision, invitedAt: p.invitedAt });
  }
  return out.sort((a, b) => (a.invitedAt < b.invitedAt ? 1 : -1));
}

export function answerMemoryInvite(s: SocialStore, uid: string | null, entryId: string, accept: boolean) {
  const u = me(s, uid);
  const e = s.entries.find((x) => x.id === entryId);
  const p = e?.people.find((x) => x.userId === u.id && x.status === 'invited');
  if (!e || !p) throw invalid('Questo invito non c’è più.');
  p.status = accept ? 'accepted' : 'declined';
  for (const n of s.notifications) if (n.userId === u.id && n.kind === 'memory_invite' && n.entryId === e.id) n.read = true;
  if (accept) notify(s, e.ownerId, 'memory_accepted', u.id, e.id);
}

/** Esco da un ricordo condiviso con me: sparisce dal mio diario con le foto e i voti che ci avevo messo. */
export function leaveMemory(s: SocialStore, uid: string | null, entryId: string): string[] {
  const { u, e } = readable(s, uid, entryId);
  if (e.ownerId === u.id) throw invalid('Questo ricordo è tuo: puoi eliminarlo, non uscirne.');
  return detach(s, e, u.id);
}

export function addPhoto(s: SocialStore, uid: string | null, entryId: string, photo: { id: string; ext: 'webp' | 'jpg'; width: number; height: number; bytes: number }): DiaryPhoto {
  const { u, e } = readable(s, uid, entryId);
  const p: LocalPhoto = { id: photo.id, path: `entries/${e.id}/${photo.id}.${photo.ext}`, width: photo.width, height: photo.height, bytes: photo.bytes, caption: null, by: u.id, createdAt: now() };
  e.photos.push(p);
  // Chi partecipa aggiunge una foto: lo sa chi ha scritto il ricordo e chi lo condivide.
  for (const other of [e.ownerId, ...e.people.filter((x) => x.status === 'accepted').map((x) => x.userId)]) if (other !== u.id) notify(s, other, 'memory_photo', u.id, e.id);
  return toPhoto(s, e, p, u.id);
}

/** La elimina chi l'ha caricata o chi ha scritto il ricordo. */
export function deletePhoto(s: SocialStore, uid: string | null, photoId: string): string[] {
  const u = me(s, uid);
  const e = s.entries.find((x) => x.photos.some((p) => p.id === photoId));
  const p = e?.photos.find((x) => x.id === photoId);
  if (!e || !p || !canRead(e, u.id)) throw goneMemory();
  if (p.by !== u.id && e.ownerId !== u.id) throw forbidden('Questa foto l’ha caricata un’altra persona.');
  e.photos = e.photos.filter((x) => x.id !== photoId);
  return [p.path];
}

/** Una foto si apre solo a chi può leggere il suo ricordo. */
export function canSeePhoto(s: SocialStore, uid: string | null, path: string): boolean {
  if (!uid) return false;
  return s.entries.some((e) => canRead(e, uid) && e.photos.some((p) => p.path === path));
}

/** Spazio usato dalle foto caricate da questo account. */
export function photoUsage(s: SocialStore, uid: string | null): { usedBytes: number; count: number } {
  let usedBytes = 0;
  let count = 0;
  for (const e of s.entries)
    for (const p of e.photos)
      if (p.by === uid) {
        usedBytes += p.bytes ?? 0;
        count++;
      }
  return { usedBytes, count };
}

/* ---------- notifiche ---------- */

export function listNotifications(s: SocialStore, uid: string | null): AppNotification[] {
  const u = me(s, uid);
  return s.notifications
    .filter((n) => n.userId === u.id)
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, 100)
    .map((n) => {
      const e = n.entryId ? s.entries.find((x) => x.id === n.entryId) : undefined;
      // Il ricordo si indica solo se è ancora raggiungibile da me (letto, oppure invito ancora aperto).
      const reachable = Boolean(e && (canRead(e, u.id) || e.people.some((p) => p.userId === u.id && p.status === 'invited')));
      return { id: n.id, kind: n.kind, at: n.at, read: n.read, from: toPerson(byId(s, n.fromId)), entryId: reachable ? n.entryId : null };
    });
}
export function markNotificationsRead(s: SocialStore, uid: string | null, ids?: string[]) {
  const u = me(s, uid);
  for (const n of s.notifications) if (n.userId === u.id && (!ids || ids.includes(n.id))) n.read = true;
}
export const unreadCount = (s: SocialStore, uid: string | null): number => (uid ? s.notifications.filter((n) => n.userId === uid && !n.read).length : 0);

/* ---------- stato personale e raccolte ---------- */

const stateKey = (key: string): StateKey => {
  if (!(STATE_KEYS as readonly string[]).includes(key)) throw invalid('Stato sconosciuto.');
  return key as StateKey;
};
export function getState(s: SocialStore, uid: string | null, key: StateKey): { value: unknown; updatedAt: string } | null {
  const u = me(s, uid);
  const row = s.personal.find((x) => x.userId === u.id && x.key === stateKey(key));
  return row ? structuredClone({ value: row.value, updatedAt: row.updatedAt }) : null;
}
export function putState(s: SocialStore, uid: string | null, key: StateKey, value: unknown) {
  const u = me(s, uid);
  const k = stateKey(key);
  if (JSON.stringify(value ?? null).length > 60_000) throw invalid('Troppi dati da salvare.');
  s.personal = s.personal.filter((x) => !(x.userId === u.id && x.key === k)).concat({ userId: u.id, key: k, value: structuredClone(value ?? null), updatedAt: now() });
}

export function listCollections(s: SocialStore, uid: string | null) {
  const u = me(s, uid);
  return s.collections.filter((c) => c.userId === u.id).map(({ recipeId, kind }) => ({ recipeId, kind }));
}
export function setCollection(s: SocialStore, uid: string | null, recipeId: string, kind: CollectionKind, on: boolean) {
  const u = me(s, uid);
  s.collections = s.collections.filter((c) => !(c.userId === u.id && c.recipeId === recipeId && c.kind === kind));
  if (on) s.collections.push({ userId: u.id, recipeId, kind });
}

/* ---------- esportazione ed eliminazione ---------- */

/** Tutti i miei dati, e solo i miei: dei ricordi altrui condivisi con me c'è ciò che vedo, non di più. */
export function exportMyData(s: SocialStore, uid: string | null): Record<string, unknown> {
  const u = me(s, uid);
  const diary = listDiary(s, u.id);
  return structuredClone({
    format: 'pastata-i-miei-dati',
    version: 1,
    exportedAt: now(),
    profile: { ...profileOf(s, u.id), email: u.email },
    diary: diary.filter((e) => e.mine),
    sharedWithMe: diary.filter((e) => !e.mine),
    photos: diary.flatMap((e) => e.photos.filter((p) => p.mine || e.mine).map((p) => ({ entryId: e.id, path: p.path, bytes: p.bytes, mine: p.mine }))),
    collections: listCollections(s, u.id),
    friends: friendsOverview(s, u.id),
    state: Object.fromEntries(s.personal.filter((x) => x.userId === u.id).map((x) => [x.key, x.value])),
    notifications: listNotifications(s, u.id),
  });
}

/**
 * Cancella l'account e tutto ciò che è suo. I suoi ricordi spariscono per tutti; dai ricordi altrui esce,
 * e con lui le foto e i voti che ci aveva messo. Restituisce i file da cancellare.
 */
export function deleteAccount(s: SocialStore, uid: string | null): string[] {
  const u = me(s, uid);
  const gone: string[] = [];
  for (const e of [...s.entries]) {
    if (e.ownerId === u.id) gone.push(...dropEntry(s, e));
    else if (e.people.some((p) => p.userId === u.id) || e.photos.some((p) => p.by === u.id) || e.ratings.some((r) => r.by === u.id)) gone.push(...detach(s, e, u.id));
  }
  s.friendships = s.friendships.filter((f) => f.a !== u.id && f.b !== u.id);
  s.blocks = s.blocks.filter((k) => k.blocker !== u.id && k.blocked !== u.id);
  s.notifications = s.notifications.filter((n) => n.userId !== u.id && n.fromId !== u.id);
  s.personal = s.personal.filter((x) => x.userId !== u.id);
  s.collections = s.collections.filter((c) => c.userId !== u.id);
  s.users = s.users.filter((x) => x.id !== u.id);
  return gone;
}

/* ---------- regalo ---------- */

/**
 * Ciò che il regalo porta con sé, oltre alla gestione del ricettario: i ricordi segnati come parte del regalo
 * diventano condivisi con chi lo riscatta (già accettati) e i due diventano amici. Nient'altro passa di mano.
 */
export function shareGift(s: SocialStore, giverId: string, receiverId: string): number {
  if (giverId === receiverId || !byId(s, giverId) || !byId(s, receiverId) || blockedEither(s, giverId, receiverId)) return 0;
  let n = 0;
  for (const e of s.entries) {
    if (e.ownerId !== giverId || !e.gift) continue;
    const cur = e.people.find((p) => p.userId === receiverId);
    if (cur) cur.status = 'accepted';
    else e.people.push({ userId: receiverId, status: 'accepted', invitedAt: now() });
    n++;
  }
  const f = friendship(s, giverId, receiverId);
  if (f) f.status = 'accepted';
  else {
    const [a, b] = pair(giverId, receiverId);
    s.friendships.push({ a, b, status: 'accepted', requestedBy: giverId, at: now() });
  }
  return n;
}

/* ---------- dati letti da un file o da una versione precedente ---------- */

type Loose = Record<string, unknown>;
const str = (v: unknown, max = 200): string | null => (typeof v === 'string' && v ? v.slice(0, max) : null);

/**
 * Ricordi letti da un file importato o salvati da una versione precedente (diario comune, con `createdBy`):
 * si tiene solo ciò che ha la forma giusta. Un ricordo senza autore riconoscibile va a `fallbackOwner`.
 */
export function cleanEntries(raw: unknown, knownUsers: ReadonlySet<string>, fallbackOwner: string): LocalEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: LocalEntry[] = [];
  const used = new Map<string, Set<number>>();
  for (const x of raw as Array<Loose | null>) {
    if (!x || typeof x.id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(x.id) || out.some((e) => e.id === x.id)) continue;
    const claimed = str(x.ownerId) ?? str(x.createdBy);
    const ownerId = claimed && knownUsers.has(claimed) ? claimed : fallbackOwner;
    const numbers = used.get(ownerId) ?? new Set<number>();
    used.set(ownerId, numbers);
    let number = Number.isInteger(x.number) && (x.number as number) >= 1 && (x.number as number) <= 9999 ? (x.number as number) : 1;
    while (numbers.has(number)) number++;
    numbers.add(number);
    const who = (v: unknown) => (typeof v === 'string' && knownUsers.has(v) ? v : null);
    const servings = Number.isInteger(x.servings) && (x.servings as number) >= SERVINGS_RANGE[0] && (x.servings as number) <= SERVINGS_RANGE[1] ? (x.servings as number) : null;
    const precision = (['day', 'month', 'year', 'unknown'] as const).find((p) => p === x.datePrecision) ?? 'unknown';
    const cookedOn = typeof x.cookedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.cookedOn) && precision !== 'unknown' ? x.cookedOn : null;
    const ratings: LocalRating[] = [];
    for (const r of Array.isArray(x.ratings) ? (x.ratings as Loose[]) : []) {
      const participant = str(r?.participant, 40);
      if (!participant || !Number.isInteger(r.score) || (r.score as number) < 1 || (r.score as number) > 10 || ratings.some((y) => y.participant === participant)) continue;
      ratings.push({ participant, score: r.score as number, by: who(r.by) ?? ownerId });
    }
    const photos: LocalPhoto[] = [];
    for (const p of Array.isArray(x.photos) ? (x.photos as Loose[]) : []) {
      if (typeof p?.id !== 'string' || typeof p.path !== 'string' || photos.some((y) => y.id === p.id)) continue;
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
      photos.push({ id: p.id, path: p.path, width: num(p.width), height: num(p.height), bytes: num(p.bytes), caption: str(p.caption), by: who(p.by) ?? who(p.createdBy) ?? ownerId, createdAt: str(p.createdAt) ?? now() });
    }
    const people: LocalMemoryPerson[] = [];
    for (const p of Array.isArray(x.people) ? (x.people as Loose[]) : []) {
      const userId = who(p?.userId);
      const status = (['invited', 'accepted', 'declined'] as const).find((st) => st === p?.status);
      if (userId && status && userId !== ownerId && !people.some((y) => y.userId === userId)) people.push({ userId, status, invitedAt: str(p.invitedAt) ?? now() });
    }
    out.push({
      id: x.id,
      ownerId,
      number,
      recipeId: str(x.recipeId, 80),
      customTitle: str(x.customTitle, 120),
      cookedOn,
      datePrecision: cookedOn ? precision : 'unknown',
      participants: (Array.isArray(x.participants) ? x.participants : []).filter((p): p is string => typeof p === 'string' && Boolean(p.trim())).map((p) => p.trim().slice(0, 40)).slice(0, MAX_PARTICIPANTS),
      servings,
      notes: str(x.notes, 4000),
      changes: str(x.changes, 2000),
      wouldRedo: x.wouldRedo === 'si' || x.wouldRedo === 'no' || x.wouldRedo === 'forse' ? x.wouldRedo : null,
      createdAt: str(x.createdAt) ?? now(),
      updatedAt: str(x.updatedAt) ?? now(),
      ratings,
      photos,
      people,
    });
  }
  return out;
}
