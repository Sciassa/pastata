/**
 * Workers AI per la riscrittura del procedimento (M10). Tutta la configurazione sta qui.
 *
 * - Il modello si cambia con la variabile AI_MODEL (wrangler.jsonc), senza toccare il codice.
 * - AI_REWRITE = "off" spegne l'AI e lascia acceso il resto del sito: l'editor usa il ripiego senza AI.
 * - Dove il binding non è dichiarato (locale, test, CI) l'AI risulta semplicemente assente.
 * - Si resta nel piano gratuito (10.000 Neurons al giorno): oltre il nostro tetto, più basso, non si chiama nemmeno.
 *   Se Cloudflare risponde che la quota è finita, la chiamata fallisce: non c'è nulla che possa essere fatturato.
 * - Del testo di Seppia non si scrive nulla nei log: si contano solo richieste, token e consumo stimato.
 * - Se il modello rifiuta lo schema JSON della risposta, l'unico secondo tentativo parte senza schema (callModel).
 *
 * Dati dei modelli verificati sui documenti ufficiali il 19.12.2026 (docs/M10_AI_REWRITE.md).
 */
import { OUTPUT_JSON_SCHEMA, REWRITE_LIMITS, buildMessages, parseModelOutput, type ModelOutput, type RewriteInput } from '../../src/domain/rewrite';
import type { Env } from '../env';

interface ModelInfo {
  /** Forma della richiesta: 'chat' (stile Chat Completions) o 'legacy' (modelli Llama più vecchi). */
  shape: 'chat' | 'legacy';
  /** Neurons per milione di token in ingresso e in uscita, dal listino ufficiale. */
  neuronsIn: number;
  neuronsOut: number;
  /** Il modello «ragiona» per conto suo se non glielo si vieta: va spento, altrimenti consuma token inutili. */
  thinkingOff?: boolean;
}

export const AI_MODELS: Record<string, ModelInfo> = {
  '@cf/google/gemma-4-26b-a4b-it': { shape: 'chat', neuronsIn: 9091, neuronsOut: 27273, thinkingOff: true },
  '@cf/zai-org/glm-4.7-flash': { shape: 'chat', neuronsIn: 5500, neuronsOut: 36400, thinkingOff: true },
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast': { shape: 'legacy', neuronsIn: 26668, neuronsOut: 204805 },
};

export const AI_DEFAULTS = {
  model: '@cf/google/gemma-4-26b-a4b-it',
  /** Riscritture con l'AI al giorno. Una ricetta ne usa una, due se si riprova. */
  dailyRequests: 60,
  /** Consumo stimato oltre il quale ci si ferma per oggi: sotto i 10.000 Neurons gratuiti. */
  dailyNeurons: 8000,
  /** Tempo minimo fra due richieste (doppio tocco sul pulsante). */
  minIntervalMs: 3000,
  /** Oltre questo tempo si rinuncia e si passa al ripiego. */
  timeoutMs: 25_000,
  /** Per quanto una richiesta in corso blocca le altre, se non finisce in modo pulito. */
  busyMs: 40_000,
  /** Un solo secondo tentativo automatico, e solo se la risposta non era leggibile. */
  autoRetries: 1,
  temperature: 0.2,
} as const;

const int = (v: string | undefined, fallback: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : fallback;
};

export interface AiConfig {
  enabled: boolean;
  /** Perché non è attiva: 'off' (spenta da configurazione) o 'missing' (binding non dichiarato in questo ambiente). */
  reason: 'off' | 'missing' | null;
  model: string;
  info: ModelInfo | null;
  dailyRequests: number;
  dailyNeurons: number;
}

export function aiConfig(env: Env): AiConfig {
  const model = env.AI_MODEL?.trim() || AI_DEFAULTS.model;
  const off = (env.AI_REWRITE ?? '').trim().toLowerCase() === 'off';
  return {
    enabled: !!env.AI && !off,
    reason: off ? 'off' : env.AI ? null : 'missing',
    model,
    info: AI_MODELS[model] ?? null,
    dailyRequests: int(env.AI_DAILY_REQUESTS, AI_DEFAULTS.dailyRequests, 500),
    dailyNeurons: int(env.AI_DAILY_NEURONS, AI_DEFAULTS.dailyNeurons, 10_000),
  };
}

