/**
 * Autorizzazioni. D1 non ha Row Level Security: questa è l'unica fonte di verità sui permessi, e gira solo nel Worker.
 * Il browser non decide nulla: ruolo e identità si leggono dalla sessione a ogni richiesta.
 *
 * Matrice (docs/M09_ARCHITECTURE.md §Permessi):
 *   anonimo       catalogo, impostazioni pubbliche, stato del regalo
 *   autenticato   + proprio profilo, accettare un invito, riscattare il regalo, cancellare il proprio account
 *   member        + diario (legge tutto, scrive il suo), foto, voti, raccolte, proposte, elenco membri
 *   collaborator  + corregge ed elimina voci, voti e foto di tutti
 *   owner         + catalogo, impostazioni, accessi e inviti, proposte, decisioni, backup, spazio, codice regalo
 *   Seppia        + le ricette personali: bozze, racconto originale, riscrittura, pubblicazione (worker/routes/seppia.ts)
 *
 * «Seppia» non è un ruolo e non è un indirizzo email: è la persona che ha riscattato il codice regalo
 * (`gift_codes.redeemed_by`, scritto una volta sola dal server). Essere proprietario non basta, e nessun dato del
 * browser può farlo credere. Prima del riscatto nessuno è Seppia. Se dopo un recupero dell'accesso Google il profilo
 * viene ricollegato (`npm run account:relink`), l'identificativo del profilo resta lo stesso e Seppia resta Seppia.
 */
import type { Env } from '../env';
import { HttpError } from './http';
import { currentUser, type Role, type SessionUser } from './session';

export type Member = SessionUser & { role: Role };

export async function requireUser(env: Env, req: Request): Promise<SessionUser> {
  const u = await currentUser(env, req);
  if (!u) throw new HttpError('auth', 'Accesso richiesto.');
  return u;
}

export async function requireMember(env: Env, req: Request): Promise<Member> {
  const u = await requireUser(env, req);
  if (!u.role) throw new HttpError('forbidden', 'Questo account non è invitato.');
  return u as Member;
}

export const isEditor = (u: SessionUser) => u.role === 'collaborator' || u.role === 'owner';
export const isOwner = (u: SessionUser) => u.role === 'owner';

export async function requireOwner(env: Env, req: Request): Promise<Member> {
  const u = await requireMember(env, req);
  if (!isOwner(u)) throw new HttpError('forbidden', 'Solo il proprietario può farlo.');
  return u;
}

/** L'identificativo del profilo che ha riscattato il regalo, o null se il regalo non è ancora stato scartato. */
export async function seppiaUserId(env: Env): Promise<string | null> {
  const row = await env.DB.prepare('SELECT redeemed_by FROM gift_codes WHERE redeemed_at IS NOT NULL AND redeemed_by IS NOT NULL').first<{ redeemed_by: string }>();
  return row?.redeemed_by ?? null;
}

export const isSeppia = async (env: Env, u: SessionUser | null): Promise<boolean> => !!u && (await seppiaUserId(env)) === u.id;

/** Unico controllo per tutto ciò che riguarda le ricette personali: vale per ogni rotta sotto /api/seppia. */
export async function requireSeppia(env: Env, req: Request): Promise<SessionUser> {
  const u = await requireUser(env, req);
  if (!(await isSeppia(env, u))) throw new HttpError('forbidden', 'Le ricette di Seppia le scrive solo Seppia.');
  return u;
}

export async function audit(env: Env, actor: string | null, action: string, detail: string | null = null): Promise<void> {
  await env.DB.prepare('INSERT INTO audit_log (at, actor, action, detail) VALUES (?1, ?2, ?3, ?4)')
    .bind(new Date().toISOString(), actor, action, detail?.slice(0, 300) ?? null)
    .run();
}
