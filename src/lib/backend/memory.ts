/**
 * Backend in memoria — SOLO per i test end-to-end (build `--mode e2e`).
 * vite.config.ts impedisce di attivarlo in un build di produzione.
 * Riproduce le regole di accesso principali delle policy RLS per poter testare l'interfaccia.
 */
import type { RecipeRow } from '@/domain/reconcile';
import type { ModelOutput } from '@/domain/rewrite/types';
import { createLocalSeppia, seedSeppia, type LocalWork } from './seppia-local';
import { BackendError, PRIVATE_SETTINGS, type Backend, type CatalogDecision, type DiaryEntry, type Invite, type Proposal, type Member, type Role, type SessionUser, type SettingKey } from './types';

interface Db {
  user: SessionUser | null;
  members: Member[];
  invites: Invite[];
  recipes: RecipeRow[];
  settings: Record<string, unknown>;
  collections: Array<{ userId: string; recipeId: string; kind: 'favorite' | 'to_try' | 'cooked' }>;
  diary: DiaryEntry[];
  blobs: Record<string, string>;
  proposals?: Proposal[];
  decisions?: CatalogDecision[];
  /** M10: il quaderno di Seppia e chi è Seppia (nei test lo dichiara il login simulato). */
  seppia?: LocalWork[];
  seppiaId?: string | null;
  /** Risposta di modello preparata da un test, per provare l'anteprima della riscrittura. */
  testModel?: ModelOutput | null;
}

const KEY = 'pastata:e2e-db';
function load(): Db {
  let db: Db = { user: null, members: [], invites: [], recipes: [], settings: {}, collections: [], diary: [], blobs: {} };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) db = JSON.parse(raw) as Db;
  } catch {
    /* ignora */
  }
  // Come la migrazione del database vero: la ricetta di esempio c'è dal primo avvio, una volta sola.
  if (seedSeppia(db)) localStorage.setItem(KEY, JSON.stringify(db));
  return db;
}

