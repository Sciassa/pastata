/**
 * Backend della versione vera: l'API dello stesso sito (/api/*), servita dal Worker.
 * - Nessun token nel browser: la sessione è un cookie HttpOnly che JavaScript non può leggere.
 * - Ogni permesso è deciso dal server; qui si traducono solo le risposte.
 */
import type { RecipeRow } from '@/domain/reconcile';
import { normalizeUsername } from '@/domain/social';
import { noteRowsEtag, readRowsCache } from '@/lib/rows-cache';
import {
  BackendError,
  type Backend,
  type CatalogDecision,
  type CollectionKind,
  type DiaryEntry,
  type DiaryEntryInput,
  type DiaryPhoto,
  type GiftAdminState,
  type GiftStatus,
  type Invite,
  type Member,
  type AiStatus,
  type AppNotification,
  type FriendsOverview,
  type MemoryInvite,
  type PersonCard,
  type Profile,
  type Proposal,
  type Relation,
  type RewriteReply,
  type Role,
  type SeppiaApi,
  type SeppiaListItem,
  type SeppiaWork,
  type SessionUser,
  type SettingKey,
  type StorageInfo,
} from './types';

interface Me {
  configured: boolean;
  user: SessionUser | null;
  role: Role | null;
  /** È chi ha riscattato il regalo (lo dice il server). */
  seppia?: boolean;
  profile?: Profile | null;
  unread?: number;
}

interface ApiError {
  error?: { code?: string; message?: string } & Record<string, unknown>;
}

const CODES: Record<string, BackendError['code']> = {
  auth: 'auth',
  forbidden: 'forbidden',
  invalid: 'invalid',
  not_found: 'invalid',
  conflict: 'conflict',
  quota: 'quota',
  rate_limited: 'rate_limited',
  not_configured: 'not_configured',
  unavailable: 'unavailable',
};

const OFFLINE = 'Il server non risponde. Controlla la connessione e riprova.';

