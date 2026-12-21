/**
 * Amici, blocchi, ricerca di una persona, notifiche.
 *
 * PASTATA?! non è un social network: l'amicizia serve a una cosa sola, potersi invitare ai ricordi delle pastate
 * fatte insieme. Essere amici non mostra niente a nessuno: né diario, né foto, né raccolte, né altri amici.
 *
 * Le persone si indicano sempre con lo username; gli identificativi interni e le email non escono mai.
 * Non esiste un elenco degli account: si trova una persona solo conoscendo il suo username esatto.
 */
import { requireOnboarded, requireUser } from '../lib/authz';
import { HttpError, json, nowIso, readJson } from '../lib/http';
import { NOT_FOUND_PERSON, blockedSql, dropContributionsStmts, notifyStmt, pair, personCols, personOut, unnotifyStmt, userByUsername, visiblePerson, type PersonRow } from '../lib/people';
import { purgeTombstones } from '../lib/photos';
import { hitOrThrow } from '../lib/rate';
import type { Ctx, Route } from '../lib/router';
import { NotificationsReadBody, UsernameBody, parse } from '../lib/validate';
import type { Env } from '../env';

/** Richieste in attesa che un account può avere in uscita: oltre, deve aspettare risposte o annullarne qualcuna. */
const MAX_PENDING_SENT = 50;
const MAX_FRIENDS = 500;

type Relation = 'self' | 'none' | 'friends' | 'sent' | 'received' | 'blocked';

async function relationWith(env: Env, me: string, other: string): Promise<Relation> {
  if (me === other) return 'self';
  const [a, b] = pair(me, other);
  const row = await env.DB.prepare(
    `SELECT (SELECT count(*) FROM user_blocks WHERE blocker_id = ?3 AND blocked_id = ?4) AS blocked,
            (SELECT status FROM friendships WHERE user_a = ?1 AND user_b = ?2) AS status,
            (SELECT requested_by FROM friendships WHERE user_a = ?1 AND user_b = ?2) AS requested_by`,
  )
    .bind(a, b, me, other)
    .first<{ blocked: number; status: string | null; requested_by: string | null }>();
  if (row?.blocked) return 'blocked';
  if (row?.status === 'accepted') return 'friends';
  if (row?.status === 'pending') return row.requested_by === me ? 'sent' : 'received';
  return 'none';
}

