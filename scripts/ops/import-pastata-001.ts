/**
 * Importa la foto autentica della Pastata #001 nell'archivio PRIVATO e crea la voce #001 del diario.
 *
 * Si esegue dal computer di Pietro, mai nel browser e mai in automatico su GitHub.
 * La foto resta in private/ (ignorata da git): non entra mai nel repository né nel sito pubblico.
 *
 *   npm run import:pastata-001 -- private/pastata-001.jpg --dry-run       # solo prova: prepara la foto, nessun invio
 *   npm run import:pastata-001 -- private/pastata-001.jpg --local         # nei dati finti del computer
 *   npm run import:pastata-001 -- private/pastata-001.jpg --preview       # nell'ambiente di prova
 *   npm run import:pastata-001 -- private/pastata-001.jpg --production    # in quello vero (chiede conferma)
 *
 * Cosa fa, e cosa NON fa:
 * - la foto viene solo orientata, ridimensionata e compressa; i metadati (EXIF, GPS) spariscono;
 * - la voce #001 nasce senza ricetta, data, voti o note: niente viene inventato, si completa dall'app;
 * - si può rilanciare senza danni: se la #001 ha già una foto, non carica duplicati.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { Fail, confirm, d1, kvGet, kvPutFile, main, nowIso, parseArgs, q, requireConfigured, requireSchema } from './lib';

const TARGET_BYTES = 300 * 1024;
const MAX_BYTES = 500 * 1024;

/** Stessa scala del sito: prima prova a stare sotto i 300 KB, poi accetta fino a 500 KB. */
export async function prepare(input: Buffer): Promise<{ data: Buffer; width: number; height: number; quality: number }> {
  let best: { data: Buffer; width: number; height: number; quality: number } | null = null;
  for (const side of [1600, 1280, 1024]) {
    const img = sharp(input).rotate().resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true });
    for (const quality of [82, 74, 66, 58, 50]) {
      const out = await img.clone().webp({ quality }).toBuffer({ resolveWithObject: true });
      const cur = { data: out.data, width: out.info.width, height: out.info.height, quality };
      if (out.data.length <= TARGET_BYTES) return cur;
      if (out.data.length <= MAX_BYTES && !best) best = cur;
    }
    if (best) return best;
  }
  throw new Fail('Non riesco a portare la foto sotto i 500 KB.');
}

