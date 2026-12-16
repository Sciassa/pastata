import { describe, expect, it } from 'vitest';
import { assertSafeOutDir, localFileFor, makeManifest, parseManifest, planRestore, sha256 } from './photo-backup';

const E1 = '11111111-1111-1111-1111-111111111111';
const E2 = '22222222-2222-2222-2222-222222222222';
const P = (e: string, n: string) => `entries/${e}/${n.repeat(8)}-${n.repeat(4)}-${n.repeat(4)}-${n.repeat(4)}-${n.repeat(12)}.webp`;
const item = (entry: string, n: string) => ({
  id: n.repeat(8) + '-0000-0000-0000-000000000000',
  entry_id: entry,
  storage_path: P(entry, n),
  width: 10,
  height: 10,
  bytes: 3,
  caption: null,
  created_by: null,
  created_at: '2026-12-16T00:00:00Z',
  sha256: sha256(new Uint8Array([1, 2, 3])),
  size: 3,
});

describe('backup foto del diario', () => {
  it('rifiuta cartelle di destinazione nel repository pubblico', () => {
    expect(() => assertSafeOutDir('/repo', '/repo/backup')).toThrow(/repository pubblico/);
    expect(() => assertSafeOutDir('/repo', '/repo/public/x')).toThrow();
    expect(() => assertSafeOutDir('/repo', '/repo/private/backup-1')).not.toThrow();
    expect(() => assertSafeOutDir('/repo', '/home/seppia/backup')).not.toThrow();
  });

  it('accetta solo percorsi storage nel formato atteso', () => {
    expect(localFileFor('/b', P(E1, 'a'))).toBe(`/b/photos/${P(E1, 'a')}`);
    expect(() => localFileFor('/b', '../../etc/passwd')).toThrow();
    expect(() => localFileFor('/b', `entries/${E1}/../../x.webp`)).toThrow();
  });

  it('il manifest si rilegge e rifiuta file estranei', () => {
    const m = makeManifest([item(E1, 'a')], new Date('2026-12-16T10:00:00Z'));
    expect(parseManifest(JSON.parse(JSON.stringify(m))).items).toHaveLength(1);
    expect(() => parseManifest({ kind: 'altro' })).toThrow();
    expect(() => parseManifest({ ...m, items: [{ ...item(E1, 'a'), sha256: 'x' }] })).toThrow();
  });

  it('il ripristino è additivo: carica il mancante, ricollega, ignora voci cancellate', () => {
    const a = item(E1, 'a');
    const b = item(E1, 'b');
    const c = item(E1, 'c');
    const d = item(E2, 'd');
    const plan = planRestore(
      makeManifest([a, b, c, d]),
      new Set([b.storage_path, c.storage_path]),
      new Set([c.storage_path]),
      new Set([E1]),
    );
    expect(plan.upload.map((x) => x.storage_path)).toEqual([a.storage_path]);
    expect(plan.relink.map((x) => x.storage_path)).toEqual([b.storage_path]);
    expect(plan.skip.map((x) => x.storage_path)).toEqual([c.storage_path]);
    expect(plan.orphan.map((x) => x.storage_path)).toEqual([d.storage_path]);
  });
});
