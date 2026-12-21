/**
 * Backend in memoria — SOLO per i test end-to-end (build `--mode e2e`).
 * vite.config.ts impedisce di attivarlo in un build di produzione.
 * Più persone sullo stesso «database» (localStorage): il login simulato cambia utente, le regole sono quelle del
 * server (account personali, diario privato, amici, ricordi condivisi: `social-local.ts`).
 */
import type { RecipeRow } from '@/domain/reconcile';
import type { ModelOutput } from '@/domain/rewrite/types';
import { isAvatar, normalizeUsername, type Avatar } from '@/domain/social';
import { keepOnDevice } from '@/state/privacy';
import { createLocalSeppia, seedSeppia, type LocalWork } from './seppia-local';
import * as social from './social-local';
import { BackendError, PRIVATE_SETTINGS, type Backend, type CatalogDecision, type Invite, type Proposal, type Member, type Role, type SessionUser, type SettingKey, type StorageInfo } from './types';

interface Db extends social.SocialStore {
  user: SessionUser | null;
  members: Member[];
  invites: Invite[];
  recipes: RecipeRow[];
  settings: Record<string, unknown>;
  blobs: Record<string, string>;
  proposals?: Proposal[];
  decisions?: CatalogDecision[];
  /** M10: il quaderno di Seppia e chi è Seppia (nei test lo dichiara il login simulato, oppure il riscatto del regalo). */
  seppia?: LocalWork[];
  seppiaId?: string | null;
  /** Risposta di modello preparata da un test, per provare l'anteprima della riscrittura. */
  testModel?: ModelOutput | null;
  /** Regalo simulato: un codice preparato dal test, chi l'ha creato, chi l'ha riscattato. */
  gift?: { code: string; createdBy: string; createdAt: string; redeemedBy: string | null; redeemedAt: string | null } | null;
}

/** Spazio foto simulato per account (il server vero decide il suo). */
const PHOTO_LIMIT_BYTES = 50 * 1024 * 1024;

const KEY = 'pastata:e2e-db';
function load(): Db {
  let db: Db = { ...social.emptySocial(), user: null, members: [], invites: [], recipes: [], settings: {}, blobs: {} };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) db = { ...db, ...(JSON.parse(raw) as Db) };
  } catch {
    /* ignora */
  }
  // Come la migrazione del database vero: la ricetta di esempio c'è dal primo avvio, una volta sola.
  if (seedSeppia(db)) localStorage.setItem(KEY, JSON.stringify(db));
  return db;
}

export interface E2ELoginOptions {
  /** Questo account ha riscattato il regalo. */
  seppia?: boolean;
  /** false: account appena creato, senza username (deve passare da «Come ti chiamiamo in cucina?»). */
  onboard?: boolean;
  username?: string;
  avatar?: Avatar;
}