main(async () => {
  const args = parseArgs();
  const file = args.positionals[0];
  if (!file) throw new Fail('Indica il percorso della foto, per esempio: private/pastata-001.jpg');
  if (!existsSync(file)) throw new Fail(`Non trovo il file ${file}.`);

  const photo = await prepare(readFileSync(file));
  const meta = await sharp(photo.data).metadata();
  if (meta.exif || meta.xmp || meta.iptc) throw new Fail('Metadati ancora presenti nella foto preparata: mi fermo.');
  const sha = createHash('sha256').update(photo.data).digest('hex');
  console.log(`Foto preparata: ${photo.width}×${photo.height}, ${Math.round(photo.data.length / 1024)} KB, WebP q${photo.quality}, metadati rimossi.`);

  if (args.flags.has('dry-run')) {
    const preview = join(dirname(file), 'pastata-001.preview.webp');
    mkdirSync(dirname(preview), { recursive: true });
    writeFileSync(preview, photo.data);
    console.log(`Prova salvata in ${preview}: aprila per controllare com'è venuta. Nessun invio eseguito.`);
    return;
  }

  const t = args.target;
  requireConfigured(t);
  requireSchema(t);
  console.log(`Ambiente: ${t.label}`);

  const owner = d1(t, "SELECT user_id FROM members WHERE role = 'owner' ORDER BY created_at LIMIT 1")[0]?.user_id;
  if (typeof owner !== 'string')
    throw new Fail(`Nessun proprietario in questo ambiente: esegui prima \`npm run owner:bootstrap\` e accedi all'app una volta.`);

  const same = d1(t, `SELECT coalesce(e.seq, e.number) AS number FROM diary_photos p JOIN diary_entries e ON e.id = p.entry_id WHERE p.sha256 = ${q(sha)} LIMIT 1`)[0];
  if (same) {
    console.log(`Questa foto è già nell'archivio (Pastata #${String(same.number).padStart(3, '0')}): niente da fare.`);
    return;
  }
  if (d1(t, "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'memory_participants'")[0]?.n !== 1)
    throw new Fail(`Il database ${t.label} non è ancora aggiornato agli account personali: pubblica prima la versione nuova (npm run deploy:${t.name === 'production' ? 'production' : 'preview'}).`);
  // La Pastata #001 è un ricordo di chi prepara il regalo (il proprietario di adesso), il numero 1 del SUO diario.
  // `gift_share`: chi riscatterà il regalo la riceverà condivisa. Nessun altro ricordo passa di mano.
  const entry = d1(
    t,
    `SELECT e.id AS id, e.gift_share AS gift, e.custom_title AS title, (SELECT count(*) FROM diary_photos p WHERE p.entry_id = e.id) AS photos
     FROM diary_entries e WHERE e.owner_id = ${q(owner)} AND e.seq = 1`,
  )[0];
  if (entry && Number(entry.gift) !== 1) {
    // Il numero 1 del diario esiste già (scritto dal sito, o importato prima degli account personali): diventa il ricordo del regalo
    // solo dopo averlo detto chiaramente, perché chi scarta il regalo lo vedrà.
    const what = `La Pastata #001 del tuo diario esiste già${entry.title ? ` («${String(entry.title)}»)` : ''}: la segno come parte del regalo. Chi lo scarta la riceverà condivisa.`;
    if (t.name === 'production') await confirm(args, what, 'regalo');
    else console.log(what);
    d1(t, `UPDATE diary_entries SET gift_share = 1 WHERE id = ${q(String(entry.id))} AND gift_share = 0`);
  }
  if (entry && Number(entry.photos) > 0) {
    console.log('La Pastata #001 ha già una foto: niente da fare. (Per sostituirla, toglila prima dall’app.)');
    return;
  }

  if (t.name === 'production')
    await confirm(args, 'Sto per caricare la foto nell’archivio privato VERO e collegarla alla Pastata #001.', 'importa');

  const now = nowIso();
  let entryId = entry?.id as string | undefined;
  if (!entryId) {
    entryId = randomUUID();
    d1(
      t,
      // `number` è il numero tecnico, unico in tutta la tabella: il primo libero.
      `INSERT INTO diary_entries (id, number, seq, owner_id, gift_share, date_precision, participants, created_by, created_at, updated_at)
       VALUES (${q(entryId)}, (SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM diary_entries WHERE number = 1) THEN 1
         ELSE (SELECT min(d.number) + 1 FROM diary_entries d WHERE NOT EXISTS (SELECT 1 FROM diary_entries x WHERE x.number = d.number + 1)) END),
         1, ${q(owner)}, 1, 'unknown', '[]', ${q(owner)}, ${q(now)}, ${q(now)})`,
    );
    console.log('Creato il ricordo Pastata #001 nel tuo diario (senza ricetta, data o voti: si completano dall’app). Fa parte del regalo: chi lo riscatta lo riceverà condiviso.');
  }

  const id = randomUUID();
  const key = `photo/${id}`;
  // Stesso ordine dell'app: riga «in attesa», byte nell'archivio, poi riga «pronta».
  d1(
    t,
    `INSERT INTO diary_photos (id, entry_id, storage_key, mime, width, height, bytes, sha256, status, created_by, created_at)
     VALUES (${q(id)}, ${q(entryId)}, ${q(key)}, 'image/webp', ${q(photo.width)}, ${q(photo.height)}, ${q(photo.data.length)}, ${q(sha)}, 'pending', ${q(owner)}, ${q(now)})`,
  );
  const dir = mkdtempSync(join(tmpdir(), 'pastata-foto-'));
  try {
    const tmp = join(dir, 'foto.webp');
    writeFileSync(tmp, photo.data);
    kvPutFile(t, key, tmp, { mime: 'image/webp', sha256: sha, bytes: String(photo.data.length) });
  } catch (e) {
    d1(t, `DELETE FROM diary_photos WHERE id = ${q(id)} AND status = 'pending'`);
    throw e;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  d1(t, `UPDATE diary_photos SET status = 'ready' WHERE id = ${q(id)}`);

  const back = await kvGet(t, key);
  if (back && createHash('sha256').update(back).digest('hex') === sha) console.log('Riletta dall’archivio: identica a quella preparata.');
  else console.log('Caricata. La rilettura di controllo non ha ancora risposto (può volerci un minuto): apri il diario per verificarla.');
  console.log('Fatto: la foto è nell’archivio privato ed è collegata alla Pastata #001 del tuo diario. La vedi solo tu, finché il regalo non viene scartato.');
});
