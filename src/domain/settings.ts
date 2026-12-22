import { CATEGORIES, CATEGORY_LABELS, type Category } from './constants';

/**
 * Impostazioni scelte da chi gestisce il ricettario (tabella site_settings).
 * Validazione scritta a mano: questo modulo è sul percorso critico della home e non deve trascinare Zod.
 */
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** Stringa ripulita entro il limite, altrimenti undefined. */
const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length >= 1 && t.length <= max ? t : undefined;
};

const DEFAULT_LABELS = { ...CATEGORY_LABELS };

/** Applica le etichette personalizzate delle categorie (o ripristina quelle predefinite). */
export function applyCategoryLabels(v: unknown): void {
  const labels = obj(obj(v)?.labels) ?? {};
  for (const c of CATEGORIES) (CATEGORY_LABELS as Record<Category, string>)[c] = str(labels[c], 40) ?? DEFAULT_LABELS[c];
}

export const defaultCategoryLabel = (c: Category) => DEFAULT_LABELS[c];
