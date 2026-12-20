import { audit, requireMember, requireOwner } from '../lib/authz';
import { HttpError, UUID_RE, json, nowIso, readJson } from '../lib/http';
import type { Ctx, Route } from '../lib/router';
import { InviteBody, ProposalBody, ProposalReviewBody, RoleSchema, parse } from '../lib/validate';
import { z } from 'zod';

const LAST_OWNER = 'Serve almeno un owner: nomina prima un altro owner.';

const listMembers = async (c: Ctx) => {
  await requireMember(c.env, c.req);
  const res = await c.env.DB.prepare('SELECT user_id, email, display_name, role, created_at FROM members ORDER BY created_at').all<{ user_id: string; email: string; display_name: string | null; role: string; created_at: string }>();
  return json(res.results.map((m) => ({ userId: m.user_id, email: m.email, displayName: m.display_name, role: m.role, createdAt: m.created_at })));
};

const setRole = async (c: Ctx) => {
  const u = await requireOwner(c.env, c.req);
  const id = c.params.id!;
  if (!UUID_RE.test(id)) throw new HttpError('invalid', 'Persona non valida.');
  const { role } = parse(z.object({ role: RoleSchema }), await readJson(c.req));
  try {
    const res = await c.env.DB.prepare('UPDATE members SET role = ?2 WHERE user_id = ?1').bind(id, role).run();
    if (!res.meta.changes) throw new HttpError('not_found', 'Persona non trovata.');
  } catch (e) {
    if (e instanceof Error && /last_owner/.test(e.message)) throw new HttpError('invalid', LAST_OWNER);
    throw e;
  }
  await audit(c.env, u.id, 'member.role', `${id} → ${role}`);
  return json({ ok: true });
};

const removeMember = async (c: Ctx) => {
  const u = await requireOwner(c.env, c.req);
  const id = c.params.id!;
  if (!UUID_RE.test(id)) throw new HttpError('invalid', 'Persona non valida.');
  try {
    // Chi perde l'accesso esce subito anche dai dispositivi dove era entrato.
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM members WHERE user_id = ?1').bind(id),
      c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1 AND NOT EXISTS (SELECT 1 FROM members WHERE user_id = ?1)').bind(id),
    ]);
  } catch (e) {
    if (e instanceof Error && /last_owner/.test(e.message)) throw new HttpError('invalid', LAST_OWNER);
    throw e;
  }
  await audit(c.env, u.id, 'member.removed', id);
  return json({ ok: true });
};

const listInvites = async (c: Ctx) => {
  await requireOwner(c.env, c.req);
  const res = await c.env.DB.prepare('SELECT email, role, created_at, accepted_at FROM invites ORDER BY created_at').all<{ email: string; role: string; created_at: string; accepted_at: string | null }>();
  return json(res.results.map((i) => ({ email: i.email, role: i.role, createdAt: i.created_at, acceptedAt: i.accepted_at })));
};

const putInvite = async (c: Ctx) => {
  const u = await requireOwner(c.env, c.req);
  const b = parse(InviteBody, await readJson(c.req));
  await c.env.DB.prepare(
    `INSERT INTO invites (email, role, invited_by, created_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (email) DO UPDATE SET role = excluded.role, invited_by = excluded.invited_by, created_at = excluded.created_at,
       accepted_at = NULL, accepted_by = NULL`,
  )
    .bind(b.email, b.role, u.id, nowIso())
    .run();
  await audit(c.env, u.id, 'invite.created', b.role);
  return json({ ok: true });
};

const deleteInvite = async (c: Ctx) => {
  await requireOwner(c.env, c.req);
  await c.env.DB.prepare('DELETE FROM invites WHERE email = ?1').bind(c.params.email!.toLowerCase()).run();
  return json({ ok: true });
};

interface ProposalRow {
  id: string;
  created_at: string;
  created_by: string | null;
  title: string;
  source_url: string | null;
  note: string | null;
  status: string;
  owner_note: string | null;
}

/** Il proprietario vede tutte le proposte; gli altri membri solo le proprie. */
const listProposals = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const sql = 'SELECT id, created_at, created_by, title, source_url, note, status, owner_note FROM recipe_proposals';
  const res =
    u.role === 'owner'
      ? await c.env.DB.prepare(`${sql} ORDER BY created_at DESC LIMIT 500`).all<ProposalRow>()
      : await c.env.DB.prepare(`${sql} WHERE created_by = ?1 ORDER BY created_at DESC LIMIT 500`).bind(u.id).all<ProposalRow>();
  return json(res.results.map((p) => ({ id: p.id, createdAt: p.created_at, createdBy: p.created_by, title: p.title, sourceUrl: p.source_url, note: p.note, status: p.status, ownerNote: p.owner_note })));
};

const MAX_PENDING_PROPOSALS = 30;

const submitProposal = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const b = parse(ProposalBody, await readJson(c.req));
  const res = await c.env.DB.prepare(
    `INSERT INTO recipe_proposals (id, created_at, created_by, title, source_url, note, status)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'pending'
      WHERE (SELECT count(*) FROM recipe_proposals WHERE created_by = ?3 AND status = 'pending') < ?7`,
  )
    .bind(crypto.randomUUID(), nowIso(), u.id, b.title, b.sourceUrl, b.note, MAX_PENDING_PROPOSALS)
    .run();
  if (!res.meta.changes) throw new HttpError('quota', 'Hai già molte proposte in attesa: aspetta che vengano lette.');
  return json({ ok: true });
};

const reviewProposal = async (c: Ctx) => {
  const u = await requireOwner(c.env, c.req);
  const b = parse(ProposalReviewBody, await readJson(c.req));
  const res = await c.env.DB.prepare('UPDATE recipe_proposals SET status = ?2, owner_note = ?3, reviewed_by = ?4, reviewed_at = ?5 WHERE id = ?1')
    .bind(c.params.id!, b.status, b.ownerNote, u.id, nowIso())
    .run();
  if (!res.meta.changes) throw new HttpError('not_found', 'Proposta non trovata.');
  return json({ ok: true });
};

const deleteProposal = async (c: Ctx) => {
  const u = await requireMember(c.env, c.req);
  const res = await c.env.DB.prepare(`DELETE FROM recipe_proposals WHERE id = ?1 AND (?3 = 'owner' OR (created_by = ?2 AND status = 'pending'))`)
    .bind(c.params.id!, u.id, u.role)
    .run();
  if (!res.meta.changes) throw new HttpError('forbidden', 'Non puoi eliminare questa proposta.');
  return json({ ok: true });
};

export const peopleRoutes: Route[] = [
  ['GET', '/api/members', listMembers],
  ['PATCH', '/api/members/:id', setRole],
  ['DELETE', '/api/members/:id', removeMember],
  ['GET', '/api/invites', listInvites],
  ['PUT', '/api/invites', putInvite],
  ['DELETE', '/api/invites/:email', deleteInvite],
  ['GET', '/api/proposals', listProposals],
  ['POST', '/api/proposals', submitProposal],
  ['PATCH', '/api/proposals/:id', reviewProposal],
  ['DELETE', '/api/proposals/:id', deleteProposal],
];
