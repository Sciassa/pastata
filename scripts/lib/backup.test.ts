// @vitest-environment node
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertSafeOutDir,
  insertSql,
  insideBackup,
  parseManifest,
  photoFileFor,
  planPhotoRestore,
  restoreSql,
  sha256,
  SOCIAL_BACKFILL_SQL,
  SOCIAL_MIGRATION,
  sqlValue,
  verifyBackup,
  type Manifest,
  type PhotoItem,
} from './backup';

const E1 = '11111111-1111-1111-1111-111111111111';
const E2 = '22222222-2222-2222-2222-222222222222';
const uuid = (n: string) => `${n.repeat(8)}-${n.repeat(4)}-${n.repeat(4)}-${n.repeat(4)}-${n.repeat(12)}`;
const BYTES = new Uint8Array([1, 2, 3]);
const photo = (n: string): PhotoItem => ({
  id: uuid(n),
  key: `photo/${uuid(n)}`,
  file: `photos/${uuid(n)}.webp`,
  mime: 'image/webp',
  bytes: 3,
  sha256: sha256(BYTES),
});
const tableFile = (rows: unknown[]) => Buffer.from(JSON.stringify(rows));
const manifest = (photos: PhotoItem[], tables: Manifest['tables'] = {}): Manifest => ({
  kind: 'pastata-backup',
  version: 2,
  exportedAt: '2026-12-17T10:00:00.000Z',
  environment: 'local',
  migrations: ['0001_init.sql'],
  tables,
  photos,
  missingPhotos: [],
});

