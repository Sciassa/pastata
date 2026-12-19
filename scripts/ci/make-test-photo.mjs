// Crea una fotografia finta (nessun contenuto personale) per provare `import:pastata-001 --dry-run` nei controlli.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import sharp from 'sharp';

const out = process.argv[2];
if (!out) throw new Error('Uso: node scripts/ci/make-test-photo.mjs <file.jpg>');
mkdirSync(dirname(out), { recursive: true });
await sharp({ create: { width: 2400, height: 1800, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 }, background: '#c8452c' } })
  .jpeg({ quality: 90 })
  .toFile(out);
console.log(`Foto di prova creata: ${out}`);
