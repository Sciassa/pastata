/** Normalizzazione testuale deterministica (niente modelli): minuscole, senza accenti, spazi compattati. */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’']/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function slugify(s: string, max = 60): string {
  const slug = fold(s).replace(/\s+/g, '-');
  if (slug.length <= max) return slug;
  return slug.slice(0, max).replace(/-[^-]*$/, '');
}

/** Hash FNV-1a 32 bit → base36: stabile tra build e piattaforme. */
export function shortHash(s: string, len = 5): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(len, '0').slice(-len);
}

const STOP = new Set([
  'di', 'del', 'della', 'delle', 'dei', 'degli', 'al', 'alla', 'alle', 'ai', 'agli', 'allo', 'con', 'e', 'ed', 'in',
  'il', 'la', 'le', 'lo', 'gli', 'i', 'a', 'da', 'su', 'per', 'un', 'una', 'the', 'with', 'and', 'of', 'pasta',
]);

export function tokens(s: string): Set<string> {
  return new Set(
    fold(s)
      .split(' ')
      .filter((t) => t.length > 1 && !STOP.has(t)),
  );
}

export function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Canonicalizza un URL per il confronto: niente tracking, niente slash finale, host senza www. */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|igsh|si$|is_from_webapp|sender_device|load_all_comments|feature)/.test(k)) {
        u.searchParams.delete(k);
      }
    }
    u.hostname = u.hostname.replace(/^(www|m|mobile)\./, '');
    let s = u.toString();
    if (s.endsWith('/')) s = s.slice(0, -1);
    return s;
  } catch {
    return raw.trim();
  }
}

/** Sceglie singolare o plurale: `plural(1, 'ricordo', 'ricordi')` → «ricordo». Zero vuole il plurale. */
export const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);
/** Numero e parola concordati: `counted(2, 'ricordo', 'ricordi')` → «2 ricordi». */
export const counted = (n: number, one: string, many: string): string => `${n} ${plural(n, one, many)}`;