describe('backup completo', () => {
  it('rifiuta cartelle di destinazione nel repository pubblico', () => {
    expect(() => assertSafeOutDir('/repo', '/repo/backup')).toThrow(/repository pubblico/);
    expect(() => assertSafeOutDir('/repo', '/repo/public/x')).toThrow();
    expect(() => assertSafeOutDir('/repo', '/repo/private/backup-1')).not.toThrow();
    expect(() => assertSafeOutDir('/repo', '/home/seppia/backup')).not.toThrow();
  });

  it('accetta solo chiavi e percorsi nel formato atteso', () => {
    expect(photoFileFor(`photo/${uuid('a')}`, 'image/webp')).toBe(`photos/${uuid('a')}.webp`);
    expect(photoFileFor(`photo/${uuid('a')}`, 'image/jpeg')).toBe(`photos/${uuid('a')}.jpg`);
    expect(() => photoFileFor('../../etc/passwd', 'image/webp')).toThrow();
    expect(() => photoFileFor(`photo/${uuid('a')}/../x`, 'image/webp')).toThrow();
    expect(() => photoFileFor(`photo/${uuid('a')}`, 'text/html')).toThrow();
    // stesso risultato su Windows (D:\b\data\users.json) e altrove (/b/data/users.json)
    expect(insideBackup('/b', 'data/users.json')).toBe(resolve('/b', 'data', 'users.json'));
    expect(() => insideBackup('/b', '../fuori.json')).toThrow();
    expect(() => insideBackup('/b', '/etc/passwd')).toThrow();
  });

  it('il manifest si rilegge e rifiuta file estranei o manomessi', () => {
    const rows = [{ id: 'x' }];
    const m = manifest([photo('a')], { users: { file: 'data/users.json', rows: 1, sha256: sha256(tableFile(rows)) } });
    expect(parseManifest(JSON.parse(JSON.stringify(m))).photos).toHaveLength(1);
    expect(() => parseManifest({ kind: 'altro' })).toThrow();
    expect(() => parseManifest({ ...m, photos: [{ ...photo('a'), sha256: 'x' }] })).toThrow();
    expect(() => parseManifest({ ...m, photos: [{ ...photo('a'), file: '../../x.webp' }] })).toThrow();
    expect(() => parseManifest({ ...m, tables: { sessions: { file: 'data/sessions.json', rows: 0, sha256: 'a'.repeat(64) } } })).toThrow(/non prevista/);
    expect(() => parseManifest({ ...m, tables: { users: { file: '../users.json', rows: 0, sha256: 'a'.repeat(64) } } })).toThrow();
  });

  it('la verifica scopre file mancanti, modificati o incompleti', () => {
    const rows = [{ id: 'x' }, { id: 'y' }];
    const m = manifest([photo('a')], { users: { file: 'data/users.json', rows: 2, sha256: sha256(tableFile(rows)) } });
    const files = new Map<string, Uint8Array>([
      ['data/users.json', tableFile(rows)],
      [photo('a').file, BYTES],
    ]);
    const read = (f: string) => files.get(f) ?? null;
    expect(verifyBackup(m, read)).toMatchObject({ ok: true, tables: 1, rows: 2, photos: 1, bytes: 3 });

    files.set(photo('a').file, new Uint8Array([1, 2, 4]));
    expect(verifyBackup(m, read).problems.join()).toMatch(/impronta diversa/);
    files.delete(photo('a').file);
    expect(verifyBackup(m, read).problems.join()).toMatch(/manca photos/);
    files.set(photo('a').file, BYTES);
    files.set('data/users.json', tableFile([{ id: 'x' }]));
    expect(verifyBackup(m, read).ok).toBe(false);
    expect(verifyBackup({ ...m, missingPhotos: ['photo/x'] }, () => BYTES).ok).toBe(false);
  });

  it('le INSERT proteggono apici, a capo e nomi di colonna', () => {
    expect(sqlValue("l'olio; DROP TABLE users;--")).toBe("'l''olio; DROP TABLE users;--'");
    expect(sqlValue(null)).toBe('NULL');
    expect(sqlValue(7)).toBe('7');
    expect(() => sqlValue('a\0b')).toThrow();
    expect(() => sqlValue(Number.NaN)).toThrow();
    expect(insertSql('diary_entries', [{ id: E1, notes: "buona;\nla 'rifacciamo'" }])).toEqual([
      `INSERT INTO diary_entries (id, notes) VALUES ('${E1}', 'buona;\nla ''rifacciamo''');`,
    ]);
    expect(() => insertSql('users', [{ 'id) VALUES (1); --': 'x' }])).toThrow(/colonna non valida/);
  });

  it('lo script di ripristino segue l’ordine delle tabelle e salta le foto senza file', () => {
    const a = photo('a');
    const sql = restoreSql(
      {
        diary_photos: [
          { id: a.id, entry_id: E1, storage_key: a.key, status: 'ready' },
          { id: uuid('b'), entry_id: E1, storage_key: `photo/${uuid('b')}`, status: 'ready' },
          { id: uuid('c'), entry_id: E1, storage_key: `photo/${uuid('c')}`, status: 'pending' },
        ],
        diary_entries: [{ id: E1, number: 1 }],
        users: [{ id: E2 }],
      },
      manifest([a]),
    );
    const lines = sql.trim().split('\n');
    expect(lines[0]).toBe('PRAGMA defer_foreign_keys = true;');
    // Il manifest di prova è di un backup precedente agli account personali: dopo le righe, il ripristino assegna
    // ogni ricordo a chi l'aveva scritto (le stesse due istruzioni della migrazione 0005).
    expect(lines.slice(1).map((l) => (l.startsWith('INSERT') ? l.split(' ')[2] : l))).toEqual(['users', 'diary_entries', 'diary_photos', ...SOCIAL_BACKFILL_SQL]);
    expect(restoreSql({ users: [{ id: E2 }] }, { ...manifest([]), migrations: ['0001_init.sql', SOCIAL_MIGRATION] })).not.toContain('UPDATE');
    expect(sql).toContain(a.key);
    expect(sql).not.toContain(uuid('b'));
    expect(sql).not.toContain(uuid('c'));
  });

  it('il ripristino delle sole foto è additivo: carica il mancante, ricollega, ignora voci cancellate', () => {
    const [a, b, c, d] = [photo('a'), photo('b'), photo('c'), photo('d')];
    const entryOf = new Map([
      [a.key, E1],
      [b.key, E1],
      [c.key, E1],
      [d.key, E2],
    ]);
    const plan = planPhotoRestore(manifest([a, b, c, d]), entryOf, new Set([b.key, c.key]), new Set([a.key, c.key]), new Set([E1]));
    expect(plan.upload.map((x) => x.key)).toEqual([a.key]);
    expect(plan.relink.map((x) => x.key)).toEqual([b.key]);
    expect(plan.skip.map((x) => x.key)).toEqual([c.key]);
    expect(plan.orphan.map((x) => x.key)).toEqual([d.key]);
  });
});
