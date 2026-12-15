import { CATEGORIES, CATEGORY_LABELS, type Category } from './constants';

/**
 * Contenuti essenziali personalizzabili dal proprietario (tabella site_settings).
 * Validazione scritta a mano: questo modulo è sul percorso critico della home e non deve trascinare Zod.
 */
export const DEFAULT_DEDICATION = ['Seppia,', '{n} paste da provare.', 'Il resto lo aggiungiamo noi.'].join('\n');

export interface Dedication {
  text: string;
  signature?: string;
}
export interface Profile {
  ownerName: string;
  tagline?: string;
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** Stringa ripulita entro i limiti, altrimenti undefined. */
const str = (v: unknown, max: number, min = 1): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length >= min && t.length <= max ? t : undefined;
};

export function readProfile(v: unknown): Profile {
  const o = obj(v);
  const ownerName = str(o?.ownerName, 40);
  if (!ownerName) return { ownerName: 'Seppia' };
  const tagline = str(o?.tagline, 120);
  return tagline ? { ownerName, tagline } : { ownerName };
}

export function readDedication(v: unknown): Dedication {
  const o = obj(v);
  const text = str(o?.text, 400);
  if (!text) return { text: DEFAULT_DEDICATION, signature: 'Pietro' };
  const signature = str(o?.signature, 60, 0);
  return signature !== undefined ? { text, signature } : { text };
}

const DEFAULT_LABELS = { ...CATEGORY_LABELS };

/** Applica le etichette personalizzate delle categorie (o ripristina quelle predefinite). */
export function applyCategoryLabels(v: unknown): void {
  const labels = obj(obj(v)?.labels) ?? {};
  for (const c of CATEGORIES) (CATEGORY_LABELS as Record<Category, string>)[c] = str(labels[c], 40) ?? DEFAULT_LABELS[c];
}

export const defaultCategoryLabel = (c: Category) => DEFAULT_LABELS[c];