export function createMemoryBackend(): Backend {
  let db = load();
  const listeners = new Set<(u: SessionUser | null) => void>();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const role = (): Role | null => db.members.find((m) => m.userId === db.user?.id)?.role ?? null;
  const need = (ok: boolean) => {
    if (!ok) throw new BackendError('Non hai i permessi per questa operazione.', 'forbidden');
  };
  const isMember = () => role() !== null;
  const isEditor = () => role() === 'collaborator' || role() === 'owner';
  const isOwner = () => role() === 'owner';
  const now = () => new Date().toISOString();

  // Controlli per i test: login simulato con ruolo dichiarato.
  (window as unknown as { __pastataE2E: unknown }).__pastataE2E = {
    /** `seppia: true` = questo account ha riscattato il regalo (vale finché un altro login non lo dichiara a sua volta). */
    login(email: string, r: Role | null, name = 'Test', opts: { seppia?: boolean } = {}) {
      db = load();
      db.user = { id: 'u-' + email, email, name };
      if (opts.seppia) db.seppiaId = db.user.id;
      if (r && !db.members.some((m) => m.userId === db.user!.id)) {
        db.members.push({ userId: db.user.id, email, displayName: name, role: r, createdAt: now() });
      }
      save();
      listeners.forEach((l) => l(db.user));
    },
    logout() {
      db = load();
      db.user = null;
      save();
      listeners.forEach((l) => l(null));
    },
    reset() {
      localStorage.removeItem(KEY);
      db = load();
    },
    /** Prepara la risposta del «modello» per la prossima riscrittura (null = nessun modello: ripiego). */
    setTestModel(out: ModelOutput | null) {
      db = load();
      db.testModel = out;
      save();
    },
  };

  const isSeppia = () => Boolean(db.user) && db.seppiaId === db.user!.id;
  const seppia = createLocalSeppia({
    allowed: () => {
      db = load();
      return isSeppia();
    },
    async read() {
      db = load();
      return db;
    },
    async write(mut) {
      const next = structuredClone(load());
      mut(next);
      db = next;
      save();
    },
    testModel: () => load().testModel ?? null,
  });

  return {
    kind: 'memory',
    async getUser() {
      db = load();
      return db.user;
    },
    onAuthChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async signInWithGoogle() {
      throw new BackendError('Login Google non disponibile nei test: usa __pastataE2E.login().', 'not_configured');
    },
    async signOut() {
      db.user = null;
      save();
      listeners.forEach((l) => l(null));
    },
    async claimInvite() {
      if (!db.user) throw new BackendError('Accesso richiesto', 'auth');
      const existing = role();
      if (existing) return existing;
      const inv = db.invites.find((i) => i.email === db.user!.email.toLowerCase() && !i.acceptedAt);
      if (!inv) return null;
      inv.acceptedAt = now();
      db.members.push({ userId: db.user.id, email: db.user.email, displayName: db.user.name ?? null, role: inv.role, createdAt: now() });
      save();
      return inv.role;
    },
    async myRole() {
      return role();
    },
    async isSeppia() {
      db = load();
      return isSeppia();
    },
    seppia,
    async listRecipeRows() {
      db = load();
      return db.recipes;
    },
    async upsertRecipe(row) {
      need(isOwner()); // M07: catalogo solo dell'owner (come le RLS)
      // Come il server: le ricette di Seppia non passano dall'editor del ricettario.
      if (db.recipes.some((r) => r.id === row.id && r.author === 'seppia') || (row.data as { personal?: unknown } | null)?.personal) {
        throw new BackendError('Questa è una ricetta di Seppia: si modifica solo dalla sua sezione.', 'forbidden');
      }
      db.recipes = db.recipes.filter((r) => r.id !== row.id).concat({ ...row, updated_at: now() });
      save();
    },
    async getSettings() {
      return isMember() ? db.settings : Object.fromEntries(Object.entries(db.settings).filter(([k]) => !PRIVATE_SETTINGS.includes(k as SettingKey)));
    },
    async setSetting(key, value) {
      need(isOwner());
      db.settings[key] = value;
      save();
    },
    async listCollections() {
      need(isMember());
      return db.collections.filter((c) => c.userId === db.user!.id).map(({ recipeId, kind }) => ({ recipeId, kind }));
    },
    async setCollection(recipeId, kind, on) {
      need(isMember());
      const uid = db.user!.id;
      db.collections = db.collections.filter((c) => !(c.userId === uid && c.recipeId === recipeId && c.kind === kind));
      if (on) db.collections.push({ userId: uid, recipeId, kind });
      save();
    },
    async listDiary() {
      need(isMember());
      return structuredClone(db.diary).sort((a, b) => b.number - a.number);
    },
    async nextDiaryNumber() {
      return db.diary.reduce((m, e) => Math.max(m, e.number), 0) + 1;
    },
    async saveDiaryEntry(e) {
      need(isMember());
      if (e.id) {
        const cur = db.diary.find((d) => d.id === e.id);
        if (!cur) throw new BackendError('Voce non trovata', 'invalid');
        need(cur.createdBy === db.user!.id || isEditor());
        Object.assign(cur, e, { updatedAt: now() });
        save();
        return structuredClone(cur);
      }
      if (db.diary.some((d) => d.number === e.number)) throw new BackendError('Numero già usato', 'invalid');
      const entry: DiaryEntry = { ...e, id: crypto.randomUUID(), createdBy: db.user!.id, createdAt: now(), updatedAt: now(), ratings: [], photos: [] };
      db.diary.push(entry);
      save();
      return structuredClone(entry);
    },
    async deleteDiaryEntry(id) {
      const cur = db.diary.find((d) => d.id === id);
      need(Boolean(cur) && (isEditor() || cur!.createdBy === db.user?.id));
      db.diary = db.diary.filter((d) => d.id !== id);
      save();
    },
    async setRatings(entryId, ratings) {
      need(isMember());
      const cur = db.diary.find((d) => d.id === entryId)!;
      cur.ratings = ratings;
      save();
    },
    async uploadPhoto(entryId, file, meta, onProgress) {
      need(isMember());
      const dataUrl = await new Promise<string>((res) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result as string);
        fr.readAsDataURL(file);
      });
      onProgress?.(1);
      const id = crypto.randomUUID();
      const path = `entries/${entryId}/${id}.${meta.ext}`;
      db.blobs[path] = dataUrl;
      const photo = { id, entryId, path, width: meta.width, height: meta.height, bytes: file.size, caption: null, createdBy: db.user!.id, createdAt: now() };
      db.diary.find((d) => d.id === entryId)!.photos.push(photo);
      save();
      return structuredClone(photo);
    },
    async deletePhoto(photo) {
      need(isEditor() || photo.createdBy === db.user?.id);
      const e = db.diary.find((d) => d.id === photo.entryId);
      if (e) e.photos = e.photos.filter((p) => p.id !== photo.id);
      delete db.blobs[photo.path];
      save();
    },
    async photoUrl(path) {
      need(isMember());
      return db.blobs[path] ?? '';
    },
    async listMembers() {
      need(isMember());
      return db.members;
    },
    async setMemberRole(userId, r) {
      need(isOwner());
      const m = db.members.find((x) => x.userId === userId)!;
      if (m.role === 'owner' && r !== 'owner' && db.members.filter((x) => x.role === 'owner').length < 2) {
        throw new BackendError('Serve almeno un owner: nomina prima un altro owner.', 'invalid');
      }
      m.role = r;
      save();
    },
    async removeMember(userId) {
      need(isOwner());
      const m = db.members.find((x) => x.userId === userId);
      if (m?.role === 'owner' && db.members.filter((x) => x.role === 'owner').length < 2) {
        throw new BackendError('Serve almeno un owner: nomina prima un altro owner.', 'invalid');
      }
      db.members = db.members.filter((x) => x.userId !== userId);
      save();
    },
    async updateMyName(name) {
      const m = db.members.find((x) => x.userId === db.user?.id);
      if (m) m.displayName = name;
      save();
    },
    async listInvites() {
      need(isOwner());
      return db.invites;
    },
    async createInvite(email, r) {
      need(isOwner());
      db.invites = db.invites.filter((i) => i.email !== email.toLowerCase()).concat({ email: email.toLowerCase(), role: r, createdAt: now(), acceptedAt: null });
      save();
    },
    async deleteInvite(email) {
      need(isOwner());
      db.invites = db.invites.filter((i) => i.email !== email);
      save();
    },
    async listProposals() {
      need(isMember());
      return (db.proposals ?? []).filter((p) => isOwner() || p.createdBy === db.user?.id);
    },
    async submitProposal(p) {
      need(isMember());
      db.proposals = [{ id: `p-${Date.now()}`, createdAt: now(), createdBy: db.user!.id, title: p.title, sourceUrl: p.sourceUrl, note: p.note, status: 'pending', ownerNote: null }, ...(db.proposals ?? [])];
      save();
    },
    async reviewProposal(id, status, ownerNote) {
      need(isOwner());
      const p = (db.proposals ?? []).find((x) => x.id === id);
      if (p) Object.assign(p, { status, ownerNote });
      save();
    },
    async deleteProposal(id) {
      const p = (db.proposals ?? []).find((x) => x.id === id);
      need(Boolean(p) && (isOwner() || (p!.createdBy === db.user?.id && p!.status === 'pending')));
      db.proposals = (db.proposals ?? []).filter((x) => x.id !== id);
      save();
    },
    async listCatalogDecisions() {
      return db.decisions ?? [];
    },
    async decideCandidate(candidateId, hash, decision, note) {
      need(isOwner());
      db.decisions = (db.decisions ?? []).filter((d) => !(d.candidateId === candidateId && d.hash === hash)).concat({ candidateId, hash, decision, decidedAt: now(), note });
      save();
    },
  };
}
