/**
 * Autorizzazioni. D1 non ha Row Level Security: questa è l'unica fonte di verità sui permessi, e gira solo nel Worker.
 * Il browser non decide nulla: identità e ruolo si leggono dalla sessione a ogni richiesta, mai dal corpo della richiesta.
 *
 * Due cose distinte, che non si mescolano mai:
 *
 * 1. DATI PERSONALI (profilo, diario, foto, raccolte, lista della spesa, amici, notifiche): appartengono all'account.
 *    Regola unica: nega, a meno che la risorsa sia tua o tu sia stato invitato a quel singolo ricordo e abbia accettato.
 *    Nessun ruolo allarga questa regola: chi gestisce il ricettario non legge i diari degli altri.
 *      anonimo       niente
 *      autenticato   i propri dati; i ricordi altrui solo se partecipante accettato (worker/routes/diary.ts)
 *
 * 2. RICETTARIO (members.role): catalogo, impostazioni, pannello.
 *      anonimo       catalogo, impostazioni pubbliche, stato del regalo
 *      autenticato   + proporre ricette, riscattare il regalo
 *      collaborator  + legge dedica e storia (sono del regalo)
 *      owner         + catalogo, impostazioni, ruoli e inviti, proposte, decisioni, numeri dello spazio, codice regalo
 *      Seppia        + le ricette personali: bozze, racconto originale, riscrittura, pubblicazione (worker/routes/seppia.ts)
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
/** Chi ha completato «Come ti chiamiamo in cucina?»: ha uno username con cui farsi trovare. */
export type Onboarded = SessionUser & { username: string };

export async function requireUser(env: Env, req: Request): Promise<SessionUser> {
  const u = await currentUser(env, req);
  if (!u) throw new HttpError('auth', 'Accesso richiesto.');
  return u;
}

/** Amici e ricordi condivisi passano dallo username: prima va scelto. */
export async function requireOnboarded(env: Env, req: Request): Promise<Onboarded> {
  const u = await requireUser(env, req);
  if (!u.username) throw new HttpError('forbidden', 'Prima scegli come farti chiamare in cucina.', { reason: 'onboarding' });
  return u as Onboarded;
}

/** Chi ha un ruolo nel ricettario (qualsiasi). Serve solo a leggere dedica e storia: mai dati personali. */
export async function requireStaff(env: Env, req: Request): Promise<Member> {
  const u = await requireUser(env, req);
  if (!u.role) throw new HttpError('forbidden', 'Riservato a chi gestisce il ricettario.');
  return u as Member;
}

export const isOwner = (u: SessionUser) => u.role === 'owner';

export async function requireOwner(env: Env, req: Request): Promise<Member> {
  const u = await requireUser(env, req);
  if (!isOwner(u)) throw new HttpError('forbidden', 'Solo chi gestisce il ricettario può farlo.');
  return u as Member;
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
