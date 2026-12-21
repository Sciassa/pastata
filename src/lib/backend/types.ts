import type { PersonalDraft } from '@/domain/personal';
import type { RecipeRow } from '@/domain/reconcile';
import type { RewriteResult } from '@/domain/rewrite/types';
import type { Recipe } from '@/domain/schema';
import type { Avatar, StateKey } from '@/domain/social';

export type Role = 'member' | 'collaborator' | 'owner';
export type CollectionKind = 'favorite' | 'to_try' | 'cooked';

export interface SessionUser {
  id: string;
  email: string;
  name?: string;
  avatarUrl?: string;
}

export interface DiaryRating {
  participant: string;
  score: number;
  /** Il voto l'ho messo io (in un ricordo condiviso ognuno cambia solo i propri). */
  mine?: boolean;
}

/* ---------- Account personale, amici, ricordi condivisi ---------- */

/** Il mio profilo. `username` è null finché non si risponde a «Come ti chiamiamo in cucina?». */
export interface Profile {
  username: string | null;
  displayName: string;
  avatar: Avatar;
  joinedAt: string;
}

/** Ciò che gli altri vedono di una persona: mai l'email, mai identificativi tecnici. */
export interface Person {
  username: string;
  displayName: string;
  avatar: Avatar;
}

/** Il mio rapporto con una persona. `sent`: le ho chiesto l'amicizia. `received`: me l'ha chiesta lei. `blocked`: l'ho bloccata io. */
export type Relation = 'self' | 'none' | 'friends' | 'sent' | 'received' | 'blocked';
export interface PersonCard extends Person {
  relation: Relation;
}
export interface FriendsOverview {
  friends: Person[];
  received: Person[];
  sent: Person[];
  blocked: Person[];
}

/** Un amico collegato a un ricordo. Chi ha scritto il ricordo vede tutti gli stati; gli altri solo chi ha accettato. */
export interface MemoryPerson extends Person {
  status: 'invited' | 'accepted' | 'declined';
}

/** Invito a un ricordo, prima di accettarlo: solo il minimo per capire di che cosa si tratta. Niente note, niente foto. */
export interface MemoryInvite {
  entryId: string;
  from: Person;
  number: number;
  recipeId: string | null;
  customTitle: string | null;
  cookedOn: string | null;
  datePrecision: 'day' | 'month' | 'year' | 'unknown';
  invitedAt: string;
}

export type NotificationKind = 'friend_request' | 'friend_accepted' | 'memory_invite' | 'memory_accepted' | 'memory_photo';
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  at: string;
  read: boolean;
  from: Person | null;
  /** Il ricordo a cui si riferisce, se c'è (e se è ancora accessibile). */
  entryId: string | null;
}

export interface DiaryPhoto {
  id: string;
  entryId: string;
  path: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
  caption: string | null;
  /** L'ho caricata io. La elimina chi l'ha caricata o chi ha scritto il ricordo. */
  mine: boolean;
  /** Username di chi l'ha caricata (null se quell'account non c'è più). */
  by: string | null;
  createdAt: string;
}

/**
 * Un ricordo del diario. Ogni ricordo ha un solo proprietario (`owner`), nasce privato e lo vede solo lui.
 * Gli amici invitati che accettano lo vedono nel proprio diario; nessun altro, nemmeno chi gestisce il ricettario.
 */
export interface DiaryEntry {
  id: string;
  /** Numero della pastata nel diario di chi l'ha scritta (ognuno ha la sua numerazione). */
  number: number;
  recipeId: string | null;
  customTitle: string | null;
  cookedOn: string | null;
  datePrecision: 'day' | 'month' | 'year' | 'unknown';
  /** Nomi scritti a mano di chi c'era (anche persone senza account). Gli amici collegati sono in `people`. */
  participants: string[];
  /** In quanti eravamo a tavola. */
  servings: number | null;
  notes: string | null;
  changes: string | null;
  wouldRedo: 'si' | 'no' | 'forse' | null;
  createdAt: string;
  updatedAt: string;
  ratings: DiaryRating[];
  photos: DiaryPhoto[];
  /** Chi ha scritto il ricordo. */
  owner: Person | null;
  /** L'ho scritto io: posso modificarlo, eliminarlo, invitare e togliere persone. */
  mine: boolean;
  people: MemoryPerson[];
  /** Solo per chi l'ha scritto: questo ricordo fa parte del regalo e chi lo riscatta lo riceve condiviso. */
  gift?: boolean;
}

