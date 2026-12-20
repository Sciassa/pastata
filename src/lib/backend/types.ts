import type { PersonalDraft } from '@/domain/personal';
import type { RecipeRow } from '@/domain/reconcile';
import type { RewriteResult } from '@/domain/rewrite/types';
import type { Recipe } from '@/domain/schema';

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
}

export interface DiaryPhoto {
  id: string;
  entryId: string;
  path: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
  caption: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface DiaryEntry {
  id: string;
  number: number;
  recipeId: string | null;
  customTitle: string | null;
  cookedOn: string | null;
  datePrecision: 'day' | 'month' | 'year' | 'unknown';
  participants: string[];
  notes: string | null;
  changes: string | null;
  wouldRedo: 'si' | 'no' | 'forse' | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  ratings: DiaryRating[];
  photos: DiaryPhoto[];
}

export type DiaryEntryInput = Omit<DiaryEntry, 'id' | 'createdBy' | 'createdAt' | 'updatedAt' | 'ratings' | 'photos'> & {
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

/** Proposta di ricetta di un membro (M07): staging, decide solo l'owner. */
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
/** Impostazioni leggibili solo dai membri (lo decide il server). */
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

/** Spazio delle foto private. Il proprietario riceve i numeri, gli altri membri solo il livello. */
export interface StorageInfo {
  level: 'ok' | 'notice' | 'warning' | 'blocked';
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
  /** Cancella il proprio account (profilo, ruolo, sessioni, raccolte). */
  deleteAccount?(): Promise<void>;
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

  listRecipeRows(): Promise<RecipeRow[]>;
  upsertRecipe(row: Pick<RecipeRow, 'id' | 'status' | 'origin' | 'data'>): Promise<void>;

  getSettings(): Promise<Partial<Record<SettingKey, unknown>>>;
  setSetting(key: SettingKey, value: unknown): Promise<void>;

  listCollections(): Promise<Array<{ recipeId: string; kind: CollectionKind }>>;
  setCollection(recipeId: string, kind: CollectionKind, on: boolean): Promise<void>;

  listDiary(): Promise<DiaryEntry[]>;
  nextDiaryNumber(): Promise<number>;
  saveDiaryEntry(e: DiaryEntryInput): Promise<DiaryEntry>;
  deleteDiaryEntry(id: string): Promise<void>;
  setRatings(entryId: string, ratings: DiaryRating[]): Promise<void>;
  uploadPhoto(entryId: string, file: Blob, meta: { width: number; height: number; ext: 'webp' | 'jpg' }, onProgress?: (p: number) => void): Promise<DiaryPhoto>;
  deletePhoto(photo: DiaryPhoto): Promise<void>;
  photoUrl(path: string, expiresSec?: number): Promise<string>;

  listMembers(): Promise<Member[]>;
  setMemberRole(userId: string, role: Role): Promise<void>;
  removeMember(userId: string): Promise<void>;
  updateMyName(name: string): Promise<void>;
  listInvites(): Promise<Invite[]>;
  createInvite(email: string, role: Role): Promise<void>;
  deleteInvite(email: string): Promise<void>;

  /** M07: proposte (i membri propongono, l'owner decide) e decisioni sulle candidate del catalogo. */
  listProposals(): Promise<Proposal[]>;
  submitProposal(p: ProposalInput): Promise<void>;
  reviewProposal(id: string, status: Proposal['status'], ownerNote: string | null): Promise<void>;
  deleteProposal(id: string): Promise<void>;
  listCatalogDecisions(): Promise<CatalogDecision[]>;
  decideCandidate(candidateId: string, hash: string, decision: CatalogDecision['decision'], note: string | null): Promise<void>;
}
