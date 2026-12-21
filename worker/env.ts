/** Risorse e configurazione del Worker (wrangler.jsonc + segreti). */
export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  PHOTOS: KVNamespace;
  /** 'local' | 'preview' | 'production' */
  ENVIRONMENT: string;
  /** Origini ammesse, separate da virgola (es. https://www.pastata.it). Vuoto: solo sviluppo locale e prova. */
  APP_ORIGINS?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Firma del cookie temporaneo del login (state, nonce, PKCE). */
  SESSION_SECRET?: string;
  /** Chiave HMAC dei codici regalo: diversa per ogni ambiente. */
  GIFT_PEPPER?: string;
  /** Solo locale e prova: provider OIDC finto per i test. In produzione è vietato (il Worker rifiuta l'accesso). */
  OIDC_TEST_ISSUER?: string;
  /** Solo test: soglia di blocco delle foto in byte (default 900 MB). Ignorata in produzione. */
  PHOTO_LIMIT_BYTES?: string;
  /** Spazio foto di ogni account, in byte (default 40 MB). Mai oltre la soglia generale. */
  PHOTO_USER_LIMIT_BYTES?: string;
  /**
   * Workers AI (M10): presente solo negli ambienti dove è dichiarato in wrangler.jsonc (prova e produzione).
   * In locale, nei test e nella CI non c'è: la riscrittura usa il ripiego senza AI e nessuno consuma nulla.
   */
  AI?: AiBinding;
  /** 'off' spegne la riscrittura con l'AI lasciando acceso tutto il resto (worker/lib/ai.ts). */
  AI_REWRITE?: string;
  /** Modello da usare al posto di quello predefinito (worker/lib/ai.ts). */
  AI_MODEL?: string;
  /** Quante riscritture con l'AI al giorno, al massimo. */
  AI_DAILY_REQUESTS?: string;
  /** Tetto giornaliero di consumo stimato (Neurons), sotto la soglia gratuita di Cloudflare. */
  AI_DAILY_NEURONS?: string;
}

/** La sola parte del binding di Workers AI che usiamo. */
export interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export const isProduction = (env: Env) => env.ENVIRONMENT === 'production';