/** Consumo stimato di una chiamata. Per un modello fuori elenco non si inventa un numero: null. */
export function estimateNeurons(info: ModelInfo | null, promptTokens: number, completionTokens: number): number | null {
  if (!info) return null;
  return (promptTokens * info.neuronsIn + completionTokens * info.neuronsOut) / 1_000_000;
}

export type AiFailure = 'quota' | 'busy' | 'model' | 'timeout' | 'unreadable' | 'error';

export interface AiCall {
  output: ModelOutput | null;
  failure: AiFailure | null;
  promptTokens: number;
  completionTokens: number;
  attempts: number;
}

/** Classifica un errore di Workers AI dai codici documentati, senza conservarne il testo. */
export function classifyAiError(e: unknown): AiFailure {
  const msg = e instanceof Error ? e.message : String(e);
  if (/\b3036\b|daily free allocation|used up your daily/i.test(msg)) return 'quota';
  if (/\b3040\b|capacity|temporarily|overloaded|\b429\b/i.test(msg)) return 'busy';
  if (/\b5028\b|\b5035\b|\b410\b|deprecated|no such model|not found|not available on|\b403\b/i.test(msg)) return 'model';
  if (/timeout|timed out|aborted/i.test(msg)) return 'timeout';
  return 'error';
}

function requestFor(cfg: AiConfig, input: RewriteInput): Record<string, unknown> {
  const messages = buildMessages(input);
  if (cfg.info?.shape === 'legacy')
    return { messages, temperature: AI_DEFAULTS.temperature, max_tokens: REWRITE_LIMITS.maxOutputTokens, response_format: { type: 'json_schema', json_schema: OUTPUT_JSON_SCHEMA } };
  return {
    messages,
    temperature: AI_DEFAULTS.temperature,
    max_completion_tokens: REWRITE_LIMITS.maxOutputTokens,
    response_format: { type: 'json_schema', json_schema: { name: 'riscrittura', schema: OUTPUT_JSON_SCHEMA, strict: true } },
    ...(cfg.info?.thinkingOff ? { chat_template_kwargs: { enable_thinking: false } } : {}),
  };
}

/** Le due forme di risposta documentate: Chat Completions (`choices`) e quella dei modelli più vecchi (`response`). */
function contentOf(res: unknown): { content: unknown; prompt: number; completion: number } {
  const r = (res ?? {}) as { choices?: Array<{ message?: { content?: unknown } }>; response?: unknown; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } };
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
  return { content: r.choices?.[0]?.message?.content ?? r.response ?? null, prompt: n(r.usage?.prompt_tokens), completion: n(r.usage?.completion_tokens) };
}

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });

/**
 * Chiama il modello. Il modello riceve solo titolo, formato, porzioni, ingredienti, tempi dichiarati e il racconto:
 * niente email, identità, sessioni, foto o diario. Non ha strumenti, non vede il database e non scrive nulla: la sua
 * risposta è solo un testo che il chiamante verifica (src/domain/rewrite/check.ts) prima di mostrarlo.
 */
export async function callModel(env: Env, cfg: AiConfig, input: RewriteInput, timeoutMs: number = AI_DEFAULTS.timeoutMs): Promise<AiCall> {
  const out: AiCall = { output: null, failure: null, promptTokens: 0, completionTokens: 0, attempts: 0 };
  if (!env.AI) return { ...out, failure: 'model' };
  let request = requestFor(cfg, input);
  for (let attempt = 0; attempt <= AI_DEFAULTS.autoRetries; attempt++) {
    out.attempts++;
    try {
      const res = contentOf(await withTimeout(env.AI.run(cfg.model, request), timeoutMs));
      out.promptTokens += res.prompt;
      out.completionTokens += res.completion;
      out.output = parseModelOutput(res.content);
      out.failure = out.output ? null : 'unreadable';
      if (out.output) return out;
    } catch (e) {
      out.failure = classifyAiError(e);
      // Quota finita, modello non disponibile, occupato, tempo scaduto: riprovare subito non serve.
      if (out.failure !== 'error' || !('response_format' in request)) return out;
      // Qualunque altro errore può essere il formato della risposta che il modello non accetta o non riesce a
      // rispettare («JSON Mode couldn't be met»): l'unico altro tentativo si fa senza schema. I messaggi chiedono già
      // solo JSON, e la risposta passa comunque dagli stessi controlli.
      const { response_format: _dropped, ...plain } = request;
      request = plain;
    }
  }
  return out;
}
