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
}

export const isProduction = (env: Env) => env.ENVIRONMENT === 'production';
