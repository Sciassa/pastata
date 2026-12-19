/**
 * Backend DEMO — solo nel build `--mode demo` (vedi vite.config.ts e __DEMO__).
 *
 * Tutto resta in questo browser: IndexedDB per dati e foto (le foto come Blob, mai Base64 in localStorage),
 * localStorage solo per la persona scelta. Nessuna richiesta di rete, nessun account reale, nessun token.
 * Le persone sono finte e i loro ruoli valgono solo qui: non esistono nella versione vera e non vi si possono importare.
 * Le regole di accesso imitano le policy RLS, perché la demo mostri lo stesso comportamento della versione vera.
 */
import { z } from 'zod';
import type { RecipeRow } from '@/domain/reconcile';
import { cleanWorks, createLocalSeppia, seedSeppia, type LocalWork } from './seppia-local';
import {
  BackendError,
  PRIVATE_SETTINGS,
  type Backend,
  type CollectionKind,
  type DiaryEntry,
  type DiaryPhoto,
  type Invite,
  type Member,
  type Role,
  type SessionUser,
  type SettingKey,
  type Proposal,
  type CatalogDecision,
} from './types';

// La CSP vieta eval: Zod non prova nemmeno a compilare i validatori con new Function.
z.config({ jitless: true });

export const DEMO_DB_NAME = 'pastata-demo';
const DB_VERSION = 1;
/** Versione del documento salvato. Se cambia la forma dei dati, aggiungere un passo in MIGRATIONS. */
export const DEMO_SCHEMA = 1;
const SESSION_KEY = 'pastata-demo:persona';
const MAX_IMPORT_BYTES = 80 * 1024 * 1024;
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

export type DemoPersonaId = 'seppia' | 'pietro' | 'ospite';
export interface DemoPersona {
  id: DemoPersonaId;
  name: string;
  role: Role;
  blurb: string;
}
/** Persone di prova. Indirizzi nel dominio riservato .invalid: non sono e non possono essere email reali. */
export const DEMO_PERSONAS: readonly DemoPersona[] = [
  { id: 'seppia', name: 'Seppia', role: 'owner', blurb: 'Chi ha ricevuto il regalo: le sue ricette, diario, accessi, backup.' },
  { id: 'pietro', name: 'Pietro', role: 'collaborator', blurb: 'Collaboratore: scrive e corregge il diario, propone ricette.' },
  { id: 'ospite', name: 'Ospite', role: 'member', blurb: 'Invitato: legge e scrive nel diario, niente pannello.' },
];
const personaUser = (p: DemoPersona): SessionUser => ({ id: `demo-${p.id}`, email: `${p.id}@demo.invalid`, name: p.name });

interface DemoState {
  schema: number;
  createdAt: string;
  members: Member[];
  invites: Invite[];
  recipes: RecipeRow[];
  settings: Partial<Record<SettingKey, unknown>>;
  collections: Array<{ userId: string; recipeId: string; kind: CollectionKind }>;
  diary: DiaryEntry[];
  /** M07: assenti negli stati salvati prima di questa versione (si leggono come vuoti). */
  proposals?: Proposal[];
  decisions?: CatalogDecision[];
  /** M10: il quaderno di Seppia. Assente finché la sezione non è stata preparata (poi resta, anche vuota). */
  seppia?: LocalWork[];
}

const now = () => new Date().toISOString();
function freshState(): DemoState {
  return {
    schema: DEMO_SCHEMA,
    createdAt: now(),
    members: DEMO_PERSONAS.map((p) => ({ userId: personaUser(p).id, email: personaUser(p).email, displayName: p.name, role: p.role, createdAt: now() })),
    invites: [],
    recipes: [],
    settings: {},
    collections: [],
    diary: [],
  };
}