export type DiaryEntryInput = Pick<DiaryEntry, 'number' | 'recipeId' | 'customTitle' | 'cookedOn' | 'datePrecision' | 'participants' | 'servings' | 'notes' | 'changes' | 'wouldRedo'> & {
  id?: string;
};

export interface Member {
  userId: string;
  email: string;
  displayName: string | null;
  role: Role;
  createdAt: string;
}

export interface Invite {
  email: string;
  role: Role;
  createdAt: string;
  acceptedAt: string | null;
}

/** Proposta di ricetta: chiunque abbia un account propone, decide solo chi gestisce il ricettario. */
export interface Proposal {
  id: string;
  createdAt: string;
  createdBy: string | null;
  title: string;
  sourceUrl: string | null;
  note: string | null;
  status: 'pending' | 'reviewing' | 'accepted' | 'rejected';
  ownerNote: string | null;
}
export type ProposalInput = Pick<Proposal, 'title' | 'sourceUrl' | 'note'>;

/** Decisione dell'owner su una candidata della coda, legata all'impronta esatta dei suoi dati. */
export interface CatalogDecision {
  candidateId: string;
  hash: string;
  decision: 'approve' | 'reject';
  decidedAt: string;
  note: string | null;
}

export type SettingKey = 'dedication' | 'categories' | 'featured' | 'profile' | 'story';
/** Impostazioni leggibili solo da chi ha un ruolo nel ricettario (dedica e storia sono del regalo): lo decide il server. */
export const PRIVATE_SETTINGS: readonly SettingKey[] = ['dedication', 'story'];

