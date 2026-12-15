import { z } from 'zod';
import { CATEGORIES, CATEGORY_LABELS, type Category } from './schema';

/** Contenuti essenziali personalizzabili dal proprietario (tabella site_settings). */
export const DEFAULT_DEDICATION = ['Seppia,', '{n} paste da provare.', 'Il resto lo aggiungiamo noi.'].join('\n');

export const DedicationSchema = z.object({ text: z.string().trim().min(1).max(400), signature: z.string().trim().max(60).optional() });
export const ProfileSchema = z.object({ ownerName: z.string().trim().min(1).max(40), tagline: z.string().trim().max(120).optional() });
export const FeaturedSchema = z.object({ id: z.string().regex(/^[a-z0-9-]+$/).nullable() });
export const CategoriesSchema = z.object({ labels: z.partialRecord(z.enum(CATEGORIES), z.string().trim().min(1).max(40)) });

export type Dedication = z.infer<typeof DedicationSchema>;
export type Profile = z.infer<typeof ProfileSchema>;

export function readProfile(v: unknown): Profile {
  const p = ProfileSchema.safeParse(v);
  return p.success ? p.data : { ownerName: 'Seppia' };
}

export function readDedication(v: unknown): Dedication {
  const p = DedicationSchema.safeParse(v);
  return p.success ? p.data : { text: DEFAULT_DEDICATION, signature: 'Pietro' };
}

const DEFAULT_LABELS = { ...CATEGORY_LABELS };

/** Applica le etichette personalizzate delle categorie (o ripristina quelle predefinite). */
export function applyCategoryLabels(v: unknown): void {
  const p = CategoriesSchema.safeParse(v);
  const labels = p.success ? p.data.labels : {};
  for (const c of CATEGORIES) (CATEGORY_LABELS as Record<Category, string>)[c] = labels[c] ?? DEFAULT_LABELS[c];
}

export const defaultCategoryLabel = (c: Category) => DEFAULT_LABELS[c];