/** I miei amici, le richieste nei due versi, le persone che ho bloccato. */
const overview = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const [f, b] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT f.status, f.requested_by, ${personCols('x')} FROM friendships f
         JOIN users x ON x.id = CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END
        WHERE (f.user_a = ?1 OR f.user_b = ?1) AND x.username IS NOT NULL
        ORDER BY lower(coalesce(x.display_name, x.name, x.username))`,
    ).bind(u.id),
    // Chi a sua volta mi ha bloccato non compare: per me quell'account non esiste, e da qui non ne leggo il profilo.
    c.env.DB.prepare(
      `SELECT ${personCols('x')} FROM user_blocks k JOIN users x ON x.id = k.blocked_id
        WHERE k.blocker_id = ?1 AND x.username IS NOT NULL AND NOT EXISTS (SELECT 1 FROM user_blocks r WHERE r.blocker_id = x.id AND r.blocked_id = ?1)
        ORDER BY k.created_at DESC`,
    ).bind(u.id),
  ]);
  const rows = (f?.results ?? []) as Array<PersonRow & { status: string; requested_by: string }>;
  return json({
    friends: rows.filter((r) => r.status === 'accepted').map(personOut),
    received: rows.filter((r) => r.status === 'pending' && r.requested_by !== u.id).map(personOut),
    sent: rows.filter((r) => r.status === 'pending' && r.requested_by === u.id).map(personOut),
    blocked: ((b?.results ?? []) as PersonRow[]).map(personOut),
  });
};

/**
 * Ogni rotta che dice qualcosa di una persona a partire dal suo username conta come una ricerca: altrimenti il limite
 * delle ricerche si aggirerebbe chiedendo «esiste?» a un'altra porta. Rifiutare, togliere e sbloccare non dicono
 * niente (rispondono sempre allo stesso modo) e restano sempre possibili.
 */
const lookup = (c: Ctx, me: string) => hitOrThrow(c.env, me, 'search', 'Hai fatto tantissime ricerche oggi. Riprova domani.');

/** Scheda minima di una persona, cercata con lo username esatto. Ricerche limitate: niente raccolta di account. */
const person = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  await lookup(c, u.id);
  const p = await visiblePerson(c.env, u.id, c.params.username!);
  return json({ ...personOut(p), relation: await relationWith(c.env, u.id, p.id) });
};

/**
 * Chiede l'amicizia. Una riga per coppia: chiedere due volte non crea doppioni; se l'altra persona l'aveva già
 * chiesta a me, le due richieste incrociate diventano amicizia. Tutto in un'unica istruzione, anche in simultanea.
 */
const requestFriend = async (c: Ctx) => {
  const u = await requireOnboarded(c.env, c.req);
  const { username } = parse(UsernameBody, await readJson(c.req));
  await lookup(c, u.id);
  const p = await visiblePerson(c.env, u.id, username);
  if (p.id === u.id) throw new HttpError('invalid', 'Con te stesso sei già in ottimi rapporti.');
  const before = await relationWith(c.env, u.id, p.id);
  if (before === 'blocked') throw new HttpError('conflict', 'Hai bloccato questa persona: sbloccala, se vuoi chiederle l’amicizia.');
  if (before === 'friends' || before === 'sent') return json({ relation: before });
  let counts: { sent: number; friends: number } | null = null;
  if (before === 'none' || before === 'received') {
    counts = await c.env.DB.prepare(
      `SELECT (SELECT count(*) FROM friendships WHERE requested_by = ?1 AND status = 'pending') AS sent,
              (SELECT count(*) FROM friendships WHERE (user_a = ?1 OR user_b = ?1) AND status = 'accepted') AS friends`,
    )
      .bind(u.id)
      .first<{ sent: number; friends: number }>();
    if ((counts?.friends ?? 0) >= MAX_FRIENDS) throw new HttpError('quota', 'Hai raggiunto il numero massimo di amici.');
  }
  if (before === 'none') {
    if ((counts?.sent ?? 0) >= MAX_PENDING_SENT) throw new HttpError('quota', 'Hai già molte richieste in attesa: aspetta qualche risposta o annullane qualcuna.');
    await hitOrThrow(c.env, u.id, 'friend_request', 'Hai mandato tantissime richieste oggi. Riprova domani.');
  }
  const [a, b] = pair(u.id, p.id);
  const now = nowIso();
  await c.env.DB.prepare(
    `INSERT INTO friendships (user_a, user_b, status, requested_by, created_at)
     SELECT ?1, ?2, 'pending', ?3, ?4 WHERE NOT ${blockedSql('?1', '?2')}
     ON CONFLICT (user_a, user_b) DO UPDATE SET status = 'accepted', responded_at = excluded.created_at
       WHERE friendships.status = 'pending' AND friendships.requested_by <> excluded.requested_by`,
  )
    .bind(a, b, u.id, now)
    .run();
  const after = await relationWith(c.env, u.id, p.id);
  // Se nel frattempo l'altra persona mi ha bloccato, la risposta resta «nessuno»: il blocco non si rivela.
  if (after === 'none') throw new HttpError('not_found', NOT_FOUND_PERSON);
  if (after === 'sent' && before === 'none') await notifyStmt(c.env, p.id, 'friend_request', u.id, null, now).run();
  if (after === 'friends') {
    await c.env.DB.batch([notifyStmt(c.env, p.id, 'friend_accepted', u.id, null, now), unnotifyStmt(c.env, u.id, 'friend_request', p.id, null)]);
  }
  return json({ relation: after });
};

/** Accetto la richiesta che mi ha fatto questa persona. */
const acceptFriend = async (c: Ctx) => {
  const u = await requireOnboarded(c.env, c.req);
  await lookup(c, u.id);
  // Una risposta sola se la persona non esiste, mi ha bloccato o non mi ha chiesto niente: «la richiesta non c'è».
  const gone = new HttpError('not_found', 'Questa richiesta non c’è più.');
  const p = await userByUsername(c.env, c.params.username!);
  if (!p || p.id === u.id) throw gone;
  const [a, b] = pair(u.id, p.id);
  const now = nowIso();
  const res = await c.env.DB.prepare(
    `UPDATE friendships SET status = 'accepted', responded_at = ?4
      WHERE user_a = ?1 AND user_b = ?2 AND status = 'pending' AND requested_by = ?3 AND NOT ${blockedSql('?1', '?2')}
        AND (SELECT count(*) FROM friendships WHERE (user_a = ?5 OR user_b = ?5) AND status = 'accepted') < ?6`,
  )
    .bind(a, b, p.id, now, u.id, MAX_FRIENDS)
    .run();
  if (!res.meta.changes) throw gone;
  await c.env.DB.batch([notifyStmt(c.env, p.id, 'friend_accepted', u.id, null, now), unnotifyStmt(c.env, u.id, 'friend_request', p.id, null)]);
  return json({ ok: true });
};

/** Rifiuto la richiesta ricevuta, oppure annullo quella che ho mandato io. Ripetibile senza errori. */
const dropRequest = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const p = await userByUsername(c.env, c.params.username!);
  if (!p || p.id === u.id) return json({ ok: true });
  const [a, b] = pair(u.id, p.id);
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM friendships WHERE user_a = ?1 AND user_b = ?2 AND status = 'pending'`).bind(a, b),
    unnotifyStmt(c.env, u.id, 'friend_request', p.id, null),
    unnotifyStmt(c.env, p.id, 'friend_request', u.id, null),
  ]);
  return json({ ok: true });
};