export class BackendError extends Error {
  constructor(
    message: string,
    readonly code: 'unavailable' | 'forbidden' | 'not_configured' | 'invalid' | 'quota' | 'auth' | 'conflict' | 'rate_limited' | 'unknown',
    /** Dettagli strutturati dal server (es. motivo e tentativi rimasti nel riscatto del regalo). */
    readonly detail: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/**
 * Spazio delle foto private. Ognuno riceve il livello generale e i propri numeri (`mine`);
 * chi gestisce il ricettario riceve anche i totali (solo numeri: mai le foto o i ricordi degli altri).
 */
export interface StorageInfo {
  level: 'ok' | 'notice' | 'warning' | 'blocked';
  /** Lo spazio di questo account: quanto usa e quanto può usare. */
  mine?: { usedBytes: number; limitBytes: number; count: number };
  usedBytes?: number;
  limitBytes?: number;
  quotaBytes?: number;
  freeBytes?: number;
  /** Foto attive, e quanto pesano. */
  count?: number;
  activeBytes?: number;
  averageBytes?: number;
  /** Caricamenti in corso. */
  pending?: number;
  pendingBytes?: number;
  /** Foto eliminate i cui byte non sono ancora stati tolti dall'archivio. */
  toDelete?: number;
  toDeleteBytes?: number;
}

export interface GiftStatus {
  configured: boolean;
  /** C'è un codice valido non ancora usato. */
  available: boolean;
  redeemed: boolean;
  /** Il regalo è stato scartato da questo account. */
  mine: boolean;
  /** Con il regalo arriva anche un ricordo condiviso (la Pastata #001). */
  memory?: boolean;
}
export interface GiftAdminState {
  configured: boolean;
  state: 'none' | 'active' | 'expired' | 'revoked' | 'redeemed';
  createdAt: string | null;
  expiresAt: string | null;
  redeemedAt: string | null;
  redeemedBy: string | null;
}

/* ---------- Le ricette di Seppia (M10) ---------- */

export type SeppiaState = 'draft' | 'published' | 'archived';

/** Una riga dell'elenco privato di Seppia. */
export interface SeppiaListItem {
  id: string;
  number: number;
  example: boolean;
  state: SeppiaState;
  /** C'è una modifica non ancora pubblicata. */
  pending: boolean;
  rev: number;
  title: string;
  updatedAt: string;
}

/** Ultima riscrittura proposta, conservata accanto alla bozza finché Seppia non decide. */
export interface StoredRewrite {
  inputHash: string;
  at: string;
  model: string | null;
  styleVersion: string;
  result: RewriteResult;
}

/** Ciò che l'editor riceve: la bozza in corso oppure, se non c'è, la versione pubblicata pronta da modificare. */
export interface SeppiaWork {
  id: string;
  number: number;
  example: boolean;
  state: SeppiaState;
  /** Revisione: ogni scrittura dichiara quella da cui parte, così due dispositivi non si sovrascrivono. */
  rev: number;
  pending: boolean;
  draft: PersonalDraft;
  /** Il racconto libero, com'è stato scritto: privato, mai cancellato da una riscrittura. */
  originalText: string;
  rewrite: StoredRewrite | null;
  published: Recipe | null;
  createdAt: string;
  updatedAt: string;
  /** Solo dopo una pubblicazione: avvisi non bloccanti. */
  warnings?: string[];
}

/**
 * Perché la riscrittura è arrivata dal ripiego e non dall'AI. `demo`: versione di prova, dove l'AI non c'è.
 * Gli altri valori li decide il server (spento, limite del giorno, quota esaurita, modello non disponibile, …).
 */
export type RewritePaused = 'off' | 'limit' | 'quota' | 'busy' | 'model' | 'timeout' | 'unreadable' | 'error' | 'demo';

export interface RewriteReply {
  result: RewriteResult;
  inputHash: string;
  /** Il modello che ha risposto; null se è il ripiego. */
  model: string | null;
  styleVersion: string;
  cached: boolean;
  paused: RewritePaused | null;
  today: { requests: number; limit: number };
}

export interface AiStatus {
  enabled: boolean;
  reason: 'off' | 'missing' | 'demo' | null;
  model: string | null;
  styleVersion: string;
  limits: { dailyRequests: number; dailyNeurons: number; maxInputChars: number; minInputChars: number };
  today: { requests: number; neurons: number };
  days: Array<{ day: string; requests: number; succeeded: number; failed: number; prompt_tokens: number; completion_tokens: number; neurons: number }>;
}

/** Il quaderno di Seppia. Ogni chiamata vale solo per chi ha riscattato il regalo: lo decide il server. */
export interface SeppiaApi {
  list(): Promise<SeppiaListItem[]>;
  get(id: string): Promise<SeppiaWork>;
  create(draft: PersonalDraft, originalText: string): Promise<SeppiaWork>;
  save(id: string, baseRev: number, draft: PersonalDraft, originalText: string): Promise<SeppiaWork>;
  publish(id: string, baseRev: number): Promise<SeppiaWork>;
  /** Butta via le modifiche non pubblicate di una ricetta già pubblicata. */
  discard(id: string, baseRev: number): Promise<SeppiaWork>;
  setStatus(id: string, baseRev: number, status: 'active' | 'archived'): Promise<SeppiaWork>;
  remove(id: string, baseRev: number): Promise<void>;
  rewrite(id: string, text: string, retry: boolean): Promise<RewriteReply>;
  ai(): Promise<AiStatus>;
}

export interface Backend {
  readonly kind: 'api' | 'memory' | 'none' | 'demo';
  /** Solo versione vera: false se l'accesso non è ancora configurato sul server. */
  configured?(): Promise<boolean>;
  signOutEverywhere?(): Promise<void>;
  /** Cancella il proprio account e tutto ciò che è suo: profilo, diario, foto, raccolte, amicizie, sessioni. */
  deleteAccount?(): Promise<void>;
  /** Tutti i miei dati in un solo oggetto (le foto sono elencate: si scaricano una a una con `photoUrl`). */
  exportMyData(): Promise<Record<string, unknown>>;
  storage?(): Promise<StorageInfo>;
  /** Ultimo livello di spazio noto (dopo un caricamento), senza chiamate. */
  storageLevelHint?(): StorageInfo['level'];
  cleanupStorage?(): Promise<StorageInfo>;
  /** Solo versione vera: regalo con codice monouso. */
  readonly gift?: {
    status(): Promise<GiftStatus>;
    redeem(code: string): Promise<{ ok: boolean; already: boolean }>;
    adminState(): Promise<GiftAdminState>;
    create(expiresInDays: number | null): Promise<{ code: string; expiresAt: string | null }>;
    revoke(): Promise<void>;
  };
  /** Solo nel build demo: persone di prova, esportazione, importazione, azzeramento. */
  readonly demo?: import('./demo').DemoControls;
  getUser(): Promise<SessionUser | null>;
  onAuthChange(cb: (user: SessionUser | null) => void): () => void;
  signInWithGoogle(next: string): Promise<void>;
  signOut(): Promise<void>;
  claimInvite(): Promise<Role | null>;
  myRole(): Promise<Role | null>;
  /** È la persona che ha ricevuto il regalo? Non dipende dal ruolo. */
  isSeppia(): Promise<boolean>;
  readonly seppia: SeppiaApi;

  /** Il mio profilo (null se non ho fatto l'accesso). */
  profile(): Promise<Profile | null>;
  /** Cambia nome, username o avatar. Username occupato → BackendError 'conflict'; non valido → 'invalid'. */
  updateProfile(patch: Partial<Pick<Profile, 'username' | 'displayName' | 'avatar'>>): Promise<Profile>;
  /** Stato personale sincronizzato con l'account (lista della spesa, «in casa»). null: mai salvato. */
  getState(key: StateKey): Promise<{ value: unknown; updatedAt: string } | null>;
  putState(key: StateKey, value: unknown): Promise<void>;

  /** Amici. Ogni persona si indica con lo username: gli identificativi interni non escono mai dal server. */
  friends(): Promise<FriendsOverview>;
  /** Cerca una persona con lo username esatto. null: non esiste (o non vuole farsi trovare da me). */
  findPerson(username: string): Promise<PersonCard | null>;
  /** Chiede l'amicizia. Se l'altra persona l'aveva già chiesta a me, diventiamo amici subito. */
  requestFriend(username: string): Promise<Relation>;
  answerFriend(username: string, accept: boolean): Promise<void>;
  cancelFriendRequest(username: string): Promise<void>;
  removeFriend(username: string): Promise<void>;
  /** Bloccare toglie amicizia, richieste e ricordi condivisi tra noi due, e impedisce di ricrearli. */
  blockPerson(username: string): Promise<void>;
  unblockPerson(username: string): Promise<void>;

  /** Notifiche interne (nessun servizio esterno, nessuna push). */
  listNotifications(): Promise<AppNotification[]>;
  /** Senza elenco: tutte. */
  markNotificationsRead(ids?: string[]): Promise<void>;
  unreadCount(): Promise<number>;

  listRecipeRows(): Promise<RecipeRow[]>;
  upsertRecipe(row: Pick<RecipeRow, 'id' | 'status' | 'origin' | 'data'>): Promise<void>;

  getSettings(): Promise<Partial<Record<SettingKey, unknown>>>;
  setSetting(key: SettingKey, value: unknown): Promise<void>;

  listCollections(): Promise<Array<{ recipeId: string; kind: CollectionKind }>>;
  setCollection(recipeId: string, kind: CollectionKind, on: boolean): Promise<void>;

  /** I miei ricordi e quelli condivisi con me che ho accettato. Mai quelli di altri. */
  listDiary(): Promise<DiaryEntry[]>;
  nextDiaryNumber(): Promise<number>;
  /** Solo chi ha scritto il ricordo: l'elenco completo degli amici collegati (invita i nuovi, toglie chi manca). */
  setMemoryPeople(entryId: string, usernames: string[]): Promise<DiaryEntry>;
  listMemoryInvites(): Promise<MemoryInvite[]>;
  answerMemoryInvite(entryId: string, accept: boolean): Promise<void>;
  /** Esco da un ricordo condiviso con me: sparisce dal mio diario insieme alle foto e ai voti che ci avevo messo io. */
  leaveMemory(entryId: string): Promise<void>;
  saveDiaryEntry(e: DiaryEntryInput): Promise<DiaryEntry>;
  deleteDiaryEntry(id: string): Promise<void>;
  setRatings(entryId: string, ratings: DiaryRating[]): Promise<void>;
  uploadPhoto(entryId: string, file: Blob, meta: { width: number; height: number; ext: 'webp' | 'jpg' }, onProgress?: (p: number) => void): Promise<DiaryPhoto>;
  deletePhoto(photo: DiaryPhoto): Promise<void>;
  photoUrl(path: string, expiresSec?: number): Promise<string>;

  /** Chi ha un ruolo nel ricettario (solo per chi lo gestisce). Non è l'elenco degli account. */
  listMembers(): Promise<Member[]>;
  setMemberRole(userId: string, role: Role): Promise<void>;
  removeMember(userId: string): Promise<void>;
  listInvites(): Promise<Invite[]>;
  createInvite(email: string, role: Role): Promise<void>;
  deleteInvite(email: string): Promise<void>;

  /** Proposte (chi ha un account propone, chi gestisce il ricettario decide) e decisioni sulle candidate del catalogo. */
  listProposals(): Promise<Proposal[]>;
  submitProposal(p: ProposalInput): Promise<void>;
  reviewProposal(id: string, status: Proposal['status'], ownerNote: string | null): Promise<void>;
  deleteProposal(id: string): Promise<void>;
  listCatalogDecisions(): Promise<CatalogDecision[]>;
  decideCandidate(candidateId: string, hash: string, decision: CatalogDecision['decision'], note: string | null): Promise<void>;
}
