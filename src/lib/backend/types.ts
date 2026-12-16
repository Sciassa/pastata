import type { RecipeRow } from '@/domain/reconcile';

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

export type SettingKey = 'dedication' | 'categories' | 'featured' | 'profile' | 'story' | 'catalog_limits';
/** Impostazioni leggibili solo dai membri (come in RLS: settings_public_read). */
export const PRIVATE_SETTINGS: readonly SettingKey[] = ['dedication', 'story'];

export class BackendError extends Error {
  constructor(
    message: string,
    readonly code: 'unavailable' | 'forbidden' | 'not_configured' | 'invalid' | 'quota' | 'auth' | 'unknown',
  ) {
    super(message);
  }
}

export interface Backend {
  readonly kind: 'supabase' | 'memory' | 'none' | 'demo';
  /** Solo nel build demo: persone di prova, esportazione, importazione, azzeramento. */
  readonly demo?: import('./demo').DemoControls;
  getUser(): Promise<SessionUser | null>;
  onAuthChange(cb: (user: SessionUser | null) => void): () => void;
  signInWithGoogle(next: string): Promise<void>;
  signOut(): Promise<void>;
  claimInvite(): Promise<Role | null>;
  myRole(): Promise<Role | null>;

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
