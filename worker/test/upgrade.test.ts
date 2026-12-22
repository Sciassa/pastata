/**
 * Aggiornamento di un database GIÀ IN USO (come l'ambiente di prova di Pietro): prima della migrazione 0005 esistono
 * un proprietario che ha fatto l'accesso, un collaboratore invitato, un diario comune con foto, preferiti, un codice
 * regalo non ancora usato e una voce il cui autore ha cancellato l'account. Dopo la migrazione ognuno deve ritrovare
 * il suo, e soltanto il suo, senza rifare nulla a mano.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hmacHex, sha256Hex } from '../lib/crypto';
import { type Browser, type Harness, createHarness, fakeWebp, setUsername, newGift, redeemGift } from './harness';

const PIETRO = '00000000-0000-4000-8000-00000000000a';
const AMICA = '00000000-0000-4000-8000-00000000000b';
const E1 = '10000000-0000-4000-8000-000000000001';
const E2 = '10000000-0000-4000-8000-000000000002';
const E3 = '10000000-0000-4000-8000-000000000003';
const PHOTO = '20000000-0000-4000-8000-000000000001';
const OLD_SESSION = 'sessione-aperta-prima-dell-aggiornamento-0123456789';
const GIFT_CODE = 'TEST' + '23456789ABCDEFGHJKLM';
const T0 = '2026-12-19T10:00:00.000Z';
const photoBytes = fakeWebp(1200, 900, 3000, 7);

let h: Harness;
let pietro: Browser;

interface Me {
  user: { id: string };
  role: string | null;
  profile: { username: string | null; displayName: string };
}
const favorites = async (b: Browser) =>
  (await b.json<{ recipeId: string; kind: string }[]>('/api/collections')).body.filter((c) => c.kind === 'favorite').map((c) => c.recipeId);
const diary = async (b: Browser) => (await b.json<{ id: string; number: number; mine: boolean; photos: { id: string }[] }[]>('/api/diary')).body;

beforeAll(async () => {
  h = await createHarness(
    {},
    {
      before: {
        '0005_social.sql': async (db, photos) => {
          const far = '2099-01-01T00:00:00.000Z';
          const run = (sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v).run();
          await run(`INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) VALUES (?1, 'prova-pietro', 'pietro@example.test', 'Pietro (prova)', ?2, ?2)`, PIETRO, T0);
          await run(`INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) VALUES (?1, 'prova-amica', 'amica@example.test', 'Amica (prova)', ?2, ?2)`, AMICA, T0);
          await run(`INSERT INTO members (user_id, email, role, created_at) VALUES (?1, 'pietro@example.test', 'owner', ?2)`, PIETRO, T0);
          await run(`INSERT INTO members (user_id, email, role, invited_by, created_at) VALUES (?1, 'amica@example.test', 'collaborator', ?2, ?3)`, AMICA, PIETRO, T0);
          await run(`INSERT INTO sessions (id_hash, user_id, created_at, last_seen_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)`, await sha256Hex(OLD_SESSION), PIETRO, T0, new Date().toISOString(), far);
          // Il diario comune di prima: #1 di Pietro (con foto e voto), #2 dell'amica, #3 di qualcuno che ha poi cancellato l'account.
          await run(`INSERT INTO diary_entries (id, number, custom_title, notes, created_by, created_at, updated_at) VALUES (?1, 1, 'Pastata di prova', 'solo per me', ?2, ?3, ?3)`, E1, PIETRO, T0);
          await run(`INSERT INTO diary_entries (id, number, custom_title, created_by, created_at, updated_at) VALUES (?1, 2, 'Quella dell''amica', ?2, ?3, ?3)`, E2, AMICA, T0);
          await run(`INSERT INTO diary_entries (id, number, custom_title, created_by, created_at, updated_at) VALUES (?1, 3, 'Senza autore', NULL, ?2, ?2)`, E3, T0);
          await run(`INSERT INTO diary_ratings (entry_id, participant, score, created_by, updated_at) VALUES (?1, 'Pietro', 9, ?2, ?3)`, E1, PIETRO, T0);
          const key = `photo/${PHOTO}`;
          await photos.put(key, photoBytes);
          await run(
            `INSERT INTO diary_photos (id, entry_id, storage_key, mime, width, height, bytes, sha256, status, created_by, created_at) VALUES (?1, ?2, ?3, 'image/webp', 1200, 900, ?4, ?5, 'ready', ?6, ?7)`,
            PHOTO, E1, key, photoBytes.length, await sha256Hex(photoBytes), PIETRO, T0,
          );
          await run(`INSERT INTO collections (user_id, recipe_id, kind, created_at) VALUES (?1, 'carbonara', 'favorite', ?2)`, PIETRO, T0);
          await run(`INSERT INTO collections (user_id, recipe_id, kind, created_at) VALUES (?1, 'gricia', 'favorite', ?2)`, AMICA, T0);
          await run(
            `INSERT INTO gift_codes (id, code_hmac, created_at, created_by) VALUES ('30000000-0000-4000-8000-000000000001', ?1, ?2, ?3)`,
            await hmacHex('p'.repeat(48), `pastata-gift:v1:local:${GIFT_CODE}`), T0, PIETRO,
          );
        },
      },
    },
  );
  pietro = h.browser();
  pietro.cookies.set('__Host-pastata_session', OLD_SESSION);
});
afterAll(() => h.dispose());

describe('aggiornamento di un database già in uso', () => {
  it('la ricetta di esempio perde solo i testi personali: dosi e procedimento restano, e una già modificata non si tocca', async () => {
    const read = async () => JSON.parse((await h.env.DB.prepare(`SELECT data FROM recipes WHERE id = 'spaghetti-aglio-olio-e-peperoncino-esempio'`).first<{ data: string }>())!.data) as Record<string, unknown> & { personal: { notes?: string } };
    const row = await read();
    expect(JSON.stringify(row)).not.toMatch(/Pietro|il tuo ricettario/);
    expect(row).toMatchObject({ number: 10001, title: 'Spaghetti aglio, olio e peperoncino', personal: { by: 'seppia', example: true } });
    expect(row.personal.notes).toBeUndefined();
    expect(row.ingredients).toHaveLength(6);
    expect(row.steps).toHaveLength(6);
    // rieseguita su un testo cambiato da Seppia non fa nulla
    const sql = readFileSync(join(import.meta.dirname, '..', 'migrations', '0006_example_text.sql'), 'utf8');
    await h.env.DB.prepare(`UPDATE recipes SET data = json_set(data, '$.description', 'La mia') WHERE id = 'spaghetti-aglio-olio-e-peperoncino-esempio'`).run();
    await h.env.DB.prepare(sql).run();
    expect((await read()).description).toBe('La mia');
  });

  it('la migrazione assegna ogni ricordo a chi l’aveva scritto e lascia senza proprietario quello senza autore', async () => {
    const rows = (await h.env.DB.prepare('SELECT number, owner_id, seq, gift_share, servings FROM diary_entries ORDER BY number').all<Record<string, unknown>>()).results;
    expect(rows).toEqual([
      { number: 1, owner_id: PIETRO, seq: 1, gift_share: 0, servings: null },
      { number: 2, owner_id: AMICA, seq: 2, gift_share: 0, servings: null },
      { number: 3, owner_id: null, seq: null, gift_share: 0, servings: null },
    ]);
    const users = (await h.env.DB.prepare('SELECT id, username, display_name FROM users ORDER BY id').all<Record<string, unknown>>()).results;
    expect(users).toEqual([
      { id: PIETRO, username: null, display_name: 'Pietro (prova)' },
      { id: AMICA, username: null, display_name: 'Amica (prova)' },
    ]);
  });

  it('chi era già entrato resta dentro, con lo stesso account e lo stesso ruolo, e gli viene chiesto solo lo username', async () => {
    const me = await pietro.json<Me>('/api/me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ user: { id: PIETRO }, role: 'owner' });
    expect(me.body.profile).toMatchObject({ username: null, displayName: 'Pietro (prova)' });
    await setUsername(pietro, 'sciassa');
    expect((await pietro.json('/api/members')).status).toBe(200);
  });

  it('un nuovo accesso Google ritrova lo stesso account: nessun doppione, ruolo conservato', async () => {
    const again = h.browser();
    await again.login('prova-pietro');
    const me = await again.json<Me>('/api/me');
    expect(me.body).toMatchObject({ user: { id: PIETRO }, role: 'owner', profile: { username: 'sciassa' } });
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM users').first<{ n: number }>())!.n).toBe(2);
  });

  it('Pietro ritrova la sua pastata con numero, voto e foto; non vede più quella dell’amica né quella senza autore', async () => {
    const list = await diary(pietro);
    expect(list.map((e) => e.id)).toEqual([E1]);
    expect(list[0]).toMatchObject({ number: 1, mine: true });
    expect(list[0]!.photos.map((p) => p.id)).toEqual([PHOTO]);
    const photo = await pietro.fetch(`/api/photos/${PHOTO}`);
    expect(photo.status).toBe(200);
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(photoBytes);
    expect((await pietro.json(`/api/diary/${E2}`, { method: 'DELETE' })).status).toBe(404);
    expect((await pietro.json(`/api/diary/${E3}`, { method: 'DELETE' })).status).toBe(404);
    expect(await favorites(pietro)).toEqual(['carbonara']);
  });

  it('l’amica (collaboratrice) ritrova solo la sua, con il numero che aveva; la foto di Pietro non le si apre più', async () => {
    const amica = h.browser();
    await amica.login('prova-amica');
    expect((await amica.json<Me>('/api/me')).body).toMatchObject({ user: { id: AMICA }, role: 'collaborator' });
    const list = await diary(amica);
    expect(list.map((e) => [e.id, e.number])).toEqual([[E2, 2]]);
    expect((await amica.fetch(`/api/photos/${PHOTO}`)).status).toBe(404);
    expect((await amica.json<{ number: number }>('/api/diary/next-number')).body).toEqual({ number: 3 });
    expect(await favorites(amica)).toEqual(['gricia']);
  });

  it('le prossime pastate continuano la numerazione di ciascuno, senza scontrarsi con i numeri tecnici già usati', async () => {
    const res = await pietro.json<{ id: string; number: number }>('/api/diary', { method: 'POST', json: { number: 2, customTitle: 'La seconda di Pietro' } });
    expect(res.status).toBe(201);
    expect(res.body.number).toBe(2);
    const row = await h.env.DB.prepare('SELECT number, seq FROM diary_entries WHERE id = ?1').bind(res.body.id).first<{ number: number; seq: number }>();
    expect(row).toEqual({ number: 4, seq: 2 });
  });

  it('la voce senza autore resta nel database, invisibile, finché non viene assegnata a mano', async () => {
    expect((await h.env.DB.prepare('SELECT count(*) AS n FROM diary_entries WHERE id = ?1').bind(E3).first<{ n: number }>())!.n).toBe(1);
    // È il comando della guida (docs/AGGIORNAMENTO_PASTATA_SOCIAL.md, «Voci del diario senza proprietario»).
    await h.env.DB.prepare(
      `UPDATE diary_entries SET owner_id = (SELECT id FROM users WHERE email = ?2),
              seq = (SELECT coalesce(max(seq), 0) + 1 FROM diary_entries WHERE owner_id = (SELECT id FROM users WHERE email = ?2))
        WHERE id = ?1 AND owner_id IS NULL`,
    )
      .bind(E3, 'pietro@example.test')
      .run();
    expect((await diary(pietro)).map((e) => [e.id, e.number])).toContainEqual([E3, 3]);
  });

  it('un codice della versione precedente non vale più: si crea un QR nuovo, e chi lo usa non riceve il diario di Pietro', async () => {
    const seppia = h.browser();
    await seppia.login('prova-seppia');
    expect((await redeemGift(seppia, GIFT_CODE)).status).toBe(400);
    expect((await redeemGift(seppia, await newGift(h, pietro))).status).toBe(200);
    expect((await seppia.json<Me>('/api/me')).body.role).toBe('owner');
    expect(await diary(seppia)).toEqual([]);
    expect((await seppia.fetch(`/api/photos/${PHOTO}`)).status).toBe(404);
    expect((await pietro.json<Me>('/api/me')).body.role).toBe('collaborator');
    expect((await diary(pietro)).length).toBe(3);
  });
});
