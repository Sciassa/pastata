import { normalizeIngredient, isPasta } from './ingredients';
import { canonicalUrl, jaccard, tokens } from './text';

export interface DedupInput {
  id: string;
  title: string;
  url: string;
  authorKey: string;
  ingredients: Array<{ name: string; essential: boolean; pantry: boolean }>;
  sauce: string;
  techniques: string[];
}

export interface DedupFinding {
  kind: 'exact-url' | 'same-source' | 'semantic';
  a: string;
  b: string;
  score?: number;
  detail: string;
}

/** Ingredienti "caratterizzanti": esclusi pasta, sale, acqua e dispensa di base. */
export function signature(ings: DedupInput['ingredients']): Set<string> {
  const out = new Set<string>();
  for (const i of ings) {
    const n = normalizeIngredient(i.name);
    if (isPasta(n) || i.pantry || /^(sale|pepe|acqua|acqua di cottura|olio extravergine di oliva)$/.test(n)) continue;
    out.add(n);
  }
  return out;
}

/**
 * Trova duplicati esatti (stesso URL canonico), stessa fonte editoriale (stesso authorKey) e possibili
 * duplicati semantici (titolo + ingredienti + salsa + tecniche simili). Non elimina nulla: segnala.
 */
export function findDuplicates(items: DedupInput[]): DedupFinding[] {
  const out: DedupFinding[] = [];
  const byUrl = new Map<string, string>();
  const byAuthor = new Map<string, string>();
  for (const it of items) {
    const u = canonicalUrl(it.url);
    const prevU = byUrl.get(u);
    if (prevU) out.push({ kind: 'exact-url', a: prevU, b: it.id, detail: u });
    else byUrl.set(u, it.id);
    const prevA = byAuthor.get(it.authorKey);
    if (prevA) out.push({ kind: 'same-source', a: prevA, b: it.id, detail: it.authorKey });
    else byAuthor.set(it.authorKey, it.id);
  }
  const sigs = items.map((it) => ({
    it,
    t: tokens(it.title),
    s: signature(it.ingredients),
    tech: new Set(it.techniques),
  }));
  for (let i = 0; i < sigs.length; i++) {
    for (let j = i + 1; j < sigs.length; j++) {
      const A = sigs[i]!;
      const B = sigs[j]!;
      const ingr = jaccard(A.s, B.s);
      const title = jaccard(A.t, B.t);
      const tech = jaccard(A.tech, B.tech);
      const sauce = A.it.sauce === B.it.sauce ? 1 : 0;
      const score = 0.55 * ingr + 0.25 * title + 0.1 * tech + 0.1 * sauce;
      if (ingr >= 0.75 || score >= 0.62) {
        out.push({
          kind: 'semantic',
          a: A.it.id,
          b: B.it.id,
          score: Math.round(score * 100) / 100,
          detail: `ingredienti ${ingr.toFixed(2)} · titolo ${title.toFixed(2)} · tecniche ${tech.toFixed(2)}`,
        });
      }
    }
  }
  return out;
}
