/**
 * Backend DEMO — solo nel build `--mode demo` (vedi vite.config.ts e __DEMO__).
 *
 * Tutto resta in questo browser: IndexedDB per dati e foto (le foto come Blob, mai Base64 in localStorage),
 * localStorage solo per la persona scelta. Nessuna richiesta di rete, nessun account reale, nessun token.
 * Le persone sono finte e i loro ruoli valgono solo qui: non esistono nella versione vera e non vi si possono importare.
 * Le regole sono quelle del server (account personali, diario privato, amici, ricordi condivisi: `social-local.ts`),
 * perché la demo mostri lo stesso comportamento della versione vera.
 */
import { z } from 'zod';
import type { RecipeRow } from '@/domain/reconcile';
import type { Avatar } from '@/domain/social';
import { cleanWorks, createLocalSeppia, seedSeppia, type LocalWork } from './seppia-local';
import * as social from './social-local';
import { BackendError, PRIVATE_SETTINGS, type Backend, type Invite, type Member, type Role, type SessionUser, type SettingKey, type Proposal, type CatalogDecision } from './types';

// La CSP vieta eval: Zod non prova nemmeno a compilare i validatori con new Function.
z.config({ jitless: true });

export const DEMO_DB_NAME = 'pastata-demo';
const DB_VERSION = 1;
/** Versione del documento salvato. Se cambia la forma dei dati, aggiungere un passo in MIGRATIONS. */
export const DEMO_SCHEMA = 2;
const SESSION_KEY = 'pastata-demo:persona';
const MAX_IMPORT_BYTES = 80 * 1024 * 1024;
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

export type DemoPersonaId = 'seppia' | 'pietro' | 'ospite';
export interface DemoPersona {
  id: DemoPersonaId;
  name: string;
  /** Ruolo nel ricettario; null = nessuno, come la maggior parte delle persone nella versione vera. */
  role: Role | null;
  username: string;
  avatar: Avatar;
  blurb: string;
}
/** Persone di prova. Indirizzi nel dominio riservato .invalid: non sono e non possono essere email reali. */
export const DEMO_PERSONAS: readonly DemoPersona[] = [
  { id: 'seppia', name: 'Seppia', role: 'owner', username: 'seppia', avatar: 'seppia', blurb: 'Chi ha ricevuto il regalo: gestisce il ricettario, scrive le sue ricette, ha il suo diario.' },
  { id: 'pietro', name: 'Pietro', role: 'collaborator', username: 'pietro', avatar: 'scimmia', blurb: 'Collaboratore del ricettario e amico di Seppia: possono invitarsi ai ricordi.' },
  { id: 'ospite', name: 'Ospite', role: null, username: 'ospite', avatar: 'pastata', blurb: 'Un account qualsiasi: il suo diario privato, nessun ruolo, ancora nessun amico.' },
];
const personaUser = (p: DemoPersona): SessionUser => ({ id: `demo-${p.id}`, email: `${p.id}@demo.invalid`, name: p.name });
const PERSONA_IDS: ReadonlySet<string> = new Set(DEMO_PERSONAS.map((p) => personaUser(p).id));
const FALLBACK_OWNER = personaUser(DEMO_PERSONAS[0]!).id;

interface DemoState extends social.SocialStore {
  schema: number;
  createdAt: string;
  /** Chi ha un ruolo nel ricettario (non è l'elenco degli account: quello è `users`). */
  members: Member[];
  invites: Invite[];
  recipes: RecipeRow[];
  settings: Partial<Record<SettingKey, unknown>>;
  /** M07: assenti negli stati salvati prima di questa versione (si leggono come vuoti). */
  proposals?: Proposal[];
  decisions?: CatalogDecision[];
  /** M10: il quaderno di Seppia. Assente finché la sezione non è stata preparata (poi resta, anche vuota). */
  seppia?: LocalWork[];
}