export function createMemoryBackend(): Backend {
  // Il finto «server» sta in localStorage: la pulizia dei dati personali all'uscita non deve cancellarlo.
  keepOnDevice(new RegExp(`^${KEY}$`));
  let db = load();
  const listeners = new Set<(u: SessionUser | null) => void>();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const uid = () => db.user?.id ?? null;
  const role = (): Role | null => db.members.find((m) => m.userId === db.user?.id)?.role ?? null;
  const need = (ok: boolean) => {
    if (!ok) throw new BackendError('Non hai i permessi per questa operazione.', 'forbidden');
  };
  const signedIn = () => {
    if (!db.user) throw new BackendError('Accesso richiesto.', 'auth');
  };
  const hasRole = () => role() !== null;
  const isOwner = () => role() === 'owner';
  const now = () => new Date().toISOString();
  const isSeppia = () => Boolean(db.user) && db.seppiaId === db.user!.id;
  const dropBlobs = (paths: string[]) => paths.forEach((p) => delete db.blobs[p]);
  /** Legge lo stato più recente (un'altra scheda o un altro «dispositivo» di prova può averlo cambiato), applica e salva. */
  const tx = <T>(f: () => T): T => {
    db = load();
    const out = f();
    save();
    return out;
  };
  const read = <T>(f: () => T): T => {
    db = load();
    return f();
  };

  // Controlli per i test: login simulato con ruolo dichiarato.
  (window as unknown as { __pastataE2E: unknown }).__pastataE2E = {
    /**
     * Cambia utente. Al primo accesso crea l'account, con il profilo già completo (username ricavato dall'email)
     * salvo `onboard: false`. `role`: ruolo nel ricettario (null = nessuno, come la maggior parte delle persone).
     */
    login(email: string, r: Role | null, name = 'Test', opts: E2ELoginOptions = {}) {
      db = load();
      db.user = { id: 'u-' + email, email, name };
      const fresh = !db.users.some((u) => u.id === db.user!.id);
      const account = social.ensureUser(db, db.user, { avatar: isAvatar(opts.avatar) ? opts.avatar : undefined });
      if (opts.seppia) db.seppiaId = db.user.id;
      if (fresh && opts.onboard !== false) account.username = opts.username ? normalizeUsername(opts.username) : social.freeUsername(db, email.split('@')[0]!);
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
    /** Regalo di prova creato dall'utente corrente: il codice dato vale una volta; il suo ricordo n. 1 ne fa parte. */
    seedGift(code: string) {
      db = load();
      if (!db.user) throw new Error('seedGift: serve un utente');
      db.gift = { code: code.toUpperCase().replace(/[^A-Z0-9]/g, ''), createdBy: db.user.id, createdAt: now(), redeemedBy: null, redeemedAt: null };
      for (const e of db.entries) if (e.ownerId === db.user.id && e.number === 1) e.gift = true;
      save();
    },
    /** Lo stato grezzo, per i controlli dei test (chi vede che cosa). */
    dump: () => structuredClone(load()),
  };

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

  const storageInfo = (): StorageInfo => {
    const mine = social.photoUsage(db, uid());
    const info: StorageInfo = { level: mine.usedBytes > PHOTO_LIMIT_BYTES * 0.85 ? 'warning' : 'ok', mine: { ...mine, limitBytes: PHOTO_LIMIT_BYTES } };
    if (isOwner()) {
      // Chi gestisce il ricettario vede i totali: solo numeri.
      const all = db.entries.flatMap((e) => e.photos);
      const used = all.reduce((n, p) => n + (p.bytes ?? 0), 0);
      Object.assign(info, { usedBytes: used, activeBytes: used, quotaBytes: 900_000_000, limitBytes: 900_000_000, freeBytes: 900_000_000 - used, count: all.length, averageBytes: all.length ? used / all.length : 0, pending: 0, pendingBytes: 0, toDelete: 0, toDeleteBytes: 0 });
    }
    return info;
  };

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
      tx(() => {
        db.user = null;
      });
      listeners.forEach((l) => l(null));
    },
    async signOutEverywhere() {
      tx(() => {
        db.user = null;
      });
      listeners.forEach((l) => l(null));
    },
    async deleteAccount() {
      tx(() => {
        signedIn();
        const id = db.user!.id;
        if (isOwner() && db.members.filter((m) => m.role === 'owner').length < 2) {
          throw new BackendError('Gestisci tu il ricettario: prima passa la gestione a un’altra persona dal pannello.', 'invalid');
        }
        dropBlobs(social.deleteAccount(db, id));
        db.members = db.members.filter((m) => m.userId !== id);
        for (const p of db.proposals ?? []) if (p.createdBy === id) p.createdBy = null;
        if (db.seppiaId === id) db.seppiaId = null;
        db.user = null;
      });
      listeners.forEach((l) => l(null));
    },
    exportMyData: async () => read(() => ({ ...social.exportMyData(db, uid()), proposals: (db.proposals ?? []).filter((p) => p.createdBy === uid()) })),
    async storage() {
      return read(() => {
        signedIn();
        return storageInfo();
      });
    },
    async claimInvite() {
      return tx(() => {
        signedIn();
        const existing = role();
        if (existing) return existing;
        const inv = db.invites.find((i) => i.email === db.user!.email.toLowerCase() && !i.acceptedAt);
        if (!inv) return null;
        inv.acceptedAt = now();
        db.members.push({ userId: db.user!.id, email: db.user!.email, displayName: db.user!.name ?? null, role: inv.role, createdAt: now() });
        return inv.role;
      });
    },
    async myRole() {
      return read(role);
    },
    async isSeppia() {
      return read(isSeppia);
    },
    seppia,

    profile: async () => read(() => social.profileOf(db, uid())),
    updateProfile: async (patch) => tx(() => social.updateProfile(db, uid(), patch, { gift: isSeppia() })),
    getState: async (key) => read(() => social.getState(db, uid(), key)),
    putState: async (key, value) => tx(() => social.putState(db, uid(), key, value)),

    friends: async () => read(() => social.friendsOverview(db, uid())),
    findPerson: async (username) => read(() => social.findPerson(db, uid(), username)),
    requestFriend: async (username) => tx(() => social.requestFriend(db, uid(), username)),
    answerFriend: async (username, accept) => tx(() => social.answerFriend(db, uid(), username, accept)),
    cancelFriendRequest: async (username) => tx(() => social.cancelFriendRequest(db, uid(), username)),
    removeFriend: async (username) => tx(() => social.removeFriend(db, uid(), username)),
    blockPerson: async (username) => tx(() => dropBlobs(social.blockPerson(db, uid(), username))),
    unblockPerson: async (username) => tx(() => social.unblockPerson(db, uid(), username)),

    listNotifications: async () => read(() => social.listNotifications(db, uid())),
    markNotificationsRead: async (ids) => tx(() => social.markNotificationsRead(db, uid(), ids)),
    unreadCount: async () => read(() => social.unreadCount(db, uid())),

    async listRecipeRows() {
      db = load();
      return db.recipes;
    },
    async upsertRecipe(row) {
      need(isOwner()); // M07: catalogo solo dell'owner (come sul server)
      // Come il server: le ricette di Seppia non passano dall'editor del ricettario.
      if (db.recipes.some((r) => r.id === row.id && r.author === 'seppia') || (row.data as { personal?: unknown } | null)?.personal) {
        throw new BackendError('Questa è una ricetta di Seppia: si modifica solo dalla sua sezione.', 'forbidden');
      }
      tx(() => {
        db.recipes = db.recipes.filter((r) => r.id !== row.id).concat({ ...row, updated_at: now() });
      });
    },
    async getSettings() {
      // Dedica e storia sono del regalo: le legge solo chi ha un ruolo nel ricettario.
      return read(() => (hasRole() ? db.settings : Object.fromEntries(Object.entries(db.settings).filter(([k]) => !PRIVATE_SETTINGS.includes(k as SettingKey)))));
    },
    async setSetting(key, value) {
      tx(() => {
        need(isOwner());
        db.settings[key] = value;
      });
    },
    listCollections: async () => read(() => social.listCollections(db, uid())),
    setCollection: async (recipeId, kind, on) => tx(() => social.setCollection(db, uid(), recipeId, kind, on)),

    listDiary: async () => read(() => social.listDiary(db, uid())),
    nextDiaryNumber: async () => read(() => social.nextDiaryNumber(db, uid())),
    saveDiaryEntry: async (e) => tx(() => social.saveDiaryEntry(db, uid(), e)),
    deleteDiaryEntry: async (id) => tx(() => dropBlobs(social.deleteDiaryEntry(db, uid(), id))),
    setRatings: async (entryId, ratings) => tx(() => social.setRatings(db, uid(), entryId, ratings)),
    setMemoryPeople: async (entryId, usernames) =>
      tx(() => {
        const res = social.setMemoryPeople(db, uid(), entryId, usernames);
        dropBlobs(res.removed);
        return res.entry;
      }),
    listMemoryInvites: async () => read(() => social.listMemoryInvites(db, uid())),
    answerMemoryInvite: async (entryId, accept) => tx(() => social.answerMemoryInvite(db, uid(), entryId, accept)),
    leaveMemory: async (entryId) => tx(() => dropBlobs(social.leaveMemory(db, uid(), entryId))),
    async uploadPhoto(entryId, file, meta, onProgress) {
      const dataUrl = await new Promise<string>((res) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result as string);
        fr.readAsDataURL(file);
      });
      onProgress?.(1);
      return tx(() => {
        if (social.photoUsage(db, uid()).usedBytes + file.size > PHOTO_LIMIT_BYTES) throw new BackendError('Hai finito il tuo spazio per le foto: elimina qualche foto e riprova.', 'quota');
        const photo = social.addPhoto(db, uid(), entryId, { id: crypto.randomUUID(), ext: meta.ext, width: meta.width, height: meta.height, bytes: file.size });
        db.blobs[photo.path] = dataUrl;
        return photo;
      });
    },
    deletePhoto: async (photo) => tx(() => dropBlobs(social.deletePhoto(db, uid(), photo.id))),
    async photoUrl(path) {
      return read(() => {
        need(social.canSeePhoto(db, uid(), path));
        return db.blobs[path] ?? '';
      });
    },

    async listMembers() {
      // Solo chi gestisce il ricettario, e solo chi ha un ruolo: non è l'elenco degli account.
      return read(() => {
        need(isOwner());
        return db.members;
      });
    },
    async setMemberRole(userId, r) {
      tx(() => {
        need(isOwner());
        const m = db.members.find((x) => x.userId === userId)!;
        if (m.role === 'owner' && r !== 'owner' && db.members.filter((x) => x.role === 'owner').length < 2) {
          throw new BackendError('Serve almeno un owner: nomina prima un altro owner.', 'invalid');
        }
        m.role = r;
      });
    },
    async removeMember(userId) {
      tx(() => {
        need(isOwner());
        const m = db.members.find((x) => x.userId === userId);
        if (m?.role === 'owner' && db.members.filter((x) => x.role === 'owner').length < 2) {
          throw new BackendError('Serve almeno un owner: nomina prima un altro owner.', 'invalid');
        }
        // Si toglie il ruolo, non l'account: diario, amici e raccolte di quella persona restano suoi.
        db.members = db.members.filter((x) => x.userId !== userId);
      });
    },
    async listInvites() {
      return read(() => {
        need(isOwner());
        return db.invites;
      });
    },
    async createInvite(email, r) {
      tx(() => {
        need(isOwner());
        db.invites = db.invites.filter((i) => i.email !== email.toLowerCase()).concat({ email: email.toLowerCase(), role: r, createdAt: now(), acceptedAt: null });
      });
    },
    async deleteInvite(email) {
      tx(() => {
        need(isOwner());
        db.invites = db.invites.filter((i) => i.email !== email);
      });
    },
    async listProposals() {
      return read(() => {
        signedIn();
        return (db.proposals ?? []).filter((p) => isOwner() || p.createdBy === db.user?.id);
      });
    },
    async submitProposal(p) {
      tx(() => {
        signedIn();
        db.proposals = [{ id: `p-${Date.now()}`, createdAt: now(), createdBy: db.user!.id, title: p.title, sourceUrl: p.sourceUrl, note: p.note, status: 'pending', ownerNote: null }, ...(db.proposals ?? [])];
      });
    },
    async reviewProposal(id, status, ownerNote) {
      tx(() => {
        need(isOwner());
        const p = (db.proposals ?? []).find((x) => x.id === id);
        if (p) Object.assign(p, { status, ownerNote });
      });
    },
    async deleteProposal(id) {
      tx(() => {
        const p = (db.proposals ?? []).find((x) => x.id === id);
        need(Boolean(p) && (isOwner() || (p!.createdBy === db.user?.id && p!.status === 'pending')));
        db.proposals = (db.proposals ?? []).filter((x) => x.id !== id);
      });
    },
    async listCatalogDecisions() {
      return read(() => db.decisions ?? []);
    },
    async decideCandidate(candidateId, hash, decision, note) {
      tx(() => {
        need(isOwner());
        db.decisions = (db.decisions ?? []).filter((d) => !(d.candidateId === candidateId && d.hash === hash)).concat({ candidateId, hash, decision, decidedAt: now(), note });
      });
    },

    // Regalo simulato, con le stesse conseguenze di quello vero: gestione del ricettario, ricordo condiviso, amicizia.
    gift: {
      status: async () =>
        read(() => {
          const g = db.gift;
          return {
            configured: true,
            available: Boolean(g && !g.redeemedBy),
            redeemed: Boolean(g?.redeemedBy),
            mine: Boolean(g?.redeemedBy && g.redeemedBy === uid()),
            memory: Boolean(g && db.entries.some((e) => e.ownerId === g.createdBy && e.gift)),
          };
        }),
      redeem: async (code) =>
        tx(() => {
          signedIn();
          const g = db.gift;
          const me = db.user!;
          if (g?.redeemedBy === me.id) return { ok: true, already: true };
          if (!g || g.redeemedBy || g.code !== code.toUpperCase().replace(/[^A-Z0-9]/g, '')) throw new BackendError('Questo codice non è valido.', 'invalid', { attemptsLeft: 4 });
          // Chi gestiva il ricettario resta come collaboratore; chi riscatta lo gestisce da ora.
          for (const m of db.members) if (m.role === 'owner') m.role = 'collaborator';
          const mine = db.members.find((m) => m.userId === me.id);
          if (mine) mine.role = 'owner';
          else db.members.push({ userId: me.id, email: me.email, displayName: me.name ?? null, role: 'owner', createdAt: now() });
          db.seppiaId = me.id;
          social.shareGift(db, g.createdBy, me.id);
          g.redeemedBy = me.id;
          g.redeemedAt = now();
          return { ok: true, already: false };
        }),
      adminState: async () =>
        read(() => {
          need(isOwner());
          const g = db.gift;
          return { configured: true, state: !g ? 'none' : g.redeemedBy ? 'redeemed' : 'active', createdAt: g?.createdAt ?? null, expiresAt: null, redeemedAt: g?.redeemedAt ?? null, redeemedBy: null };
        }),
      create: async () =>
        tx(() => {
          need(isOwner());
          const code = `TEST-${Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('').replace(/(.{5})(?=.)/g, '$1-')}`;
          db.gift = { code: code.replace(/[^A-Z0-9]/g, ''), createdBy: db.user!.id, createdAt: now(), redeemedBy: null, redeemedAt: null };
          return { code, expiresAt: null };
        }),
      revoke: async () =>
        tx(() => {
          need(isOwner());
          db.gift = null;
        }),
    },
  };
}
