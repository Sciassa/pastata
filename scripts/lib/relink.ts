/**
 * Ricollegare una persona al suo profilo se Google le assegnasse un identificativo diverso.
 *
 * Il sito riconosce le persone dal «sub» di Google, che per un account Google è sempre lo stesso anche cambiando
 * credenziali OAuth (Google dichiara un solo tipo di identificativo, «public»: uguale per tutte le applicazioni).
 * Questa è la rete di sicurezza per il caso in cui non fosse così: la persona entra, il sito non la riconosce e
 * le crea un profilo nuovo e vuoto, mentre diario, foto, preferiti e ruolo restano legati al profilo di prima.
 * Qui NON si spostano dati: si sposta l'identificativo nuovo sul profilo di prima e si toglie il doppione vuoto.
 */
export interface Candidate {
  id: string;
  google_sub: string;
  email: string;
  created_at: string;
  last_login_at: string;
  role: string | null;
  /** Quante cose sono legate a questo profilo (preferiti, pastate, foto, voti, proposte). */
  data: number;
}

const lit = (s: string): string => `'${s.replace(/'/g, "''")}'`;

export const candidatesSql = (email: string): string => `SELECT u.id, u.google_sub, u.email, u.created_at, u.last_login_at, m.role,
  (SELECT count(*) FROM collections c WHERE c.user_id = u.id) + (SELECT count(*) FROM diary_entries d WHERE d.created_by = u.id)
  + (SELECT count(*) FROM diary_photos p WHERE p.created_by = u.id) + (SELECT count(*) FROM diary_ratings r WHERE r.created_by = u.id)
  + (SELECT count(*) FROM recipe_proposals rp WHERE rp.created_by = u.id)
  + (SELECT count(*) FROM diary_entries d2 WHERE d2.owner_id = u.id AND d2.created_by IS NOT u.id)
  + (SELECT count(*) FROM friendships f WHERE f.user_a = u.id OR f.user_b = u.id)
  + (SELECT count(*) FROM memory_participants mp WHERE mp.user_id = u.id)
  + (SELECT count(*) FROM user_state us WHERE us.user_id = u.id) AS data
  FROM users u LEFT JOIN members m ON m.user_id = u.id WHERE u.email = ${lit(email.trim().toLowerCase())} ORDER BY u.created_at`;

export type RelinkPlan = { ok: true; old: Candidate; fresh: Candidate } | { ok: false; reason: string };

/** Si procede solo nel caso inequivocabile: un profilo con la sua storia e un doppione vuoto, più recente, stessa email. */
export function planRelink(rows: Candidate[]): RelinkPlan {
  if (rows.length === 0) return { ok: false, reason: 'Nessun profilo con questa email: la persona non è mai entrata, oppure l’indirizzo è un altro.' };
  if (rows.length === 1)
    return { ok: false, reason: 'C’è un solo profilo con questa email: non c’è nulla da ricollegare. Se la persona non è ancora entrata con le credenziali nuove, falle fare un accesso e riprova.' };
  if (rows.length > 2) return { ok: false, reason: `Ci sono ${rows.length} profili con questa email: caso non previsto, non tocco nulla (vedi docs/GOOGLE_OAUTH_RECOVERY.md).` };
  const used = (r: Candidate) => r.role !== null || Number(r.data) > 0;
  const [first, second] = rows as [Candidate, Candidate];
  if (used(first) && used(second)) return { ok: false, reason: 'Entrambi i profili hanno un ruolo o dei contenuti: non posso sapere quale tenere, non tocco nulla.' };
  if (!used(first) && !used(second)) return { ok: false, reason: 'Nessuno dei due profili ha ruolo o contenuti: non c’è nulla da preservare. Basta un invito dal pannello.' };
  if (!used(first)) return { ok: false, reason: 'Il profilo vuoto è il più vecchio dei due: non è il caso previsto (credenziali cambiate), non tocco nulla.' };
  return { ok: true, old: first, fresh: second };
}

/**
 * Le istruzioni, ciascuna valida da sola (se una non passa le altre non fanno danni e si può rilanciare):
 * chiude gli accessi dei due profili, toglie il doppione solo se è davvero vuoto, sposta l'identificativo.
 */
export const relinkSql = (old: Candidate, fresh: Candidate, now: string): string[] => [
  `DELETE FROM sessions WHERE user_id IN (${lit(old.id)}, ${lit(fresh.id)})`,
  `DELETE FROM users WHERE id = ${lit(fresh.id)} AND google_sub = ${lit(fresh.google_sub)} AND NOT EXISTS (SELECT 1 FROM members WHERE user_id = ${lit(fresh.id)})`,
  `UPDATE users SET google_sub = ${lit(fresh.google_sub)} WHERE id = ${lit(old.id)} AND google_sub = ${lit(old.google_sub)} AND NOT EXISTS (SELECT 1 FROM users WHERE google_sub = ${lit(fresh.google_sub)})`,
  `INSERT INTO audit_log (at, actor, action, detail) VALUES (${lit(now)}, NULL, 'account.relink.cli', ${lit(old.id)})`,
];