const now = () => new Date().toISOString();
/** Profili già pronti per le persone di prova; Seppia e Pietro sono amici (come dopo il regalo), l'Ospite no. */
function seedPeople(s: social.SocialStore) {
  for (const p of DEMO_PERSONAS) {
    const u = social.ensureUser(s, personaUser(p), { username: p.username, avatar: p.avatar });
    u.username ??= p.username;
  }
}
function freshState(): DemoState {
  const s: DemoState = {
    ...social.emptySocial(),
    schema: DEMO_SCHEMA,
    createdAt: now(),
    members: DEMO_PERSONAS.flatMap((p) => (p.role ? [{ userId: personaUser(p).id, email: personaUser(p).email, displayName: p.name, role: p.role, createdAt: now() }] : [])),
    invites: [],
    recipes: [],
    settings: {},
  };
  seedPeople(s);
  s.friendships.push({ a: 'demo-pietro', b: 'demo-seppia', status: 'accepted', requestedBy: 'demo-pietro', at: now() });
  return s;
}

/** Passi di migrazione: chiave = versione di partenza. */
const MIGRATIONS: Record<number, (s: DemoState) => DemoState> = {
  // 1 → 2: dal diario comune ai diari personali. Ogni pastata resta a chi l'aveva scritta (o a Seppia, se non si sa).
  1: (old) => {
    const { diary, ...rest } = old as DemoState & { diary?: unknown };
    const s: DemoState = { ...social.emptySocial(), ...rest, collections: (rest.collections ?? []).filter((c) => PERSONA_IDS.has(c.userId)) };
    seedPeople(s);
    // Nel diario comune si vedevano già tutto: restano almeno amici, così possono invitarsi ai ricordi.
    s.friendships.push({ a: 'demo-pietro', b: 'demo-seppia', status: 'accepted', requestedBy: 'demo-pietro', at: now() });
    s.entries = social.cleanEntries(diary, PERSONA_IDS, FALLBACK_OWNER);
    return s;
  },
};
export function migrateDemoState(raw: unknown): DemoState {
  if (!raw || typeof raw !== 'object') return freshState();
  let s = raw as DemoState;
  if (typeof s.schema !== 'number' || s.schema > DEMO_SCHEMA) {
    throw new BackendError('Dati della demo salvati da una versione più recente: aggiorna la pagina o azzera la demo.', 'invalid');
  }
  while (s.schema < DEMO_SCHEMA) {
    const step = MIGRATIONS[s.schema];
    if (!step) throw new BackendError(`Manca la migrazione dalla versione ${s.schema}.`, 'invalid');
    s = { ...step(s), schema: s.schema + 1 };
  }
  return s;
}

/* ---------- IndexedDB, senza librerie ---------- */

function isQuota(e: unknown) {
  return e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');
}
function wrap(e: unknown): BackendError {
  if (e instanceof BackendError) return e;
  if (isQuota(e)) return new BackendError('Spazio del browser esaurito: elimina qualche foto o azzera la demo.', 'quota');
  return new BackendError('Il browser non ha salvato i dati della demo.', 'unavailable');
}
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new BackendError('Questo browser non permette di salvare dati in locale (navigazione privata?).', 'unavailable'));
      return;
    }
    const r = indexedDB.open(DEMO_DB_NAME, DB_VERSION);
    r.onupgradeneeded = (ev) => {
      const db = r.result;
      if (ev.oldVersion < 1) {
        db.createObjectStore('state');
        db.createObjectStore('photos');
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(wrap(r.error));
    r.onblocked = () => reject(new BackendError('La demo è aperta in un\'altra scheda con una versione diversa: chiudila e riprova.', 'unavailable'));
  });
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(wrap(tx.error));
    tx.onerror = () => reject(wrap(tx.error));
  });
}
function get<T>(db: IDBDatabase, store: string, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const r = db.transaction(store, 'readonly').objectStore(store).get(key);
    r.onsuccess = () => resolve(r.result as T | undefined);
    r.onerror = () => reject(wrap(r.error));
  });
}

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result as string);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(b);
  });
