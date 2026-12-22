// @vitest-environment node
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { generateGiftCode, giftHash, giftUrl } from '../../src/domain/gift-code';
import { QUIET_ZONE, codeFromUrl, decodeQr, readsBack, registerSql, renderQr } from './gift-qr';

const ORIGIN = 'https://www.pastata.it';
// Codice casuale e mai registrato da nessuna parte: non apre nulla.
const code = generateGiftCode({ ENVIRONMENT: 'production' });
const url = giftUrl(ORIGIN, code);

describe('il QR', () => {
  it('PNG e SVG si rileggono, da grandi e da piccoli, e danno l’indirizzo esatto', async () => {
    const files = await renderQr(url);
    expect(await readsBack(url, files)).toBe(true);
    expect(await readsBack(giftUrl(ORIGIN, generateGiftCode({ ENVIRONMENT: 'production' })), files)).toBe(false);
  });

  it('il codice sta dopo «#»: il browser non lo manda al server', () => {
    const u = new URL(url);
    expect([u.origin, u.pathname, u.search, u.hash]).toEqual([ORIGIN, '/regalo', '', `#${code}`]);
  });

  it('solo nero su bianco, con il bordo bianco e abbastanza pixel per la stampa', async () => {
    const { png, svg } = await renderQr(url);
    const { data, info } = await sharp(png).flatten({ background: '#fff' }).grayscale().raw().toBuffer({ resolveWithObject: true });
    expect(info.width).toBe(info.height);
    expect(info.width).toBeGreaterThanOrEqual(1500);
    expect((await sharp(png).metadata()).density).toBe(300);
    expect([...new Set(data)].sort((a, b) => a - b)).toEqual([0, 255]);
    // Il primo modulo nero in alto a sinistra è l'angolo del disegno: prima c'è solo bianco.
    const at = (x: number, y: number) => data[y * info.width * info.channels + x * info.channels]!;
    const first = Array.from({ length: info.width }, (_, i) => at(i, i)).indexOf(0);
    const modules = info.width / (first / QUIET_ZONE);
    expect(first).toBeGreaterThan(0);
    expect(Number.isInteger(modules)).toBe(true);
    expect((modules - 2 * QUIET_ZONE - 17) % 4).toBe(0);
    expect(svg).not.toMatch(/<text|<image|href=/);
    expect([...new Set(svg.match(/#[0-9a-f]{3,6}/gi))].sort()).toEqual(['#000000', '#ffffff']);
  });

  it('si legge anche rovinato e fotografato storto', async () => {
    const { png } = await renderQr(url);
    const photo = await sharp(png).resize(700).rotate(7, { background: '#fff' }).blur(1.2).jpeg({ quality: 60 }).toBuffer();
    expect(await decodeQr(photo, 700)).toBe(url);
  });

  it('il controllo riconosce solo il QR di questo sito e di questo ambiente', () => {
    expect(codeFromUrl(url, ORIGIN, 'production')).toBe(code);
    expect(codeFromUrl(url, 'https://altro.example', 'production')).toBeNull();
    expect(codeFromUrl(`${ORIGIN}/regalo?c=${code}`, ORIGIN, 'production')).toBeNull();
    expect(codeFromUrl(giftUrl(ORIGIN, `TEST${code}`), ORIGIN, 'production')).toBeNull();
    expect(codeFromUrl(giftUrl(ORIGIN, `TEST${code}`), ORIGIN, 'preview')).toBe(`TEST${code}`);
  });

  it('nel database va solo l’impronta', async () => {
    const sql = (await registerSql({ env: 'production', code, createdBy: 'u1', now: '2026-01-01T00:00:00.000Z', id: 'i1' })).join('\n');
    expect(sql).not.toContain(code);
    expect(sql).toContain(await giftHash({ ENVIRONMENT: 'production' }, code));
  });
});
