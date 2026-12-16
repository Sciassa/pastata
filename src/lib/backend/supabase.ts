import type { SupabaseClient, User } from '@supabase/supabase-js';
import { env } from '../env';
import type { RecipeRow } from '@/domain/reconcile';
import {
  BackendError,
  type Backend,
  type CollectionKind,
  type DiaryEntry,
  type DiaryEntryInput,
  type DiaryPhoto,
  type Role,
  type SessionUser,
  type SettingKey,
} from './types';

const BUCKET = 'diary-photos';

let clientPromise: Promise<SupabaseClient> | null = null;
/** supabase-js viene caricato solo quando serve (chunk separato): il catalogo non lo richiede. */
export function getClient(): Promise<SupabaseClient> {
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(env.supabaseUrl, env.supabaseKey, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    }),
  );
  return clientPromise;
}

function toUser(u: User | null | undefined): SessionUser | null {
  if (!u) return null;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  return {
    id: u.id,
    email: u.email ?? '',
    name: (meta.full_name as string) || (meta.name as string) || undefined,
    avatarUrl: (meta.avatar_url as string) || undefined,
  };
}

function fail(error: { message?: string; code?: string; status?: number } | null, fallback = 'Operazione non riuscita'): never {
  const msg = error?.message ?? fallback;
  if (error?.code === '42501' || /row-level security|permission denied|forbidden/i.test(msg)) {
    throw new BackendError('Non hai i permessi per questa operazione.', 'forbidden');
  }
  if (/fetch|network|Failed to fetch|NetworkError|timeout/i.test(msg) || error?.status === 0 || (error?.status ?? 0) >= 500) {
    throw new BackendError('Il server non risponde. Riprova tra poco.', 'unavailable');
  }
  if (error?.code === 'P0001' && /last_owner/.test(msg)) {
    throw new BackendError("Serve almeno un owner: nomina prima un altro owner.", 'invalid');
  }
  if (/quota|exceeded|too large|Payload too large/i.test(msg)) {
    throw new BackendError('Spazio o dimensione oltre i limiti del piano gratuito.', 'quota');
  }
  throw new BackendError(msg, 'unknown');
}

interface EntryRow {
  id: string;
  number: number;
  recipe_id: string | null;
  custom_title: string | null;
  cooked_on: string | null;
  date_precision: DiaryEntry['datePrecision'];
  participants: string[];
  notes: string | null;
  changes: string | null;
  would_redo: DiaryEntry['wouldRedo'];
  created_by: string | null;
  created_at: string;
  updated_at: string;
  diary_ratings?: Array<{ participant: string; score: number }>;
  diary_photos?: Array<{ id: string; entry_id: string; storage_path: string; width: number | null; height: number | null; bytes: number | null; caption: string | null; created_by: string | null; created_at: string }>;
}