function parseJson<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function createApiBackend(): Backend {
  let me: Promise<Me> | null = null;
  const listeners = new Set<(u: SessionUser | null) => void>();

  function toError(status: number, body: ApiError | null): BackendError {
    const e = body?.error;
    // 429 senza corpo dell'app: è il limite giornaliero gratuito del servizio (si azzera a mezzanotte UTC).
    if (!e?.code) return new BackendError(status === 429 ? 'Per oggi il servizio ha raggiunto il limite di richieste. Riprova domani.' : OFFLINE, 'unavailable');
    return new BackendError(e.message ?? 'Operazione non riuscita.', CODES[e.code] ?? 'unknown', e);
  }

  async function request<T>(path: string, init: { method?: string; json?: unknown } = {}): Promise<T> {
    const method = init.method ?? 'GET';
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (method !== 'GET') headers['X-Pastata'] = '1';
    if (init.json !== undefined) headers['Content-Type'] = 'application/json';
    let res: Response;
    try {
      res = await fetch(path, { method, headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined, credentials: 'same-origin', cache: 'no-store' });
    } catch {
      throw new BackendError(OFFLINE, 'unavailable');
    }
    const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
    // Se /api risponde con una pagina, il server dell'app non c'è (anteprima statica, sviluppo senza Worker).
    if (!isJson) throw res.ok ? new BackendError('L’area privata non è attiva su questa installazione.', 'not_configured') : toError(res.status, null);
    const body = (await res.json().catch(() => null)) as T & ApiError;
    if (!res.ok) {
      const err = toError(res.status, body);
      // Sessione scaduta o revocata mentre l'app è aperta: l'interfaccia torna subito allo stato "non connesso".
      if (err.code === 'auth' && me) {
        me = null;
        listeners.forEach((l) => l(null));
      }
      throw err;
    }
    return body;
  }

  const loadMe = (): Promise<Me> => (me ??= request<Me>('/api/me').catch((e: unknown): Me => {
    me = null;
    if (e instanceof BackendError && e.code === 'not_configured') return { configured: false, user: null, role: null };
    throw e;
  }));

  /**
   * Righe pubbliche del catalogo. Se in questo browser c'è già l'ultimo elenco, si chiede solo «è cambiato qualcosa?»:
   * quando nulla è cambiato il server risponde vuoto e non rilegge le ricette.
   */
  async function listRecipeRows(): Promise<RecipeRow[]> {
    const cached = readRowsCache();
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (cached?.etag) headers['If-None-Match'] = cached.etag;
    let res: Response;
    try {
      res = await fetch('/api/catalog/rows', { headers, credentials: 'same-origin', cache: 'no-store' });
    } catch {
      throw new BackendError(OFFLINE, 'unavailable');
    }
    if (res.status === 304 && cached) {
      noteRowsEtag(cached.etag);
      return cached.rows;
    }
    const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
    if (!isJson) throw res.ok ? new BackendError('L’area privata non è attiva su questa installazione.', 'not_configured') : toError(res.status, null);
    const body = (await res.json().catch(() => null)) as RecipeRow[] & ApiError;
    if (!res.ok || !Array.isArray(body)) throw toError(res.status, body);
    noteRowsEtag(res.headers.get('etag'));
    return body;
  }

  const person = (username: string) => encodeURIComponent(normalizeUsername(username));
  const sp = (id: string, tail = '') => `/api/seppia/recipes/${encodeURIComponent(id)}${tail}`;
  const seppia: SeppiaApi = {
    list: () => request<SeppiaListItem[]>('/api/seppia/recipes'),
    get: (id) => request<SeppiaWork>(sp(id)),
    create: (draft, originalText) => request<SeppiaWork>('/api/seppia/recipes', { method: 'POST', json: { draft, originalText } }),
    save: (id, baseRev, draft, originalText) => request<SeppiaWork>(sp(id), { method: 'PUT', json: { baseRev, draft, originalText } }),
    publish: (id, baseRev) => request<SeppiaWork>(sp(id, '/publish'), { method: 'POST', json: { baseRev } }),
    discard: (id, baseRev) => request<SeppiaWork>(sp(id, '/discard'), { method: 'POST', json: { baseRev } }),
    setStatus: (id, baseRev, status) => request<SeppiaWork>(sp(id, '/status'), { method: 'POST', json: { baseRev, status } }),
    async remove(id, baseRev) {
      await request(sp(id, '/status'), { method: 'POST', json: { baseRev, status: 'deleted' } });
    },
    rewrite: (id, text, retry) => request<RewriteReply>('/api/seppia/recipes/rewrite', { method: 'POST', json: { id, text, retry } }),
    ai: () => request<AiStatus>('/api/seppia/ai'),
  };

  const b: Backend = {
    kind: 'api',
    async configured() {
      return (await loadMe()).configured;
    },
    async getUser() {
      return (await loadMe()).user;
    },
    onAuthChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async signInWithGoogle(next) {
      // Navigazione vera: il server avvia il flusso con Google e, al ritorno, imposta il cookie di sessione.
      window.location.assign(`/api/auth/login?next=${encodeURIComponent(next)}`);
      await new Promise(() => undefined);
    },
    async signOut() {
      await request('/api/auth/logout', { method: 'POST' });
      me = null;
    },
    async signOutEverywhere() {
      await request('/api/auth/logout-all', { method: 'POST' });
      me = null;
    },
    async deleteAccount() {
      await request('/api/me', { method: 'DELETE' });
      me = null;
    },
    async claimInvite() {
      const cur = await loadMe();
      if (!cur.user || cur.role) return cur.role;
      const { role } = await request<{ role: Role | null }>('/api/me/claim-invite', { method: 'POST' });
      if (role) me = Promise.resolve({ ...cur, role });
      return role;
    },
    async myRole() {
      me = null;
      return (await loadMe()).role;
    },

    async isSeppia() {
      return (await loadMe()).seppia === true;
    },
    seppia,

    async profile() {
      return (await loadMe()).profile ?? null;
    },
    async updateProfile(patch) {
      const profile = await request<Profile>('/api/me/profile', { method: 'PATCH', json: patch });
      me = null;
      return profile;
    },
    exportMyData: () => request<Record<string, unknown>>('/api/me/export'),
    async getState(key) {
      const res = await request<{ value: unknown; updatedAt: string | null }>(`/api/me/state/${key}`);
      return res.updatedAt ? { value: res.value, updatedAt: res.updatedAt } : null;
    },
    async putState(key, value) {
      await request(`/api/me/state/${key}`, { method: 'PUT', json: { value } });
    },

    friends: () => request<FriendsOverview>('/api/friends'),
    async findPerson(username) {
      try {
        return await request<PersonCard>(`/api/people/${person(username)}`);
      } catch (e) {
        // «Non trovato» non è un errore da mostrare: è la risposta alla ricerca.
        if (e instanceof BackendError && e.detail.code === 'not_found') return null;
        throw e;
      }
    },
    async requestFriend(username) {
      return (await request<{ relation: Relation }>('/api/friends/requests', { method: 'POST', json: { username } })).relation;
    },
    async answerFriend(username, accept) {
      await request(`/api/friends/requests/${person(username)}`, { method: accept ? 'POST' : 'DELETE' });
    },
    async cancelFriendRequest(username) {
      await request(`/api/friends/requests/${person(username)}`, { method: 'DELETE' });
    },
    async removeFriend(username) {
      await request(`/api/friends/${person(username)}`, { method: 'DELETE' });
    },
    async blockPerson(username) {
      await request(`/api/blocks/${person(username)}`, { method: 'PUT' });
    },
    async unblockPerson(username) {
      await request(`/api/blocks/${person(username)}`, { method: 'DELETE' });
    },

    listNotifications: () => request<AppNotification[]>('/api/notifications'),
    async markNotificationsRead(ids) {
      await request('/api/notifications/read', { method: 'POST', json: ids ? { ids } : {} });
      me = null;
    },
    async unreadCount() {
      me = null;
      return (await loadMe()).unread ?? 0;
    },

    listRecipeRows,
    async upsertRecipe(row) {
      await request(`/api/catalog/recipes/${encodeURIComponent(row.id)}`, { method: 'PUT', json: { status: row.status, origin: row.origin, data: row.data ?? null } });
    },

    getSettings: () => request<Partial<Record<SettingKey, unknown>>>('/api/settings'),
    async setSetting(key, value) {
      await request(`/api/settings/${key}`, { method: 'PUT', json: { value } });
    },

    listCollections: () => request<Array<{ recipeId: string; kind: CollectionKind }>>('/api/collections'),
    async setCollection(recipeId, kind, on) {
      await request('/api/collections', { method: 'PUT', json: { recipeId, kind, on } });
    },

    listDiary: () => request<DiaryEntry[]>('/api/diary'),
    async nextDiaryNumber() {
      return (await request<{ number: number }>('/api/diary/next-number')).number;
    },
    saveDiaryEntry(e: DiaryEntryInput) {
      const { id, ...body } = e;
      return id ? request<DiaryEntry>(`/api/diary/${id}`, { method: 'PUT', json: body }) : request<DiaryEntry>('/api/diary', { method: 'POST', json: body });
    },
    async deleteDiaryEntry(id) {
      await request(`/api/diary/${id}`, { method: 'DELETE' });
    },
    async setRatings(entryId, ratings) {
      await request(`/api/diary/${entryId}/ratings`, { method: 'PUT', json: { ratings: ratings.map((r) => ({ participant: r.participant, score: r.score })) } });
    },
    setMemoryPeople: (entryId, usernames) => request<DiaryEntry>(`/api/diary/${entryId}/people`, { method: 'PUT', json: { usernames } }),
    listMemoryInvites: () => request<MemoryInvite[]>('/api/diary/invites'),
    async answerMemoryInvite(entryId, accept) {
      await request(`/api/diary/${entryId}/invite`, { method: accept ? 'POST' : 'DELETE' });
    },
    async leaveMemory(entryId) {
      await request(`/api/diary/${entryId}/people/me`, { method: 'DELETE' });
    },

    async uploadPhoto(entryId, file, meta, onProgress) {
      // L'identificativo nasce qui: se la rete cade a metà, riprovare lo stesso caricamento non crea doppioni.
      const photoId = crypto.randomUUID();
      const attempt = () =>
        new Promise<{ photo: DiaryPhoto; storage?: StorageInfo['level'] }>((resolve, reject) => {
          // XHR per avere l'avanzamento reale (fetch non lo espone).
          const xhr = new XMLHttpRequest();
          xhr.open('POST', `/api/diary/${entryId}/photos?id=${photoId}`);
          xhr.setRequestHeader('X-Pastata', '1');
          xhr.setRequestHeader('Content-Type', meta.ext === 'webp' ? 'image/webp' : 'image/jpeg');
          xhr.upload.onprogress = (ev) => ev.lengthComputable && onProgress?.(ev.loaded / ev.total);
          xhr.onload = () => {
            const body = parseJson<ApiError & { photo?: DiaryPhoto; storage?: StorageInfo['level'] }>(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300 && body?.photo) resolve({ photo: body.photo, storage: body.storage });
            else reject(toError(xhr.status, body));
          };
          xhr.onerror = () => reject(new BackendError('Connessione interrotta durante il caricamento.', 'unavailable'));
          xhr.ontimeout = xhr.onerror;
          xhr.timeout = 60_000;
          xhr.send(file);
        });
      let last: unknown;
      for (let i = 0; i < 3; i++) {
        try {
          const res = await attempt();
          if (res.storage && res.storage !== 'ok') lastStorageLevel = res.storage;
          return res.photo;
        } catch (e) {
          last = e;
          // Si riprova solo quando ha senso: rete caduta o server momentaneamente non disponibile.
          if (!(e instanceof BackendError) || e.code !== 'unavailable') throw e;
          await new Promise((r) => setTimeout(r, 800 * (i + 1)));
        }
      }
      throw last;
    },
    async deletePhoto(photo) {
      await request(`/api/photos/${photo.id}`, { method: 'DELETE' });
    },
    async photoUrl(path) {
      return `/api/photos/${encodeURIComponent(path)}`;
    },
    async storage() {
      const s = await request<StorageInfo>('/api/storage');
      lastStorageLevel = s.level;
      return s;
    },
    storageLevelHint: () => lastStorageLevel,
    async cleanupStorage() {
      return (await request<{ removed: number; stale: number; storage: StorageInfo }>('/api/admin/storage/cleanup', { method: 'POST' })).storage;
    },

    listMembers: () => request<Member[]>('/api/members'),
    async setMemberRole(userId, role) {
      await request(`/api/members/${userId}`, { method: 'PATCH', json: { role } });
    },
    async removeMember(userId) {
      await request(`/api/members/${userId}`, { method: 'DELETE' });
    },
    listInvites: () => request<Invite[]>('/api/invites'),
    async createInvite(email, role) {
      await request('/api/invites', { method: 'PUT', json: { email: email.trim().toLowerCase(), role } });
    },
    async deleteInvite(email) {
      await request(`/api/invites/${encodeURIComponent(email)}`, { method: 'DELETE' });
    },

    listProposals: () => request<Proposal[]>('/api/proposals'),
    async submitProposal(p) {
      await request('/api/proposals', { method: 'POST', json: p });
    },
    async reviewProposal(id, status, ownerNote) {
      await request(`/api/proposals/${id}`, { method: 'PATCH', json: { status, ownerNote } });
    },
    async deleteProposal(id) {
      await request(`/api/proposals/${id}`, { method: 'DELETE' });
    },
    listCatalogDecisions: () => request<CatalogDecision[]>('/api/catalog/decisions'),
    async decideCandidate(candidateId, hash, decision, note) {
      await request('/api/catalog/decisions', { method: 'PUT', json: { candidateId, hash, decision, note } });
    },

    gift: {
      status: () => request<GiftStatus>('/api/gift/status'),
      async redeem(code) {
        const res = await request<{ ok: boolean; already: boolean }>('/api/gift/redeem', { method: 'POST', json: { code } });
        me = null;
        return res;
      },
      adminState: () => request<GiftAdminState>('/api/admin/gift'),
      create: (expiresInDays) => request<{ code: string; expiresAt: string | null }>('/api/admin/gift', { method: 'POST', json: { expiresInDays } }),
      async revoke() {
        await request('/api/admin/gift', { method: 'DELETE' });
      },
    },
  };
  let lastStorageLevel: StorageInfo['level'] = 'ok';
  return b;
}
