/**
 * Lettura di una riga ingredienti della fonte ("Mezze maniche 320 g", "250 G di pasta", "1/3 cup olive oil",
 * "Sale q.b.", "2 to 3 tablespoons parmesan"). Serve a preparare il confronto: non decide nulla da sola.
 * Le conversioni sono solo quelle esatte di massa (oz, lb) e di volume per i liquidi (cup → 240 ml, segnalata).
 */
import { fold } from '../../src/domain/text';

export interface ParsedLine {
  raw: string;
  qty: number | null;
  qtyMax: number | null;
  unit: string | null; // unità normalizzata dell'app, oppure unità originale non convertita
  name: string;
  toTaste: boolean;
  /** Conversione applicata, da dichiarare nel record di audit. */
  converted?: string;
}

const FRAC: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };

const UNIT_ALIASES: Array<[RegExp, string]> = [
  [/^(g|gr|grammi|gramm[oi])$/, 'g'],
  [/^(kg|chili|chilogramm[oi])$/, 'kg'],
  [/^(ml|millilitri)$/, 'ml'],
  [/^(cl)$/, 'cl'],
  [/^(dl)$/, 'dl'],
  [/^(l|lt|litr[oi])$/, 'l'],
  [/^(cucchiai[oi]?|cucchiaio|tbsp|tbs|tablespoons?|tb)$/, 'cucchiaio'],
  [/^(cucchiain[oi]|tsp|teaspoons?)$/, 'cucchiaino'],
  [/^(spicch[io]|cloves?)$/, 'spicchio'],
  [/^(pizzic[oh]i?|pinch(es)?)$/, 'pizzico'],
  [/^(ramett[oi]|sprigs?)$/, 'rametto'],
  [/^(fogli[ae]|leaves|leaf)$/, 'foglia'],
  [/^(ciuff[oi]|mazzett[oi]|bunch(es)?)$/, 'ciuffo'],
  [/^(fett[ae]|slices?)$/, 'fetta'],
  [/^(pz|pezz[oi]|pieces?)$/, 'pz'],
  [/^(cups?|tazz[ae])$/, 'cup'],
  [/^(oz|ounces?)$/, 'oz'],
  [/^(lbs?|pounds?)$/, 'lb'],
];

function unitOf(token: string): string | null {
  const t = fold(token).replace(/\.$/, '');
  for (const [re, u] of UNIT_ALIASES) if (re.test(t)) return u;
  return null;
}

function num(s: string): number | null {
  s = s.trim();
  for (const [k, v] of Object.entries(FRAC)) {
    if (s === k) return v;
    if (s.endsWith(k)) {
      const w = Number(s.slice(0, -1).trim());
      if (!Number.isNaN(w)) return w + v;
    }
  }
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fr = s.match(/^(\d+)\/(\d+)$/);
  if (fr) return Number(fr[1]) / Number(fr[2]);
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])`;
const RANGE = new RegExp(String.raw`^(${NUM})(?:\s*(?:-|–|to|a|o)\s*(${NUM}))?`);

export function parseLine(raw: string): ParsedLine {
  const line = raw.replace(/\s+/g, ' ').trim();
  const toTaste = /\bq\.?\s?b\.?\b|quanto basta|to taste|a piacere|as needed/i.test(line);
  const out: ParsedLine = { raw: line, qty: null, qtyMax: null, unit: null, name: line, toTaste };
  // forma "quantità [unità] [di] nome"
  let m = line.match(RANGE);
  let rest = '';
  if (m) {
    out.qty = num(m[1]!);
    out.qtyMax = m[2] ? num(m[2]) : null;
    rest = line.slice(m[0].length).trim();
    const [first, ...others] = rest.split(' ');
    const u = first ? unitOf(first.replace(/[,(]/g, '')) : null;
    if (u) {
      out.unit = u;
      rest = others.join(' ');
    }
    out.name = rest.replace(/^(di|d'|of)\s+/i, '').trim();
  } else {
    // forma "nome quantità unità" (GialloZafferano: "Ricotta vaccina 250 g")
    m = line.match(new RegExp(String.raw`^(.*?)\s+(${NUM})(?:\s*(?:-|–)\s*(${NUM}))?\s*([a-zA-Zà-ú.]+)?\s*$`));
    if (m && num(m[2]!) !== null) {
      const u = m[4] ? unitOf(m[4]) : null;
      out.name = m[1]!.trim();
      out.qty = num(m[2]!);
      out.qtyMax = m[3] ? num(m[3]) : null;
      out.unit = u ?? (m[4] ? m[4] : 'pz');
      if (!u && m[4]) out.name = `${out.name}`;
    }
  }
  if (out.qty !== null && out.unit === null) out.unit = 'pz';
  // conversioni esatte
  const conv = (factor: number, unit: string, why: string) => {
    out.qty = out.qty !== null ? Math.round(out.qty * factor * 10) / 10 : null;
    out.qtyMax = out.qtyMax !== null ? Math.round(out.qtyMax * factor * 10) / 10 : null;
    out.unit = unit;
    out.converted = why;
  };
  if (out.unit === 'kg') conv(1000, 'g', 'kg → g');
  else if (out.unit === 'cl') conv(10, 'ml', 'cl → ml');
  else if (out.unit === 'dl') conv(100, 'ml', 'dl → ml');
  else if (out.unit === 'l') conv(1000, 'ml', 'l → ml');
  else if (out.unit === 'oz') conv(28.35, 'g', 'oz → g (28,35 g)');
  else if (out.unit === 'lb') conv(453.6, 'g', 'lb → g (453,6 g)');
  return out;
}

/** Porzioni dichiarate dalla fonte: "4", "4 persone", "Serves 4", "4 to 6 servings" (→ 4, ambiguo). */
export function parseYield(values: string[]): { servings: number | null; ambiguous: boolean; raw: string } {
  const raw = values.join(' | ');
  const nums = values
    .map((v) => v.match(/(\d+)(?:\s*(?:-|–|to|a)\s*(\d+))?/))
    .filter(Boolean) as RegExpMatchArray[];
  if (!nums.length) return { servings: null, ambiguous: true, raw };
  const first = nums[0]!;
  const ambiguous = Boolean(first[2]) || /pezz|pieces|ravioli|cups?|tazz|porzioni da|biscotti/i.test(raw) || new Set(nums.map((n) => n[1])).size > 1;
  return { servings: Number(first[1]), ambiguous, raw };
}

/** Minuti da una durata ISO 8601 (PT1H20M, P0Y0M0DT0H10M0.000S). */
export function isoMinutes(d?: string): number | null {
  if (!d) return null;
  const m = d.match(/P(?:[\d.]+Y)?(?:[\d.]+M)?(?:([\d.]+)D)?T?(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?/);
  if (!m) return null;
  const v = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) + Number(m[4] ?? 0) / 60;
  return v > 0 ? Math.round(v) : null;
}

/** Somiglianza tra nome dell'app e nome della fonte (parole significative in comune). */
export function nameScore(a: string, b: string): number {
  const STOP = new Set(['di', 'del', 'della', 'e', 'con', 'al', 'alla', 'the', 'of', 'and', 'or', 'o', 'fresh', 'fresco', 'fresca', 'q', 'b']);
  const words = (s: string) =>
    new Set(
      fold(s)
        .replace(/[^a-z ]/g, ' ')
        .split(' ')
        .filter((w) => w.length > 2 && !STOP.has(w))
        .map((w) => w.slice(0, 5)),
    );
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}