/** Gli inviti a ricordi ancora senza risposta tra due persone, in entrambi i versi. */
const pendingInvitesBetween = (x: string, y: string) =>
  `status = 'invited' AND ((user_id = ${y} AND entry_id IN (SELECT id FROM diary_entries WHERE owner_id = ${x})) OR (user_id = ${x} AND entry_id IN (SELECT id FROM diary_entries WHERE owner_id = ${y})))`;

/**
 * Fine dell'amicizia. Gli inviti a ricordi non ancora accettati tra i due si annullano; i ricordi che uno dei due ha
 * già accettato restano condivisi finché quella persona non esce o non viene tolta (per chiudere tutto subito c'è il blocco).
 */
const removeFriend = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const p = await userByUsername(c.env, c.params.username!);
  if (!p || p.id === u.id) return json({ ok: true });
  const [a, b] = pair(u.id, p.id);
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM friendships WHERE user_a = ?1 AND user_b = ?2`).bind(a, b),
    c.env.DB.prepare(`DELETE FROM memory_participants WHERE ${pendingInvitesBetween('?1', '?2')}`).bind(u.id, p.id),
    c.env.DB.prepare(`DELETE FROM notifications WHERE kind IN ('friend_request', 'friend_accepted', 'memory_invite') AND ((user_id = ?1 AND actor_id = ?2) OR (user_id = ?2 AND actor_id = ?1))`).bind(u.id, p.id),
  ]);
  return json({ ok: true });
};

/**
 * Blocco: tra i due spariscono amicizia, richieste, inviti e ricordi condivisi (in entrambi i versi, con ciò che
 * ciascuno aveva aggiunto ai ricordi dell'altro) e non si possono più cercare, chiedere l'amicizia o invitare.
 * La persona bloccata non riceve alcun avviso: per lei è come se l'altro account non esistesse.
 */
const block = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  // Contato: chi blocca qualcuno ne vede poi il nome nell'elenco dei bloccati, e non deve diventare un modo per cercare account.
  await hitOrThrow(c.env, u.id, 'block', 'Hai bloccato tantissime persone oggi. Riprova domani.');
  const p = await userByUsername(c.env, c.params.username!);
  // Stessa risposta se lo username non esiste: bloccare non serve a scoprire chi è iscritto (o chi mi ha bloccato).
  if (!p) return json({ ok: true });
  if (p.id === u.id) throw new HttpError('invalid', 'Non puoi bloccare te stesso.');
  const [a, b] = pair(u.id, p.id);
  const between = (x: string, y: string) => `user_id = ${y} AND entry_id IN (SELECT id FROM diary_entries WHERE owner_id = ${x})`;
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING').bind(u.id, p.id, nowIso()),
    c.env.DB.prepare('DELETE FROM friendships WHERE user_a = ?1 AND user_b = ?2').bind(a, b),
    c.env.DB.prepare(`DELETE FROM memory_participants WHERE (${between('?1', '?2')}) OR (${between('?2', '?1')})`).bind(u.id, p.id),
    ...dropContributionsStmts(c.env, p.id, { ownerId: u.id }),
    ...dropContributionsStmts(c.env, u.id, { ownerId: p.id }),
    c.env.DB.prepare('DELETE FROM notifications WHERE (user_id = ?1 AND actor_id = ?2) OR (user_id = ?2 AND actor_id = ?1)').bind(u.id, p.id),
  ]);
  c.waitUntil(purgeTombstones(c.env));
  return json({ ok: true });
};

const unblock = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const p = await userByUsername(c.env, c.params.username!);
  if (p) await c.env.DB.prepare('DELETE FROM user_blocks WHERE blocker_id = ?1 AND blocked_id = ?2').bind(u.id, p.id).run();
  return json({ ok: true });
};

/* ---------- Notifiche interne ---------- */

interface NotificationRow extends PersonRow {
  nid: number;
  kind: string;
  created_at: string;
  read_at: string | null;
  entry_id: string | null;
  reachable: number;
}

/** Gli ultimi avvisi. Il ricordo collegato esce solo se posso ancora aprirlo (o se è un invito ancora in attesa). */
const listNotifications = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const res = await c.env.DB.prepare(
    `SELECT n.id AS nid, n.kind, n.created_at, n.read_at, n.entry_id, ${personCols('x')},
            CASE WHEN n.entry_id IS NULL THEN 0
                 WHEN EXISTS (SELECT 1 FROM diary_entries e WHERE e.id = n.entry_id AND (e.owner_id = ?1
                      OR EXISTS (SELECT 1 FROM memory_participants p WHERE p.entry_id = e.id AND p.user_id = ?1 AND p.status IN ('accepted', 'invited')))) THEN 1
                 ELSE 0 END AS reachable
       FROM notifications n JOIN users x ON x.id = n.actor_id
      WHERE n.user_id = ?1 ORDER BY n.created_at DESC, n.id DESC LIMIT 50`,
  )
    .bind(u.id)
    .all<NotificationRow>();
  // Gli avvisi vecchi di sei mesi non servono più a nessuno.
  c.waitUntil(c.env.DB.prepare('DELETE FROM notifications WHERE user_id = ?1 AND created_at < ?2').bind(u.id, new Date(Date.now() - 180 * 86_400_000).toISOString()).run());
  return json(
    res.results.map((n) => ({
      id: String(n.nid),
      kind: n.kind,
      at: n.created_at,
      read: n.read_at !== null,
      from: n.username ? personOut(n) : null,
      entryId: n.reachable ? n.entry_id : null,
    })),
  );
};

const markRead = async (c: Ctx) => {
  const u = await requireUser(c.env, c.req);
  const { ids } = parse(NotificationsReadBody, await readJson(c.req));
  const now = nowIso();
  if (ids?.length) {
    await c.env.DB.prepare(`UPDATE notifications SET read_at = ?2 WHERE user_id = ?1 AND read_at IS NULL AND id IN (${ids.map((_, i) => `?${i + 3}`).join(', ')})`)
      .bind(u.id, now, ...ids.map(Number))
      .run();
  } else if (!ids) {
    await c.env.DB.prepare('UPDATE notifications SET read_at = ?2 WHERE user_id = ?1 AND read_at IS NULL').bind(u.id, now).run();
  }
  return json({ ok: true });
};

export const socialRoutes: Route[] = [
  ['GET', '/api/friends', overview],
  ['POST', '/api/friends/requests', requestFriend],
  ['POST', '/api/friends/requests/:username', acceptFriend],
  ['DELETE', '/api/friends/requests/:username', dropRequest],
  ['DELETE', '/api/friends/:username', removeFriend],
  ['GET', '/api/people/:username', person],
  ['PUT', '/api/blocks/:username', block],
  ['DELETE', '/api/blocks/:username', unblock],
  ['GET', '/api/notifications', listNotifications],
  ['POST', '/api/notifications/read', markRead],
];
