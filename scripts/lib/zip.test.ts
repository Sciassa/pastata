// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildZip, crc32, sha256Hex } from '../../src/lib/zip';

describe('archivio ZIP del backup foto', () => {
  it('CRC-32 corretto', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('un vero programma di estrazione lo apre e i file sono identici', async () => {
    const a = new Uint8Array(5000).map((_, i) => (i * 7) & 255);
    const b = new TextEncoder().encode('{"foto":1,"nota":"èàù"}');
    const zip = buildZip([
      { name: 'foto/001-a.webp', bytes: a },
      { name: 'manifest.json', bytes: b },
    ]);
    const dir = mkdtempSync(join(tmpdir(), 'pastata-zip-'));
    const file = join(dir, 'prova.zip');
    writeFileSync(file, Buffer.from(await zip.arrayBuffer()));
    // python3 è presente in sviluppo e in CI (ubuntu); zipfile verifica intestazioni e CRC.
    const out = execFileSync('python3', ['-c', 'import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;z.extractall(sys.argv[2]);print(json.dumps(z.namelist()))', file, dir]).toString();
    expect(JSON.parse(out)).toEqual(['foto/001-a.webp', 'manifest.json']);
    expect(new Uint8Array(readFileSync(join(dir, 'foto', '001-a.webp')))).toEqual(a);
    expect(readFileSync(join(dir, 'manifest.json'), 'utf8')).toBe('{"foto":1,"nota":"èàù"}');
    // Su Windows il primo avvio di python3 può superare da solo i 5 secondi predefiniti (visto in CI: 8,9 s).
  }, 30_000);

  it('impronta SHA-256', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
