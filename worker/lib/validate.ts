/** Validazione degli input: tutto ciò che arriva dal browser passa da qui prima di toccare il database. */
import { z } from 'zod';
import { HttpError, RECIPE_ID_RE, UUID_RE } from './http';
import { AVATARS, STATE_KEYS } from '../../src/domain/social';

const text = (max: number) => z.string().trim().max(max);
const nullableText = (max: number) =>
  z
    .union([text(max), z.null()])
    .optional()
    .transform((v) => (v ? v : null));

export const Uuid = z.string().regex(UUID_RE);
export const RecipeId = z.string().regex(RECIPE_ID_RE);
export const RoleSchema = z.enum(['member', 'collaborator', 'owner']);

export const DiaryEntryBody = z.object({
  number: z.number().int().min(1).max(9999),
  recipeId: z.union([RecipeId, z.null()]).optional().transform((v) => v ?? null),
  customTitle: nullableText(120),
  cookedOn: z
    .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()])
    .optional()
    .transform((v) => v ?? null),
  datePrecision: z.enum(['day', 'month', 'year', 'unknown']).default('unknown'),
  participants: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  servings: z.union([z.number().int().min(1).max(24), z.null()]).optional().transform((v) => v ?? null),
  notes: nullableText(4000),
  changes: nullableText(2000),
  wouldRedo: z.union([z.enum(['si', 'no', 'forse']), z.null()]).optional().transform((v) => v ?? null),
});

export const RatingsBody = z.object({
  ratings: z
    .array(z.object({ participant: z.string().trim().min(1).max(40), score: z.number().int().min(1).max(10) }))
    .max(12)
    .refine((r) => new Set(r.map((x) => x.participant)).size === r.length, 'partecipanti ripetuti'),
});

export const RecipeBody = z.object({
  status: z.enum(['active', 'archived', 'deleted']),
  origin: z.enum(['catalog', 'custom']),
  data: z.union([z.record(z.string(), z.unknown()), z.null()]),
});

export const SettingKey = z.enum(['dedication', 'categories', 'featured', 'profile', 'story']);
export const PRIVATE_SETTINGS = new Set(['dedication', 'story']);

export const CollectionBody = z.object({ recipeId: RecipeId, kind: z.enum(['favorite', 'to_try', 'cooked']), on: z.boolean() });

const Email = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
export const InviteBody = z.object({ email: Email, role: RoleSchema });

export const ProposalBody = z.object({
  title: z.string().trim().min(3).max(120),
  sourceUrl: z
    .union([z.string().trim().max(500).regex(/^https:\/\/\S+$/), z.null(), z.literal('')])
    .optional()
    .transform((v) => (v ? v : null)),
  note: nullableText(1000),
});
export const ProposalReviewBody = z.object({ status: z.enum(['pending', 'reviewing', 'accepted', 'rejected']), ownerNote: nullableText(1000) });

export const DecisionBody = z.object({
  candidateId: z.string().regex(/^[A-Za-z0-9-]{1,40}$/),
  hash: z.string().regex(/^[a-z0-9]{4,20}$/),
  decision: z.enum(['approve', 'reject']),
  note: nullableText(500),
});

/** Profilo: ogni campo è facoltativo, si cambia solo ciò che arriva. Lo username viene normalizzato e controllato a parte. */
export const ProfileBody = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  username: z.string().trim().max(40).optional(),
  avatar: z.enum(AVATARS).optional(),
});
export const UsernameBody = z.object({ username: z.string().trim().min(1).max(40) });
export const PeopleBody = z.object({ usernames: z.array(z.string().trim().min(1).max(40)).max(12) });
// D1 accetta al massimo 100 parametri per interrogazione: l'elenco degli avvisi (50) ci sta largo.
export const NotificationsReadBody = z.object({ ids: z.array(z.string().regex(/^\d{1,15}$/)).max(50).optional() });
export const StateKeySchema = z.enum(STATE_KEYS);
export const GiftRedeemBody = z.object({ code: z.string().max(80) });
export const GiftCreateBody = z.object({ expiresInDays: z.union([z.number().int().min(1).max(365), z.null()]).optional() });

/** Applica lo schema e trasforma gli errori in un 400 leggibile (mai i dettagli interni di Zod per esteso). */
export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const res = schema.safeParse(data);
  if (res.success) return res.data;
  const first = res.error.issues[0];
  const where = first?.path.length ? ` (${first.path.join('.')})` : '';
  throw new HttpError('invalid', `Dati non validi${where}.`);
}
