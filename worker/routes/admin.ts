import { isOwner, requireOwner, requireUser } from '../lib/authz';
import { STATIC, countActive } from '../lib/catalog';
import { json } from '../lib/http';
import { authConfigured } from '../lib/oidc';
import { dropStalePending, purgeTombstones, storageStats, userLimitBytes, userPhotoUsage } from '../lib/photos';
import type { Ctx, Route } from '../lib/router';

/** Stato del servizio, senza dati riservati: serve a `npm run health:check` e alla verifica dopo il deploy. */
const health = async (c: Ctx) => {
  let db = 'ok';
  let migrated = false;
  try {
    // L'ultima tabella dell'elenco nasce con la migrazione più recente: se manca, il database è da aggiornare.
    const row = await c.env.DB.prepare(`SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('users', 'recipes', 'diary_photos', 'gift_codes', 'memory_participants')`).first<{ n: number }>();
    migrated = row?.n === 5;
  } catch {
    db = 'error';
  }
  let photos = 'ok';
  try {
    await c.env.PHOTOS.get('health/assente');
  } catch {
    photos = 'error';
  }
  const active = migrated ? await countActive(c.env) : null;
  const ok = db === 'ok' && migrated && photos === 'ok';
  return json(
    {
      ok,
      environment: c.env.ENVIRONMENT,
      database: migrated ? db : db === 'ok' ? 'da migrare' : db,
      photos,
      login: authConfigured(c.env) ? 'configurato' : 'da configurare',
      gift: c.env.GIFT_PEPPER && c.env.GIFT_PEPPER.length >= 32 ? 'configurato' : 'da configurare',
      catalog: { version: STATIC.version, staticActive: STATIC.activeIds.length, active },
      // Chiunque può creare il proprio account; il diario di ognuno è privato.
      accounts: 'aperti',
    },
    { status: ok ? 200 : 503 },
  );
};

/**
 * Spazio delle foto. Ognuno vede il livello generale (per l'avviso) e i propri numeri; chi gestisce il ricettario
 * vede anche i totali del sito. Sono solo conteggi: da qui non esce nessuna foto e nessun nome.
 */
const storage = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const s = await storageStats(c.env);
  const mine = { ...(await userPhotoUsage(c.env, u.id)), limitBytes: userLimitBytes(c.env) };
  return json(isOwner(u) ? { ...s, mine } : { level: s.level, mine });
};

/** Pulizia sicura: toglie da KV i byte delle foto già eliminate e le prenotazioni mai completate. Non tocca foto vive. */
const cleanup = async (c: Ctx) => {
  await requireOwner(c.env, c.req);
  const stale = await dropStalePending(c.env);
  let removed = 0;
  for (let i = 0; i < 5; i++) {
    const n = await purgeTombstones(c.env, 8);
    removed += n;
    if (n < 8) break;
  }
  return json({ ok: true, removed, stale, storage: await storageStats(c.env) });
};

const auditLog = async (c: Ctx) => {
  await requireOwner(c.env, c.req);
  const res = await c.env.DB.prepare(
    `SELECT a.at, a.action, a.detail, coalesce(u.display_name, u.name) AS who FROM audit_log a
       LEFT JOIN users u ON u.id = a.actor ORDER BY a.id DESC LIMIT 100`,
  ).all();
  return json(res.results);
};

export const adminRoutes: Route[] = [
  ['GET', '/api/health', health],
  ['GET', '/api/storage', storage],
  ['POST', '/api/admin/storage/cleanup', cleanup],
  ['GET', '/api/admin/audit', auditLog],
];
