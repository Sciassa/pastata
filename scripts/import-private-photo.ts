/**
 * Importa la foto autentica della Pastata #001 nello storage PRIVATO di Supabase e crea la voce #001 del diario.
 *
 * Si esegue UNA volta, dal computer di Pietro o di Seppia, mai nel browser e mai in CI.
 * Richiede variabili d'ambiente locali (non nel repository, non con prefisso VITE_):
 *   SUPABASE_URL=https://xxxx.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY=...      (chiave segreta: Project Settings › API; non condividerla)
 *   OWNER_EMAIL=email-google-di-seppia (deve aver già fatto almeno un accesso all'app)
 *
 * Uso:
 *   npm run import:pastata-001 -- private/pastata-001.jpg            # import reale
 *   npm run import:pastata-001 -- private/pastata-001.jpg --dry-run  # solo prova di compressione, niente rete
 *
 * Cosa fa, e cosa NON fa:
 * - la foto viene solo orientata, ridimensionata e compressa (nessuna alterazione del contenuto); i metadati EXIF/GPS spariscono;
 * - la voce #001 nasce senza ricetta, data, voti o note: niente viene inventato, Seppia la completa dall'app;
 * - è idempotente: se la #001 ha già una foto, non carica duplicati.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import sharp from 'sharp';

const BUCKET = 'diary-photos';

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  const dry = args.includes('--dry-run');
  if (!file) throw new Error('Indica il percorso della foto, es. private/pastata-001.jpg');

  const input = readFileSync(file);
  const img = sharp(input)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true });
  let quality = 82;
  let out = await img.clone().webp({ quality }).toBuffer({ resolveWithObject: true });
  while (out.data.length > 500 * 1024 && quality > 55) {
    quality -= 7;
    out = await img.clone().webp({ quality }).toBuffer({ resolveWithObject: true });
  }
  const { width, height } = out.info;
  const meta = await sharp(out.data).metadata();
  if (meta.exif || meta.xmp || meta.iptc) throw new Error('Metadati ancora presenti: interrompo.');
  console.log(
    `Foto preparata: ${width}×${height}, ${Math.round(out.data.length / 1024)} KB, WebP q${quality}, metadati rimossi.`,
  );

  if (dry) {
    const target = join(dirname(file), 'pastata-001.preview.webp');
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, out.data);
    console.log(
      `Prova salvata in ${target} (cartella privata, ignorata da git). Nessun caricamento eseguito.`,
    );
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ownerEmail = process.env.OWNER_EMAIL?.toLowerCase();
  if (!url || !key || !ownerEmail)
    throw new Error('Mancano SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY o OWNER_EMAIL.');

  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // La voce appartiene a Seppia: serve il suo utente (deve aver fatto almeno un accesso).
  let ownerId: string | null = null;
  for (let page = 1; page < 50 && !ownerId; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw error;
    ownerId = data.users.find((u) => u.email?.toLowerCase() === ownerEmail)?.id ?? null;
    if (data.users.length < 100) break;
  }
  if (!ownerId)
    throw new Error(`Nessun utente con email ${ownerEmail}: fai prima un accesso all'app con quell'account.`);

  const first = await sb.from('diary_entries').select('id, diary_photos(id)').eq('number', 1).maybeSingle();
  if (first.error) throw first.error;
  let entry = first.data;
  if (!entry) {
    const ins = await sb
      .from('diary_entries')
      .insert({ number: 1, date_precision: 'unknown', participants: [], created_by: ownerId })
      .select('id, diary_photos(id)')
      .single();
    if (ins.error) throw ins.error;
    entry = ins.data;
    console.log('Creata la voce Pastata #001 (senza ricetta, data o voti: si completano dall’app).');
  }
  if ((entry.diary_photos as unknown[]).length > 0) {
    console.log('La Pastata #001 ha già una foto: niente da fare.');
    return;
  }

  const path = `entries/${entry.id}/${randomUUID()}.webp`;
  const up = await sb.storage
    .from(BUCKET)
    .upload(path, out.data, { contentType: 'image/webp', upsert: false });
  if (up.error) throw up.error;
  const { error: e2 } = await sb
    .from('diary_photos')
    .insert({
      entry_id: entry.id,
      storage_path: path,
      width,
      height,
      bytes: out.data.length,
      created_by: ownerId,
    });
  if (e2) {
    await sb.storage.from(BUCKET).remove([path]);
    throw e2;
  }
  console.log('Foto caricata nello storage privato e collegata alla Pastata #001.');
}

main().catch((e: unknown) => {
  console.error('Import non riuscito:', e instanceof Error ? e.message : e);
  process.exit(1);
});