/** Passi di migrazione: chiave = versione di partenza. Oggi non ce ne sono (schema 1). */
const MIGRATIONS: Record<number, (s: DemoState) => DemoState> = {};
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
  /** Sostituisce diario, foto, ricette e impostazioni con quelli del file. Persone e ruoli non si importano. */
  importAll(file: Blob): Promise<{ entries: number; photos: number }>;
  /** Cancella tutto ciò che la demo ha salvato in questo browser. */
  reset(): Promise<void>;
  usage(): Promise<{ usage: number; quota: number } | null>;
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

  async function load(): Promise<DemoState> {
    if (state) return state;
    const db = await conn();
    state = migrateDemoState(await get<DemoState>(db, 'state', 'db'));
    // La ricetta di esempio c'è dal primo avvio, una volta sola (resta in memoria finché non c'è una scrittura).
    seedSeppia(state);
    return state;
  }
  /** Scrive il nuovo stato (e le foto) in un'unica transazione: o tutto o niente. */
  async function commit(mut: (s: DemoState) => void, photos: { put?: Array<[string, Blob]>; del?: string[]; clear?: boolean } = {}) {
    const cur = await load();
    const next = structuredClone(cur);
    mut(next);
    const db = await conn();
    try {
      const tx = db.transaction(['state', 'photos'], 'readwrite');
      const ps = tx.objectStore('photos');
      if (photos.clear) ps.clear();
      photos.del?.forEach((p) => ps.delete(p));
      photos.put?.forEach(([p, b]) => ps.put(b, p));
      tx.objectStore('state').put(next, 'db');
      await done(tx);
    } catch (e) {
      throw wrap(e);
    }
    state = next;
  }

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
    return { s, r, uid: user()?.id ?? null, member: r !== null, editor: r === 'collaborator' || r === 'owner', owner: r === 'owner' };
  };
  const emit = () => listeners.forEach((l) => l(user()));
  const lastOwner = (s: DemoState, userId: string) => s.members.find((m) => m.userId === userId)?.role === 'owner' && s.members.filter((m) => m.role === 'owner').length < 2;

  const demo: DemoControls = {
    personas: DEMO_PERSONAS,
    current: persona,
    async signInAs(id) {
      if (!DEMO_PERSONAS.some((p) => p.id === id)) throw new BackendError('Persona sconosciuta.', 'invalid');
      localStorage.setItem(SESSION_KEY, id);
      emit();
    },
    async exportAll() {
      const s = await load();
      const db = await conn();
      const photos: Array<{ path: string; dataUrl: string }> = [];
      for (const e of s.diary) {
        for (const p of e.photos) {
          const b = await get<Blob>(db, 'photos', p.path);
          if (b) photos.push({ path: p.path, dataUrl: await blobToDataUrl(b) });
        }
      }
      const out = { format: 'pastata-demo-export', schema: DEMO_SCHEMA, exportedAt: now(), data: { recipes: s.recipes, settings: s.settings, collections: s.collections, diary: s.diary, seppia: s.seppia ?? [] }, photos };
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
      const personaIds = new Set(DEMO_PERSONAS.map((p) => personaUser(p).id));
      const wanted = new Set(parsed.data.diary.flatMap((e) => e.photos.map((p) => p.path)));
      const put: Array<[string, Blob]> = [];
      for (const p of parsed.photos) {
        if (!wanted.has(p.path)) continue;
        const b = await dataUrlToBlob(p.dataUrl);
        if (b.size > MAX_PHOTO_BYTES) throw new BackendError('Una foto nel file è troppo grande.', 'invalid');
        put.push([p.path, b]);
      }
      await commit(
        (s) => {
          // Persone, ruoli e inviti restano quelli della demo: non si importano mai.
          s.recipes = parsed.data.recipes as RecipeRow[];
          // File salvato prima che la sezione esistesse: si riparte con la ricetta di esempio.
          s.seppia = cleanWorks(parsed.data.seppia);
          seedSeppia(s);
          s.settings = Object.fromEntries(Object.entries(parsed.data.settings).filter(([k]) => SETTING_KEYS.includes(k as SettingKey)));
          s.collections = parsed.data.collections.filter((c) => personaIds.has(c.userId));
          s.diary = parsed.data.diary as unknown as DiaryEntry[];
        },
        { clear: true, put },
      );
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
      return { entries: parsed.data.diary.length, photos: put.length };
    },
    async reset() {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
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
    // Nella demo «Seppia» è la persona di prova con quel nome: simula chi ha riscattato il regalo.
    allowed: () => persona()?.id === 'seppia',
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
      localStorage.removeItem(SESSION_KEY);
      emit();
    },
    async claimInvite() {
      const { r, uid } = await access();
      if (!uid) throw new BackendError('Accesso richiesto', 'auth');
      return r;
    },
    async myRole() {
      return (await access()).r;
    },
    async isSeppia() {
      return persona()?.id === 'seppia';
    },
    seppia,
    async listRecipeRows() {
      return structuredClone((await load()).recipes);
    },
    async upsertRecipe(row) {
      const a = await access();
      need(a.owner); // M07: catalogo solo dell'owner (come le RLS)
      // Come il server: le ricette di Seppia non passano dall'editor del ricettario.
      if (a.s.recipes.some((r) => r.id === row.id && r.author === 'seppia') || (row.data as { personal?: unknown } | null)?.personal) {
        throw new BackendError('Questa è una ricetta di Seppia: si modifica solo dalla sua sezione.', 'forbidden');
      }
      await commit((s) => {
        s.recipes = s.recipes.filter((r) => r.id !== row.id).concat({ ...row, updated_at: now() });
      });
    },
    async getSettings() {
      const a = await access();
      const all = structuredClone(a.s.settings);
      return a.member ? all : Object.fromEntries(Object.entries(all).filter(([k]) => !PRIVATE_SETTINGS.includes(k as SettingKey)));
    },
    async setSetting(key, value) {
      need((await access()).owner);
      await commit((s) => {
        s.settings[key] = value;
      });
    },
    async listCollections() {
      const a = await access();
      need(a.member);
      return a.s.collections.filter((c) => c.userId === a.uid).map(({ recipeId, kind }) => ({ recipeId, kind }));
    },
    async setCollection(recipeId, kind, on) {
      const a = await access();
      need(a.member);
      await commit((s) => {
        s.collections = s.collections.filter((c) => !(c.userId === a.uid && c.recipeId === recipeId && c.kind === kind));
        if (on) s.collections.push({ userId: a.uid!, recipeId, kind });
      });
    },
    async listDiary() {
      const a = await access();
      need(a.member);
      return structuredClone(a.s.diary).sort((x, y) => y.number - x.number);
    },
    async nextDiaryNumber() {
      return (await load()).diary.reduce((m, e) => Math.max(m, e.number), 0) + 1;
    },
    async saveDiaryEntry(e) {
      const a = await access();
      need(a.member);
      let saved: DiaryEntry | undefined;
      if (e.id) {
        const cur = a.s.diary.find((d) => d.id === e.id);
        if (!cur) throw new BackendError('Voce non trovata', 'invalid');
        need(cur.createdBy === a.uid || a.editor);
        if (a.s.diary.some((d) => d.number === e.number && d.id !== e.id)) throw new BackendError('Numero già usato', 'invalid');
        await commit((s) => {
          const t = s.diary.find((d) => d.id === e.id)!;
          // created_by non cambia mai, come nel trigger keep_created_by.
          Object.assign(t, e, { createdBy: t.createdBy, updatedAt: now() });
          saved = t;
        });
      } else {
        if (a.s.diary.some((d) => d.number === e.number)) throw new BackendError('Numero già usato', 'invalid');
        const entry: DiaryEntry = { ...e, id: crypto.randomUUID(), createdBy: a.uid, createdAt: now(), updatedAt: now(), ratings: [], photos: [] };
        await commit((s) => {
          s.diary.push(entry);
        });
        saved = entry;
      }
      return structuredClone(saved!);
    },
    async deleteDiaryEntry(id) {
      const a = await access();
      const cur = a.s.diary.find((d) => d.id === id);
      need(Boolean(cur) && a.member && (a.editor || cur!.createdBy === a.uid));
      await commit(
        (s) => {
          s.diary = s.diary.filter((d) => d.id !== id);
        },
        { del: cur!.photos.map((p) => p.path) },
      );
    },
    async setRatings(entryId, ratings) {
      const a = await access();
      need(a.member);
      if (!a.s.diary.some((d) => d.id === entryId)) throw new BackendError('Voce non trovata', 'invalid');
      const clean = ratings.filter((r) => r.participant.trim() && Number.isInteger(r.score) && r.score >= 1 && r.score <= 10).slice(0, 20);
      await commit((s) => {
        s.diary.find((d) => d.id === entryId)!.ratings = clean;
      });
    },
    async uploadPhoto(entryId, file, meta, onProgress) {
      const a = await access();
      need(a.member);
      if (!a.s.diary.some((d) => d.id === entryId)) throw new BackendError('Voce non trovata', 'invalid');
      if (!['image/webp', 'image/jpeg'].includes(file.type)) throw new BackendError('Formato non supportato.', 'invalid');
      if (file.size > MAX_PHOTO_BYTES) throw new BackendError('Foto troppo grande.', 'invalid');
      const id = crypto.randomUUID();
      const path = `entries/${entryId}/${id}.${meta.ext}`;
      const photo: DiaryPhoto = { id, entryId, path, width: meta.width, height: meta.height, bytes: file.size, caption: null, createdBy: a.uid, createdAt: now() };
      onProgress?.(0.5);
      await commit(
        (s) => {
          s.diary.find((d) => d.id === entryId)!.photos.push(photo);
        },
        { put: [[path, file]] },
      );
      onProgress?.(1);
      return structuredClone(photo);
    },
    async deletePhoto(photo) {
      const a = await access();
      need(a.member && (a.editor || photo.createdBy === a.uid));
      await commit(
        (s) => {
          const e = s.diary.find((d) => d.id === photo.entryId);
          if (e) e.photos = e.photos.filter((p) => p.id !== photo.id);
        },
        { del: [photo.path] },
      );
      const u = urls.get(photo.path);
      if (u) URL.revokeObjectURL(u);
      urls.delete(photo.path);
    },
    async photoUrl(path) {
      need((await access()).member);
      const cached = urls.get(path);
      if (cached) return cached;
      const b = await get<Blob>(await conn(), 'photos', path);
      if (!b) throw new BackendError('Foto non trovata in questo browser.', 'invalid');
      const u = URL.createObjectURL(b);
      urls.set(path, u);
      return u;
    },
    async listMembers() {
      need((await access()).member);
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
      await commit((s) => {
        s.members = s.members.filter((x) => x.userId !== userId);
      });
    },
    async updateMyName(name) {
      const a = await access();
      need(a.member);
      await commit((s) => {
        const m = s.members.find((x) => x.userId === a.uid);
        if (m) m.displayName = name.slice(0, 60);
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
      need(a.member);
      return structuredClone((a.s.proposals ?? []).filter((p) => a.owner || p.createdBy === a.uid));
    },
    async submitProposal(p) {
      const a = await access();
      need(a.member);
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
      need(Boolean(p) && a.member && (a.owner || (p!.createdBy === a.uid && p!.status === 'pending')));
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
