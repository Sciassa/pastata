import type { Recipe } from './schema';

export type Rng = () => number;

/** PRNG deterministico (mulberry32) per test e animazioni riproducibili. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function secureRandom(): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const b = new Uint32Array(1);
    crypto.getRandomValues(b);
    return b[0]! / 4294967296;
  }
  return Math.random();
}

export interface DrawResult {
  recipe: Recipe | null;
  poolSize: number;
  avoidedRepeats: boolean;
}

/**
 * Estrae una ricetta dal pool. Evita le ultime estrazioni (`recent`) finché esistono alternative.
 * Pool vuoto → nessun risultato (mai un risultato incoerente con i filtri).
 */
export function drawRecipe(pool: Recipe[], recent: string[] = [], rng: Rng = secureRandom): DrawResult {
  if (pool.length === 0) return { recipe: null, poolSize: 0, avoidedRepeats: false };
  let candidates = pool;
  let avoided = false;
  for (let keep = recent.length; keep > 0; keep--) {
    const banned = new Set(recent.slice(-keep));
    const fresh = pool.filter((r) => !banned.has(r.id));
    if (fresh.length) {
      avoided = fresh.length < pool.length;
      candidates = fresh;
      break;
    }
  }
  const i = Math.min(candidates.length - 1, Math.floor(rng() * candidates.length));
  return { recipe: candidates[i]!, poolSize: pool.length, avoidedRepeats: avoided };
}

/** Sequenza di numeri "a rullo" per l'animazione: rallenta e termina sul numero estratto. */
export function reelSequence(finalNumber: number, pool: number[], steps = 14, rng: Rng = secureRandom): number[] {
  const out: number[] = [];
  for (let i = 0; i < steps - 1; i++) out.push(pool[Math.floor(rng() * pool.length)] ?? finalNumber);
  out.push(finalNumber);
  return out;
}