async function dataUrlToBlob(u: string): Promise<Blob> {
  const m = /^data:(image\/(?:webp|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(u);
  if (!m) throw new BackendError('Foto non valida nel file.', 'invalid');
  const bin = atob(m[2]!);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

/* ---------- Esportazione e importazione ---------- */

const PHOTO_PATH = /^entries\/[A-Za-z0-9-]{1,64}\/[A-Za-z0-9-]{1,64}\.(webp|jpg)$/;
const ExportSchema = z.object({
  format: z.literal('pastata-demo-export'),
  schema: z.number().int().min(1),
  exportedAt: z.string(),
  data: z.object({
    recipes: z.array(z.object({ id: z.string().max(80), status: z.enum(['active', 'archived', 'deleted']), origin: z.enum(['catalog', 'custom']), author: z.enum(['editorial', 'seppia']).optional(), data: z.unknown(), updated_at: z.string() })).max(2000),
    seppia: z.array(z.unknown()).max(2000).optional(),
    settings: z.record(z.string(), z.unknown()),
    collections: z.array(z.object({ userId: z.string(), recipeId: z.string().max(80), kind: z.enum(['favorite', 'to_try', 'cooked']) })).max(10000),
    diary: z.array(z.looseObject({ id: z.string().max(64), number: z.number().int().min(1).max(99999), photos: z.array(z.looseObject({ id: z.string(), path: z.string().regex(PHOTO_PATH) })) })).max(5000),
  }),
  photos: z.array(z.object({ path: z.string().regex(PHOTO_PATH), dataUrl: z.string() })).max(5000),
});
const SETTING_KEYS: readonly SettingKey[] = ['dedication', 'categories', 'featured', 'profile', 'story'];

export interface DemoControls {
  readonly personas: readonly DemoPersona[];
  current(): DemoPersona | null;
  signInAs(id: DemoPersonaId): Promise<void>;
  /** File JSON con dati e foto della demo. Persone e ruoli non sono inclusi. */
  exportAll(): Promise<Blob>;
  /** Sostituisce diari, foto, ricette e impostazioni con quelli del file. Persone, ruoli e amicizie non si importano. */
  importAll(file: Blob): Promise<{ entries: number; photos: number }>;
  /** Cancella tutto ciò che la demo ha salvato in questo browser. */
  reset(): Promise<void>;
  usage(): Promise<{ usage: number; quota: number } | null>;
}

interface PhotoOps {
  put?: Array<[string, Blob]>;
  del?: string[];
  clear?: boolean;
}

export function createDemoBackend(): Backend & { demo: DemoControls } {
  let dbp: Promise<IDBDatabase> | null = null;
  const conn = () => (dbp ??= openDb().catch((e) => {
    dbp = null;
    throw e;
  }));
  let state: DemoState | null = null;
  const listeners = new Set<(u: SessionUser | null) => void>();
  const urls = new Map<string, string>();
  /** Gli indirizzi temporanei delle foto valgono per una persona sola: cambiando persona si buttano tutti. */
  const forgetUrls = (paths?: string[]) => {
    for (const p of paths ?? [...urls.keys()]) {
      const u = urls.get(p);
      if (u) URL.revokeObjectURL(u);
      urls.delete(p);
    }
  };

  async function load(): Promise<DemoState> {
    if (state) return state;
    const db = await conn();
    state = migrateDemoState(await get<DemoState>(db, 'state', 'db'));
    // La ricetta di esempio c'è dal primo avvio, una volta sola (resta in memoria finché non c'è una scrittura).
    seedSeppia(state);
    return state;
  }
  /** Scrive il nuovo stato (e le foto) in un'unica transazione: o tutto o niente. Se `mut` lancia un errore non si salva nulla. */
  async function commit<T>(mut: (s: DemoState) => T, photos: (out: T) => PhotoOps = () => ({})): Promise<T> {
    const cur = await load();
    const next = structuredClone(cur);
    const out = mut(next);
    const ops = photos(out);
    const db = await conn();
    try {
      const tx = db.transaction(['state', 'photos'], 'readwrite');
      const ps = tx.objectStore('photos');
      if (ops.clear) ps.clear();
      ops.del?.forEach((p) => ps.delete(p));
      ops.put?.forEach(([p, b]) => ps.put(b, p));
      tx.objectStore('state').put(next, 'db');
      await done(tx);
    } catch (e) {
      throw wrap(e);
    }
    state = next;
    if (ops.clear) forgetUrls();
    else if (ops.del?.length) forgetUrls(ops.del);
    return out;
  }
  /** Una modifica che può togliere foto: i file tolti dallo stato si cancellano nella stessa transazione. */
  const dropping = (mut: (s: DemoState) => string[]) => commit(mut, (del) => ({ del })).then(() => undefined);

  const persona = (): DemoPersona | null => {
    try {
      const id = localStorage.getItem(SESSION_KEY);
      return DEMO_PERSONAS.find((p) => p.id === id) ?? null;
    } catch {
      return null;
    }
  };
  const user = () => {
    const p = persona();
    return p ? personaUser(p) : null;
  };
  const uid = () => user()?.id ?? null;
  const role = (s: DemoState): Role | null => {
    const u = user();
    return u ? (s.members.find((m) => m.userId === u.id)?.role ?? null) : null;
  };
  const need = (ok: boolean) => {
    if (!ok) throw new BackendError('Non hai i permessi per questa operazione.', 'forbidden');
  };
  const access = async () => {
    const s = await load();
    const r = role(s);
    const id = uid();
    if (!id) throw new BackendError('Accesso richiesto.', 'auth');
    return { s, r, uid: id, hasRole: r !== null, owner: r === 'owner' };
  };
  const emit = () => listeners.forEach((l) => l(user()));
  const lastOwner = (s: DemoState, userId: string) => s.members.find((m) => m.userId === userId)?.role === 'owner' && s.members.filter((m) => m.role === 'owner').length < 2;
  // Nella demo «Seppia» è la persona di prova con quel nome: simula chi ha riscattato il regalo.
  const isSeppia = () => persona()?.id === 'seppia';

  const demo: DemoControls = {
    personas: DEMO_PERSONAS,
    current: persona,
    async signInAs(id) {
      if (!DEMO_PERSONAS.some((p) => p.id === id)) throw new BackendError('Persona sconosciuta.', 'invalid');
      forgetUrls();
      localStorage.setItem(SESSION_KEY, id);
      emit();
    },
    async exportAll() {
      const s = await load();
      const db = await conn();
      const photos: Array<{ path: string; dataUrl: string }> = [];
      for (const e of s.entries) {
        for (const p of e.photos) {
          const b = await get<Blob>(db, 'photos', p.path);
          if (b) photos.push({ path: p.path, dataUrl: await blobToDataUrl(b) });
        }
      }
      const out = { format: 'pastata-demo-export', schema: DEMO_SCHEMA, exportedAt: now(), data: { recipes: s.recipes, settings: s.settings, collections: s.collections, diary: s.entries, seppia: s.seppia ?? [] }, photos };
      return new Blob([JSON.stringify(out)], { type: 'application/json' });
    },
    async importAll(file) {
      if (file.size > MAX_IMPORT_BYTES) throw new BackendError('File troppo grande per la demo.', 'invalid');
      let parsed: z.infer<typeof ExportSchema>;
      try {
        parsed = ExportSchema.parse(JSON.parse(await file.text()));
      } catch {
        throw new BackendError('Questo file non è un\'esportazione della demo di PASTATA?!.', 'invalid');
      }
      if (parsed.schema > DEMO_SCHEMA) throw new BackendError('File creato da una versione più recente della demo.', 'invalid');
      // Anche i file della versione precedente (diario comune): ogni pastata va a chi l'aveva scritta.
      const entries = social.cleanEntries(parsed.data.diary, PERSONA_IDS, FALLBACK_OWNER);
      const wanted = new Set(entries.flatMap((e) => e.photos.map((p) => p.path)));
      const put: Array<[string, Blob]> = [];
      for (const p of parsed.photos) {
        if (!wanted.has(p.path)) continue;
        const b = await dataUrlToBlob(p.dataUrl);
        if (b.size > MAX_PHOTO_BYTES) throw new BackendError('Una foto nel file è troppo grande.', 'invalid');
        put.push([p.path, b]);
      }
      await commit(
        (s) => {
          // Persone, ruoli, inviti e amicizie restano quelli della demo: non si importano mai.
          s.recipes = parsed.data.recipes as RecipeRow[];
          // File salvato prima che la sezione esistesse: si riparte con la ricetta di esempio.
          s.seppia = cleanWorks(parsed.data.seppia);
          seedSeppia(s);
          s.settings = Object.fromEntries(Object.entries(parsed.data.settings).filter(([k]) => SETTING_KEYS.includes(k as SettingKey)));
          s.collections = parsed.data.collections.filter((c) => PERSONA_IDS.has(c.userId));
          s.entries = entries;
          s.notifications = [];
        },
        () => ({ clear: true, put }),
      );
      return { entries: entries.length, photos: put.length };
    },
    async reset() {
      forgetUrls();
      state = null;
      const db = await dbp?.catch(() => null);
      db?.close();
      dbp = null;
      await new Promise<void>((resolve, reject) => {
        const r = indexedDB.deleteDatabase(DEMO_DB_NAME);
        r.onsuccess = () => resolve();
        r.onerror = () => reject(wrap(r.error));
        r.onblocked = () => resolve();
      });
      localStorage.removeItem(SESSION_KEY);
      emit();
    },
    async usage() {
      if (!navigator.storage?.estimate) return null;
      const e = await navigator.storage.estimate();
      return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
    },
  };

  const seppia = createLocalSeppia({
    allowed: isSeppia,
    read: load,
    write: (mut) => commit(mut),
  });

  return {
    kind: 'demo',
    demo,
    async getUser() {
      return user();
    },
    onAuthChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async signInWithGoogle() {
      throw new BackendError('Nella demo non c\'è login Google: scegli una persona di prova.', 'not_configured');
    },
    async signOut() {
      forgetUrls();
      localStorage.removeItem(SESSION_KEY);
      emit();
    },
    async claimInvite() {
      return (await access()).r;
    },
    async myRole() {
      const s = await load();
      return role(s);
    },
    async isSeppia() {
      return isSeppia();
    },
    seppia,

    async profile() {
      return social.profileOf(await load(), uid());
    },
    updateProfile: (patch) => commit((s) => social.updateProfile(s, uid(), patch, { gift: isSeppia() })),
    async exportMyData() {
      const s = await load();
      return { ...social.exportMyData(s, uid()), origin: 'demo', proposals: (s.proposals ?? []).filter((p) => p.createdBy === uid()) };
    },
    async getState(key) {
      return social.getState(await load(), uid(), key);
    },
    putState: (key, value) => commit((s) => social.putState(s, uid(), key, value)),

    async friends() {
      return social.friendsOverview(await load(), uid());
    },
    async findPerson(username) {
      return social.findPerson(await load(), uid(), username);
    },
    requestFriend: (username) => commit((s) => social.requestFriend(s, uid(), username)),
    answerFriend: (username, accept) => commit((s) => social.answerFriend(s, uid(), username, accept)),
    cancelFriendRequest: (username) => commit((s) => social.cancelFriendRequest(s, uid(), username)),
    removeFriend: (username) => commit((s) => social.removeFriend(s, uid(), username)),
    blockPerson: (username) => dropping((s) => social.blockPerson(s, uid(), username)),
    unblockPerson: (username) => commit((s) => social.unblockPerson(s, uid(), username)),

    async listNotifications() {
      return social.listNotifications(await load(), uid());
    },
    markNotificationsRead: (ids) => commit((s) => social.markNotificationsRead(s, uid(), ids)),
    async unreadCount() {
      return social.unreadCount(await load(), uid());
    },

    async listRecipeRows() {
      return structuredClone((await load()).recipes);
    },
    async upsertRecipe(row) {
      const a = await access();
      need(a.owner); // M07: catalogo solo dell'owner (come sul server)
      // Come il server: le ricette di Seppia non passano dall'editor del ricettario.
      if (a.s.recipes.some((r) => r.id === row.id && r.author === 'seppia') || (row.data as { personal?: unknown } | null)?.personal) {
        throw new BackendError('Questa è una ricetta di Seppia: si modifica solo dalla sua sezione.', 'forbidden');
      }
      await commit((s) => {
        s.recipes = s.recipes.filter((r) => r.id !== row.id).concat({ ...row, updated_at: now() });
      });
    },
    async getSettings() {
      const s = await load();
      const all = structuredClone(s.settings);
      // Dedica e storia sono del regalo: le legge solo chi ha un ruolo nel ricettario.
      return role(s) ? all : Object.fromEntries(Object.entries(all).filter(([k]) => !PRIVATE_SETTINGS.includes(k as SettingKey)));
    },
    async setSetting(key, value) {
      need((await access()).owner);
      await commit((s) => {
        s.settings[key] = value;
      });
    },
    async listCollections() {
      return social.listCollections(await load(), uid());
    },
    setCollection: (recipeId, kind, on) => commit((s) => social.setCollection(s, uid(), recipeId, kind, on)),

    async listDiary() {
      return social.listDiary(await load(), uid());
    },
    async nextDiaryNumber() {
      return social.nextDiaryNumber(await load(), uid());
    },
    saveDiaryEntry: (e) => commit((s) => social.saveDiaryEntry(s, uid(), e)),
    deleteDiaryEntry: (id) => dropping((s) => social.deleteDiaryEntry(s, uid(), id)),
    setRatings: (entryId, ratings) => commit((s) => social.setRatings(s, uid(), entryId, ratings)),
    async setMemoryPeople(entryId, usernames) {
      return (
        await commit(
          (s) => social.setMemoryPeople(s, uid(), entryId, usernames),
          (res) => ({ del: res.removed }),
        )
      ).entry;
    },
    async listMemoryInvites() {
      return social.listMemoryInvites(await load(), uid());
    },
    answerMemoryInvite: (entryId, accept) => commit((s) => social.answerMemoryInvite(s, uid(), entryId, accept)),
    leaveMemory: (entryId) => dropping((s) => social.leaveMemory(s, uid(), entryId)),
    async uploadPhoto(entryId, file, meta, onProgress) {
      if (!['image/webp', 'image/jpeg'].includes(file.type)) throw new BackendError('Formato non supportato.', 'invalid');
      if (file.size > MAX_PHOTO_BYTES) throw new BackendError('Foto troppo grande.', 'invalid');
      onProgress?.(0.5);
      const photo = await commit(
        (s) => social.addPhoto(s, uid(), entryId, { id: crypto.randomUUID(), ext: meta.ext, width: meta.width, height: meta.height, bytes: file.size }),
        (p) => ({ put: [[p.path, file]] }),
      );
      onProgress?.(1);
      return photo;
    },
    deletePhoto: (photo) => dropping((s) => social.deletePhoto(s, uid(), photo.id)),
    async photoUrl(path) {
      need(social.canSeePhoto(await load(), uid(), path));
      const cached = urls.get(path);
      if (cached) return cached;
      const b = await get<Blob>(await conn(), 'photos', path);
      if (!b) throw new BackendError('Foto non trovata in questo browser.', 'invalid');
      const u = URL.createObjectURL(b);
      urls.set(path, u);
      return u;
    },

    async listMembers() {
      // Solo chi gestisce il ricettario, e solo chi ha un ruolo: non è l'elenco degli account.
      need((await access()).owner);
      return structuredClone((await load()).members);
    },
    async setMemberRole(userId, r) {
      const a = await access();
      need(a.owner);
      if (r !== 'owner' && lastOwner(a.s, userId)) throw new BackendError('Serve almeno un owner: nomina prima un altro owner.', 'invalid');
      await commit((s) => {
        const m = s.members.find((x) => x.userId === userId);
        if (m) m.role = r;
      });
    },
    async removeMember(userId) {
      const a = await access();
      need(a.owner);
      if (lastOwner(a.s, userId)) throw new BackendError('Serve almeno un owner: nomina prima un altro owner.', 'invalid');
      // Si toglie il ruolo, non l'account: diario, amici e raccolte di quella persona restano suoi.
      await commit((s) => {
        s.members = s.members.filter((x) => x.userId !== userId);
      });
    },
    async listInvites() {
      need((await access()).owner);
      return structuredClone((await load()).invites);
    },
    async createInvite(email, r) {
      need((await access()).owner);
      const e = email.trim().toLowerCase();
      // Nella demo non si raccolgono indirizzi veri: solo il dominio riservato .invalid.
      if (!/^[a-z0-9._-]{1,40}@demo\.invalid$/.test(e)) throw new BackendError('Nella demo gli inviti sono di prova: usa un indirizzo che finisce con @demo.invalid.', 'invalid');
      await commit((s) => {
        s.invites = s.invites.filter((i) => i.email !== e).concat({ email: e, role: r, createdAt: now(), acceptedAt: null });
      });
    },
    async deleteInvite(email) {
      need((await access()).owner);
      await commit((s) => {
        s.invites = s.invites.filter((i) => i.email !== email);
      });
    },
    async listProposals() {
      const a = await access();
      return structuredClone((a.s.proposals ?? []).filter((p) => a.owner || p.createdBy === a.uid));
    },
    async submitProposal(p) {
      const a = await access();
      const title = p.title.trim().slice(0, 120);
      if (title.length < 3) throw new BackendError('Scrivi almeno un titolo.', 'invalid');
      if (p.sourceUrl && !/^https:\/\/\S+$/.test(p.sourceUrl)) throw new BackendError('Il link deve iniziare con https://', 'invalid');
      await commit((s) => {
        s.proposals = [
          { id: crypto.randomUUID(), createdAt: now(), createdBy: a.uid, title, sourceUrl: p.sourceUrl || null, note: p.note?.slice(0, 1000) || null, status: 'pending', ownerNote: null },
          ...(s.proposals ?? []),
        ];
      });
    },
    async reviewProposal(id, status, ownerNote) {
      need((await access()).owner);
      await commit((s) => {
        const p = (s.proposals ?? []).find((x) => x.id === id);
        if (p) Object.assign(p, { status, ownerNote: ownerNote?.slice(0, 1000) || null });
      });
    },
    async deleteProposal(id) {
      const a = await access();
      const p = (a.s.proposals ?? []).find((x) => x.id === id);
      need(Boolean(p) && (a.owner || (p!.createdBy === a.uid && p!.status === 'pending')));
      await commit((s) => {
        s.proposals = (s.proposals ?? []).filter((x) => x.id !== id);
      });
    },
    async listCatalogDecisions() {
      return structuredClone((await load()).decisions ?? []);
    },
    async decideCandidate(candidateId, hash, decision, note) {
      need((await access()).owner);
      await commit((s) => {
        s.decisions = (s.decisions ?? [])
          .filter((d) => !(d.candidateId === candidateId && d.hash === hash))
          .concat({ candidateId, hash, decision, decidedAt: now(), note: note?.slice(0, 500) || null });
      });
    },
  };
}
