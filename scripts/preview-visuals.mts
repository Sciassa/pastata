import { plateSvg } from '../src/visual/plate.ts';
import sharp from 'sharp';
import fs from 'node:fs';
const j = JSON.parse(fs.readFileSync('data/recipes.json', 'utf8'));
const pick = process.argv[2] ? process.argv[2].split(',').map(Number) : [0,1,2,3,5,8,13,21,30,34,40,47,55,62,70,77,85,90,99,104];
const tiles: Buffer[] = [];
for (const i of pick) {
  const r = j.recipes[i];
  tiles.push(await sharp(Buffer.from(plateSvg({ id: r.id, shape: r.pasta.shape, sauce: r.visual.sauce, hero: r.visual.hero }))).resize(220, 220).png().toBuffer());
  console.log(i, r.title, r.pasta.shape, r.visual.sauce, r.visual.hero.join(','), plateSvg({ id: r.id, shape: r.pasta.shape, sauce: r.visual.sauce, hero: r.visual.hero }).length);
}
const cols = 5, rows = Math.ceil(tiles.length / cols);
await sharp({ create: { width: cols * 225, height: rows * 225, channels: 3, background: '#888' } })
  .composite(tiles.map((t, k) => ({ input: t, left: (k % cols) * 225, top: Math.floor(k / cols) * 225 })))
  .png().toFile(process.env.OUT ?? 'plates-preview.png');