function mapEntry(r: EntryRow): DiaryEntry {
  return {
    id: r.id,
    number: r.number,
    recipeId: r.recipe_id,
    customTitle: r.custom_title,
    cookedOn: r.cooked_on,
    datePrecision: r.date_precision,
    participants: r.participants ?? [],
    notes: r.notes,
    changes: r.changes,
    wouldRedo: r.would_redo,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    ratings: (r.diary_ratings ?? []).map((x) => ({ participant: x.participant, score: x.score })),
    photos: (r.diary_photos ?? [])
      .map((p) => ({
        id: p.id,
        entryId: p.entry_id,
        path: p.storage_path,
        width: p.width,
        height: p.height,
        bytes: p.bytes,
        caption: p.caption,
        createdBy: p.created_by,
        createdAt: p.created_at,
      }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}

export function createSupabaseBackend(): Backend {
  return {
    kind: 'supabase',
    async getUser() {
      const sb = await getClient();
      const { data } = await sb.auth.getSession();
      return toUser(data.session?.user);
    },
    onAuthChange(cb) {
      let unsub = () => {};
      let cancelled = false;
      void getClient().then((sb) => {
        if (cancelled) return;
        const { data } = sb.auth.onAuthStateChange((_e, session) => cb(toUser(session?.user)));
        unsub = () => data.subscription.unsubscribe();
      });
      return () => {
        cancelled = true;
        unsub();
      };
    },
    async signInWithGoogle(next) {
      const sb = await getClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
      const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
      if (error) fail(error, 'Accesso non riuscito');
    },
    async signOut() {
      const sb = await getClient();
      await sb.auth.signOut();
    },
    async claimInvite() {
      const sb = await getClient();
      const { data, error } = await sb.rpc('claim_invite');
      if (error) fail(error);
      return (data as Role | null) ?? null;
    },
    async myRole() {
      const sb = await getClient();
      const { data, error } = await sb.rpc('my_role');
      if (error) fail(error);
      return (data as Role | null) ?? null;
    },

    async listRecipeRows() {
      const sb = await getClient();
      const { data, error } = await sb.from('recipes').select('id,status,origin,data,updated_at');
      if (error) fail(error);
      return (data ?? []) as RecipeRow[];
    },
    async upsertRecipe(row) {
      const sb = await getClient();
      const { data: u } = await sb.auth.getUser();
      const { error } = await sb.from('recipes').upsert({ ...row, updated_by: u.user?.id, updated_at: new Date().toISOString() });
      if (error) fail(error);
    },

    async getSettings() {
      const sb = await getClient();
      const { data, error } = await sb.from('site_settings').select('key,value');
      if (error) fail(error);
      return Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
    },
    async setSetting(key: SettingKey, value) {
      const sb = await getClient();
      const { data: u } = await sb.auth.getUser();
      const { error } = await sb.from('site_settings').upsert({ key, value, updated_by: u.user?.id, updated_at: new Date().toISOString() });
      if (error) fail(error);
    },

    async listCollections() {
      const sb = await getClient();
      const { data, error } = await sb.from('collections').select('recipe_id,kind');
      if (error) fail(error);
      return (data ?? []).map((r) => ({ recipeId: r.recipe_id as string, kind: r.kind as CollectionKind }));
    },
    async setCollection(recipeId, kind, on) {
      const sb = await getClient();
      if (on) {
        const { error } = await sb.from('collections').upsert({ recipe_id: recipeId, kind }, { onConflict: 'user_id,recipe_id,kind', ignoreDuplicates: true });
        if (error) fail(error);
      } else {
        const { error } = await sb.from('collections').delete().match({ recipe_id: recipeId, kind });
        if (error) fail(error);
      }
    },

    async listDiary() {
      const sb = await getClient();
      const { data, error } = await sb
        .from('diary_entries')
        .select('*, diary_ratings(participant,score), diary_photos(*)')
        .order('number', { ascending: false });
      if (error) fail(error);
      return (data as EntryRow[]).map(mapEntry);
    },
    async nextDiaryNumber() {
      const sb = await getClient();
      const { data, error } = await sb.rpc('next_diary_number');
      if (error) fail(error);
      return (data as number) ?? 1;
    },
    async saveDiaryEntry(e: DiaryEntryInput) {
      const sb = await getClient();
      const row = {
        number: e.number,
        recipe_id: e.recipeId,
        custom_title: e.customTitle,
        cooked_on: e.cookedOn,
        date_precision: e.datePrecision,
        participants: e.participants,
        notes: e.notes,
        changes: e.changes,
        would_redo: e.wouldRedo,
      };
      const q = e.id
        ? sb.from('diary_entries').update(row).eq('id', e.id)
        : sb.from('diary_entries').insert(row);
      const { data, error } = await q.select('*, diary_ratings(participant,score), diary_photos(*)').single();
      if (error) fail(error);
      return mapEntry(data as EntryRow);
    },
    async deleteDiaryEntry(id) {
      const sb = await getClient();
      const { data: photos } = await sb.from('diary_photos').select('storage_path').eq('entry_id', id);
      if (photos?.length) await sb.storage.from(BUCKET).remove(photos.map((p) => p.storage_path as string));
      const { error } = await sb.from('diary_entries').delete().eq('id', id);
      if (error) fail(error);
    },
    async setRatings(entryId, ratings) {
      const sb = await getClient();
      const keep = ratings.map((r) => r.participant);
      const { data: existing, error: e1 } = await sb.from('diary_ratings').select('participant').eq('entry_id', entryId);
      if (e1) fail(e1);
      const toDelete = (existing ?? []).map((r) => r.participant as string).filter((p) => !keep.includes(p));
      if (toDelete.length) {
        const { error } = await sb.from('diary_ratings').delete().eq('entry_id', entryId).in('participant', toDelete);
        if (error) fail(error);
      }
      if (ratings.length) {
        const { error } = await sb
          .from('diary_ratings')
          .upsert(ratings.map((r) => ({ entry_id: entryId, participant: r.participant, score: r.score, updated_at: new Date().toISOString() })));
        if (error) fail(error);
      }
    },
    async uploadPhoto(entryId, file, meta, onProgress) {
      const sb = await getClient();
      const { data: s } = await sb.auth.getSession();
      const token = s.session?.access_token;
      if (!token) throw new BackendError('Sessione scaduta: accedi di nuovo.', 'auth');
      const photoId = crypto.randomUUID();
      const path = `entries/${entryId}/${photoId}.${meta.ext}`;
      // XHR per avere l'avanzamento reale dell'upload (fetch non lo espone).
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${env.supabaseUrl}/storage/v1/object/${BUCKET}/${path}`);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('apikey', env.supabaseKey);
        xhr.setRequestHeader('Content-Type', meta.ext === 'webp' ? 'image/webp' : 'image/jpeg');
        xhr.setRequestHeader('x-upsert', 'false');
        xhr.upload.onprogress = (ev) => ev.lengthComputable && onProgress?.(ev.loaded / ev.total);
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else if (xhr.status === 413) reject(new BackendError('Foto troppo grande per lo spazio disponibile.', 'quota'));
          else if (xhr.status === 401 || xhr.status === 403) reject(new BackendError('Non hai i permessi per caricare foto.', 'forbidden'));
          else reject(new BackendError(`Caricamento non riuscito (${xhr.status}).`, 'unknown'));
        };
        xhr.onerror = () => reject(new BackendError('Connessione interrotta durante il caricamento.', 'unavailable'));
        xhr.send(file);
      });
      const { data, error } = await sb
        .from('diary_photos')
        .insert({ id: photoId, entry_id: entryId, storage_path: path, width: meta.width, height: meta.height, bytes: file.size })
        .select('*')
        .single();
      if (error) {
        await sb.storage.from(BUCKET).remove([path]);
        fail(error);
      }
      const p = data as { id: string; entry_id: string; storage_path: string; width: number; height: number; bytes: number; caption: string | null; created_by: string; created_at: string };
      return { id: p.id, entryId: p.entry_id, path: p.storage_path, width: p.width, height: p.height, bytes: p.bytes, caption: p.caption, createdBy: p.created_by, createdAt: p.created_at } satisfies DiaryPhoto;
    },
    async deletePhoto(photo) {
      const sb = await getClient();
      const { error } = await sb.from('diary_photos').delete().eq('id', photo.id);
      if (error) fail(error);
      await sb.storage.from(BUCKET).remove([photo.path]);
    },
    async photoUrl(path, expiresSec = 600) {
      const sb = await getClient();
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, expiresSec);
      if (error || !data) fail(error ?? null, 'Foto non disponibile');
      return data.signedUrl;
    },

    async listMembers() {
      const sb = await getClient();
      const { data, error } = await sb.from('members').select('user_id,email,display_name,role,created_at').order('created_at');
      if (error) fail(error);
      return (data ?? []).map((m) => ({ userId: m.user_id, email: m.email, displayName: m.display_name, role: m.role as Role, createdAt: m.created_at }));
    },
    async setMemberRole(userId, role) {
      const sb = await getClient();
      const { error } = await sb.from('members').update({ role }).eq('user_id', userId);
      if (error) fail(error);
    },
    async removeMember(userId) {
      const sb = await getClient();
      const { error } = await sb.from('members').delete().eq('user_id', userId);
      if (error) fail(error);
    },
    async updateMyName(name) {
      const sb = await getClient();
      const { data: u } = await sb.auth.getUser();
      const { error } = await sb.from('members').update({ display_name: name.slice(0, 60) }).eq('user_id', u.user?.id ?? '');
      if (error) fail(error);
    },
    async listInvites() {
      const sb = await getClient();
      const { data, error } = await sb.from('invites').select('email,role,created_at,accepted_at').order('created_at');
      if (error) fail(error);
      return (data ?? []).map((i) => ({ email: i.email, role: i.role as Role, createdAt: i.created_at, acceptedAt: i.accepted_at }));
    },
    async createInvite(email, role) {
      const sb = await getClient();
      const { data: u } = await sb.auth.getUser();
      const { error } = await sb.from('invites').upsert({ email: email.trim().toLowerCase(), role, invited_by: u.user?.id });
      if (error) fail(error);
    },
    async deleteInvite(email) {
      const sb = await getClient();
      const { error } = await sb.from('invites').delete().eq('email', email);
      if (error) fail(error);
    },

    async listProposals() {
      const sb = await getClient();
      const { data, error } = await sb
        .from('recipe_proposals')
        .select('id,created_at,created_by,title,source_url,note,status,owner_note')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) fail(error);
      return (data ?? []).map((p) => ({
        id: p.id,
        createdAt: p.created_at,
        createdBy: p.created_by,
        title: p.title,
        sourceUrl: p.source_url,
        note: p.note,
        status: p.status,
        ownerNote: p.owner_note,
      }));
    },
    async submitProposal(p) {
      const sb = await getClient();
      const { data: u } = await sb.auth.getUser();
      const { error } = await sb.from('recipe_proposals').insert({ title: p.title, source_url: p.sourceUrl, note: p.note, created_by: u.user?.id });
      if (error) fail(error);
    },
    async reviewProposal(id, status, ownerNote) {
      const sb = await getClient();
      const { data: u } = await sb.auth.getUser();
      const { error } = await sb
        .from('recipe_proposals')
        .update({ status, owner_note: ownerNote, reviewed_by: u.user?.id, reviewed_at: new Date().toISOString() })
        .eq('id', id);
      if (error) fail(error);
    },
    async deleteProposal(id) {
      const sb = await getClient();
      const { error } = await sb.from('recipe_proposals').delete().eq('id', id);
      if (error) fail(error);
    },
    async listCatalogDecisions() {
      const sb = await getClient();
      const { data, error } = await sb.from('catalog_decisions').select('candidate_id,hash,decision,decided_at,note').order('decided_at');
      if (error) fail(error);
      return (data ?? []).map((d) => ({ candidateId: d.candidate_id, hash: d.hash, decision: d.decision, decidedAt: d.decided_at, note: d.note }));
    },
    async decideCandidate(candidateId, hash, decision, note) {
      const sb = await getClient();
      const { data: u } = await sb.auth.getUser();
      const { error } = await sb
        .from('catalog_decisions')
        .upsert({ candidate_id: candidateId, hash, decision, note, decided_by: u.user?.id, decided_at: new Date().toISOString() });
      if (error) fail(error);
    },
  };
}
