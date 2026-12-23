import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { ArrowLeft, ArrowRight, Check, CloudOff, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { useAuth } from '@/state/auth';
import { useCatalog } from '@/state/catalog';
import { useToast } from '@/state/toast';
import { ALLERGENS, CATEGORIES, CATEGORY_LABELS, CUISINES, PASTA_SHAPES } from '@/domain/constants';
import { ALLERGEN_LABEL, CUISINE_LABEL, PASTA_LABEL, TECHNIQUE_LABEL } from '@/domain/labels';
import { RATING_LABELS } from '@/domain/ratings';
import { HERO_LABEL, SAUCE_LABEL, suggestVisual } from '@/domain/illustration';
import { formatQuantity } from '@/domain/scaling';
import { FALLBACK_NOTICE } from '@/domain/rewrite/fallback';
import { MAX_ORIGINAL_TEXT, buildPersonal, emptyDraft, type DraftIngredient, type DraftStepInput, type PersonalDraft } from '@/domain/personal';
import { BackendError, type Backend, type RewritePaused, type RewriteReply, type SeppiaWork } from '@/lib/backend/types';
import { SignInButton } from '@/components/Gate';
import { ChipToggle, TagInput } from '@/components/Filters';
import { IllustrationFields, IngredientRows, RatingChoice, StepRows } from '@/components/RecipeFields';
import { RecipeVisual } from '@/components/RecipeVisual';
import { Mascot } from '@/components/Brand';
import { SeppiaDeleteSheet } from '@/components/SeppiaDelete';
import { Sheet } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { isGone, seppiaCopyKey } from '@/lib/seppia-copy';
import { usePageTitle } from '@/lib/usePageTitle';

const STEPS = ['La ricetta', 'Ingredienti', 'Procedimento', 'Tempi e voti', 'Da bere e disegno', 'Anteprima'] as const;
const WHERE_STEP = { base: 0, ingredienti: 1, procedimento: 2, valutazioni: 3, abbinamenti: 4, illustrazione: 4 } as const;
const MIN_TEXT = 20;

interface LocalCopy {
  rev: number;
  draft: PersonalDraft;
  text: string;
}
function readLocal(id: string): LocalCopy | null {
  try {
    const v = JSON.parse(localStorage.getItem(seppiaCopyKey(id)) ?? 'null') as LocalCopy | null;
    return v && typeof v.rev === 'number' && v.draft && typeof v.text === 'string' ? v : null;
  } catch {
    return null;
  }
}
function writeLocal(id: string, v: LocalCopy | null) {
  try {
    if (v) localStorage.setItem(seppiaCopyKey(id), JSON.stringify(v));
    else localStorage.removeItem(seppiaCopyKey(id));
  } catch {
    /* spazio esaurito: resta il salvataggio sul server */
  }
}

const PAUSED_TEXT: Record<RewritePaused, string> = {
  demo: 'Nella demo la riscrittura non è disponibile: questo è solo un riordino automatico di passaggi, maiuscole e punteggiatura.',
  off: 'Riscrittura non disponibile al momento. Puoi continuare a mano o riprovare più tardi.',
  limit: 'Hai raggiunto il limite di riscritture per oggi. Puoi continuare a mano o riprovare domani.',
  quota: 'Hai raggiunto il limite di riscritture per oggi. Puoi continuare a mano o riprovare domani.',
  busy: 'Riscrittura non disponibile al momento. Puoi continuare a mano o riprovare più tardi.',
  model: 'Riscrittura non disponibile al momento. Puoi continuare a mano o riprovare più tardi.',
  timeout: 'La riscrittura ha richiesto troppo tempo. Puoi continuare a mano o riprovare.',
  unreadable: 'La riscrittura non è affidabile. Puoi continuare a mano o riprovare.',
  error: 'Riscrittura non disponibile al momento. Puoi continuare a mano o riprovare più tardi.',
};

export default function SeppiaEditor() {
  const { id } = useParams();
  usePageTitle(id ? 'Modifica la ricetta' : 'Nuova ricetta', { noindex: true });
  const { status, can, backend } = useAuth();
  if (status === 'loading' || !backend) return <Loading label="Caricamento" />;
  if (!can('seppia'))
    return (
      <div className="page wrap page--narrow">
        <EmptyState
          title="Accesso riservato"
          pose="seppia"
          action={
            status === 'guest' ? (
              <SignInButton />
            ) : (
              <Link to="/le-ricette-di-seppia" className="btn btn--ink">
                Le ricette di Seppia
              </Link>
            )
          }
        >
          <p>Solo Seppia può aggiungere e modificare queste ricette.</p>
        </EmptyState>
      </div>
    );
  return <div className="page wrap page--narrow">{id ? <Loader key={id} id={id} backend={backend} /> : <Starter backend={backend} />}</div>;
}

/** «Scrivi una ricetta»: apre una bozza vuota (o riprende quella lasciata bianca) e passa all'editor. */
let starting: Promise<string> | null = null;
function Starter({ backend }: { backend: Backend }) {
  const [to, setTo] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    starting ??= (async () => {
      const blank = (await backend.seppia.list()).find((i) => i.state === 'draft' && !i.title.trim());
      return blank ? blank.id : (await backend.seppia.create(emptyDraft(), '')).id;
    })();
    starting.then(
      (newId) => alive && setTo(newId),
      () => alive && setFailed(true),
    );
    void starting.finally(() => {
      starting = null;
    });
    return () => {
      alive = false;
    };
  }, [backend]);
  if (to) return <Navigate to={`/le-ricette-di-seppia/${to}/modifica`} replace />;
  if (failed)
    return (
      <ErrorState title="Ricetta non creata" action={<Link to="/le-ricette-di-seppia" className="btn btn--ink">Torna alle tue ricette</Link>}>
        <p>Controlla la connessione e riprova.</p>
      </ErrorState>
    );
  return <Loading label="Caricamento" />;
}

function Loader({ id, backend }: { id: string; backend: Backend }) {
  const [work, setWork] = useState<SeppiaWork | null>(null);
  const [error, setError] = useState<'missing' | 'offline' | null>(null);
  const load = useCallback(() => {
    setError(null);
    backend.seppia.get(id).then(setWork, (e: unknown) => setError(e instanceof BackendError && e.code === 'invalid' ? 'missing' : 'offline'));
  }, [backend, id]);
  useEffect(load, [load]);
  if (error === 'missing')
    return (
      <EmptyState title="Ricetta non trovata" action={<Link to="/le-ricette-di-seppia" className="btn btn--ink">Le tue ricette</Link>}>
        <p>Potrebbe essere stata eliminata da un altro dispositivo.</p>
      </EmptyState>
    );
  if (error)
    return (
      <ErrorState title="Ricetta non caricata" action={<button type="button" className="btn btn--ink" onClick={load}>Riprova</button>}>
        <p>Controlla la connessione.</p>
      </ErrorState>
    );
  if (!work) return <Loading label="Caricamento" />;
  return <Editor initial={work} backend={backend} />;
}

type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

function Editor({ initial, backend }: { initial: SeppiaWork; backend: Backend }) {
  const id = initial.id;
  const api = backend.seppia;
  const toast = useToast();
  const navigate = useNavigate();
  const { reload } = useCatalog();
  // Modifiche rimaste su questo dispositivo (chiusura improvvisa, rete assente): si riprendono solo se partono
  // dalla stessa versione che c'è sul server; altrimenti decide Seppia quale tenere.
  const local = useMemo(() => readLocal(id), [id]);
  const resumed = local && local.rev === initial.rev ? local : null;
  const [meta, setMeta] = useState(initial);
  const [draft, setDraftState] = useState<PersonalDraft>(resumed?.draft ?? initial.draft);
  const [text, setTextState] = useState(resumed?.text ?? initial.originalText);
  const [saveState, setSaveState] = useState<SaveState>(resumed ? 'dirty' : local ? 'conflict' : 'saved');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const latest = useRef({ draft, text });
  const rev = useRef(initial.rev);
  const dirty = useRef(Boolean(resumed));
  const inFlight = useRef<Promise<boolean> | null>(null);
  const blocked = useRef(Boolean(local && !resumed));

  const touch = (next: { draft?: PersonalDraft; text?: string }) => {
    latest.current = { draft: next.draft ?? latest.current.draft, text: next.text ?? latest.current.text };
    dirty.current = true;
    writeLocal(id, { rev: rev.current, ...latest.current });
    if (!blocked.current) setSaveState('dirty');
  };
  const setDraft = (patch: Partial<PersonalDraft>) => {
    const next = { ...latest.current.draft, ...patch };
    setDraftState(next);
    touch({ draft: next });
  };
  const setText = (t: string) => {
    setTextState(t);
    touch({ text: t });
  };

  /** Porta sul server ciò che è cambiato. Una scrittura alla volta, sempre a partire dall'ultima revisione nota. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) await inFlight.current;
    if (blocked.current) return false;
    if (!dirty.current) return true;
    const snap = latest.current;
    dirty.current = false;
    setSaveState('saving');
    const p = api.save(id, rev.current, snap.draft, snap.text).then(
      (w) => {
        rev.current = w.rev;
        setMeta((m) => ({ ...w, rewrite: m.rewrite }));
        if (dirty.current) writeLocal(id, { rev: w.rev, ...latest.current });
        else writeLocal(id, null);
        setSaveState(dirty.current ? 'dirty' : 'saved');
        return true;
      },
      (e: unknown) => {
        dirty.current = true;
        if (e instanceof BackendError && e.code === 'conflict') {
          blocked.current = true;
          setSaveState('conflict');
        } else setSaveState('error');
        return false;
      },
    );
    inFlight.current = p;
    const ok = await p;
    inFlight.current = null;
    return ok;
  }, [api, id]);

  // Salvataggio automatico: poco dopo l'ultima modifica, e di nuovo quando torna la rete.
  useEffect(() => {
    if (saveState !== 'dirty') return;
    const t = window.setTimeout(() => void flush(), 1200);
    return () => window.clearTimeout(t);
  }, [saveState, draft, text, flush]);
  useEffect(() => {
    const retry = () => {
      if (dirty.current) void flush();
    };
    window.addEventListener('online', retry);
    const hide = () => {
      if (document.visibilityState === 'hidden') retry();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [flush]);

  /** Dopo un conflitto: si riparte dalla versione del server, buttando o tenendo le modifiche fatte qui. */
  const resolve = async (keepMine: boolean) => {
    setBusy(true);
    try {
      const w = await api.get(id);
      rev.current = w.rev;
      blocked.current = false;
      setMeta(w);
      if (keepMine) {
        dirty.current = true;
        setSaveState('dirty');
      } else {
        latest.current = { draft: w.draft, text: w.originalText };
        setDraftState(w.draft);
        setTextState(w.originalText);
        dirty.current = false;
        writeLocal(id, null);
        setSaveState('saved');
      }
    } catch {
      toast.show('Ultima versione non caricata: controlla la connessione.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const built = useMemo(() => buildPersonal(draft, { id, number: meta.number, example: false }), [draft, id, meta.number]);
  const v = built.values;
  const names = useMemo(() => draft.ingredients.map((i) => i.name).filter((n) => n.trim()), [draft.ingredients]);
  const suggested = useMemo(() => suggestVisual(names), [names]);

  const run = async (what: () => Promise<void>, failure: string) => {
    setBusy(true);
    try {
      if (!(await flush())) {
        if (!blocked.current) toast.show('Modifiche non ancora salvate: controlla la connessione.', { tone: 'error' });
        return;
      }
      await what();
    } catch (e) {
      if (e instanceof BackendError && e.code === 'conflict') {
        blocked.current = true;
        setSaveState('conflict');
      } else toast.show(e instanceof BackendError && e.code === 'invalid' ? e.message : failure, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const publish = () =>
    run(async () => {
      const w = await api.publish(id, rev.current);
      rev.current = w.rev;
      writeLocal(id, null);
      await reload();
      toast.show(w.state === 'archived' ? 'Modifiche salvate. La ricetta resta archiviata.' : 'Ricetta pubblicata.');
      navigate(w.state === 'archived' ? '/le-ricette-di-seppia' : `/ricette/${w.published?.slug ?? id}`);
    }, 'Pubblicazione non riuscita: controlla la connessione e riprova.');

  const discard = () =>
    run(async () => {
      const w = await api.discard(id, rev.current);
      rev.current = w.rev;
      latest.current = { draft: w.draft, text: w.originalText };
      setMeta(w);
      setDraftState(w.draft);
      setTextState(w.originalText);
      writeLocal(id, null);
      toast.show('Modifiche annullate.');
    }, 'Operazione non riuscita: riprova.');

  const setStatus = (status: 'active' | 'archived') =>
    run(async () => {
      const w = await api.setStatus(id, rev.current, status);
      rev.current = w.rev;
      setMeta((m) => ({ ...w, rewrite: m.rewrite }));
      await reload();
      toast.show(status === 'archived' ? 'Ricetta archiviata.' : 'Ricetta ripristinata.');
    }, 'Operazione non riuscita: riprova.');

  const isPublished = meta.state !== 'draft';
  /**
   * Eliminare non passa da `run`: salvare prima ciò che si sta per buttare non serve, e se il salvataggio non
   * riuscisse la bozza non si potrebbe più togliere.
   */
  const remove = async () => {
    setBusy(true);
    blocked.current = true; // nessun salvataggio parte mentre si elimina
    if (inFlight.current) await inFlight.current;
    try {
      await api.remove(id, rev.current);
    } catch (e) {
      if (!isGone(e)) {
        setBusy(false);
        if (e instanceof BackendError && e.code === 'conflict') {
          setSaveState('conflict');
          return;
        }
        blocked.current = false;
        if (dirty.current) void flush();
        toast.show('Eliminazione non riuscita: controlla la connessione e riprova.', { tone: 'error' });
        return;
      }
    }
    writeLocal(id, null);
    toast.show(isPublished ? 'Ricetta eliminata.' : 'Bozza eliminata.');
    navigate('/le-ricette-di-seppia');
    void reload();
  };

  const title = draft.title.trim() || 'Ricetta senza titolo';

  return (
    <div className="wizard seppia-editor">
      <header className="page-head">
        <p className="t-data t-faint">
          <Link to="/le-ricette-di-seppia">Le ricette di Seppia</Link> / {isPublished ? 'Modifica' : 'Bozza'}
        </p>
        <h1 className="t-h1">{title}</h1>
        <p className="seppia-editor__status t-small" aria-live="polite">
          <SaveBadge state={saveState} onRetry={() => void flush()} />
          <span className="t-faint">
            {meta.state === 'draft' ? 'Bozza visibile solo a te.' : meta.state === 'archived' ? 'Archiviata, non visibile nel ricettario.' : 'Pubblicata. Le modifiche sono visibili solo a te finché non le pubblichi.'}
          </span>
        </p>
      </header>

      {saveState === 'conflict' && (
        <div className="callout callout--warn" role="alert">
          <p>
            <strong>Questa ricetta è cambiata da un altro dispositivo.</strong> Scegli quale versione tenere.
          </p>
          <div className="row-actions">
            <button type="button" className="btn btn--ink" disabled={busy} onClick={() => void resolve(false)}>
              Carica l’ultima versione
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void resolve(true)}>
              Mantieni questa versione
            </button>
          </div>
        </div>
      )}

      <ol className="wizard__steps" aria-label="Parti della ricetta">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" className={`wizard__step ${i === step ? 'is-on' : ''} ${i < step ? 'is-past' : ''}`} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
              <span className="t-data">{i + 1}</span> <span className="wizard__label">{s}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="form">
        {step === 0 && (
          <>
            <div className="field">
              <label htmlFor="s-title">Titolo</label>
              <input id="s-title" className="input" value={draft.title} onChange={(e) => setDraft({ title: e.target.value })} maxLength={120} placeholder="es. Mezze maniche della domenica sera" />
            </div>
            <div className="field">
              <label htmlFor="s-desc">Descrizione breve</label>
              <textarea id="s-desc" className="input" rows={2} value={draft.description} onChange={(e) => setDraft({ description: e.target.value })} maxLength={400} placeholder="Ingredienti principali e caratteristiche del piatto." />
            </div>
            <div className="field">
              <label htmlFor="s-story">Note personali <span className="t-small t-faint">facoltative</span></label>
              <textarea id="s-story" className="input" rows={3} value={draft.story} onChange={(e) => setDraft({ story: e.target.value })} maxLength={1200} placeholder="Origine o contesto della ricetta." />
            </div>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="s-shape">Formato di pasta</label>
                <select id="s-shape" className="input" value={draft.shape} onChange={(e) => setDraft({ shape: e.target.value as PersonalDraft['shape'] })}>
                  {PASTA_SHAPES.map((c) => (
                    <option key={c} value={c}>
                      {PASTA_LABEL[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-cat">Tipo</label>
                <select id="s-cat" className="input" value={draft.category} onChange={(e) => setDraft({ category: e.target.value as PersonalDraft['category'] })}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-serv">Persone</label>
                <input id="s-serv" className="input" type="number" inputMode="numeric" min={1} max={24} value={draft.servings} onChange={(e) => setDraft({ servings: Math.max(1, Math.min(24, Math.round(Number(e.target.value)) || 2)) })} />
                <p className="t-small t-faint">Le dosi si riferiscono a questo numero di persone.</p>
              </div>
              <div className="field">
                <label htmlFor="s-cui">Cucina</label>
                <select id="s-cui" className="input" value={draft.cuisine} onChange={(e) => setDraft({ cuisine: e.target.value as PersonalDraft['cuisine'] })}>
                  {CUISINES.map((c) => (
                    <option key={c} value={c}>
                      {CUISINE_LABEL[c] ?? c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="s-region">Regione o ispirazione <span className="t-small t-faint">facoltativa</span></label>
                <input id="s-region" className="input" value={draft.region} onChange={(e) => setDraft({ region: e.target.value })} maxLength={60} placeholder="es. Sicilia" />
              </div>
            </div>
            <TagInput id="s-tags" label="Parole chiave" values={draft.tags} onChange={(tags) => setDraft({ tags })} suggestions={['veloce', 'svuotafrigo', 'domenica', 'estiva', 'invernale', 'piccante', 'per ospiti', 'comfort']} placeholder="es. svuotafrigo, estiva…" />
            <div className="field">
              <label htmlFor="s-notes">Note <span className="t-small t-faint">facoltative</span></label>
              <textarea id="s-notes" className="input" rows={2} value={draft.notes} onChange={(e) => setDraft({ notes: e.target.value })} maxLength={1200} placeholder="Consigli e avvertenze." />
            </div>
            <div className="field">
              <label htmlFor="s-link">Link di ispirazione <span className="t-small t-faint">facoltativo</span></label>
              <input id="s-link" className="input" type="url" inputMode="url" value={draft.link} onChange={(e) => setDraft({ link: e.target.value.trim() })} maxLength={500} placeholder="https://…" />
              <p className="t-small t-faint">Solo se la ricetta si ispira a un’altra.</p>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <p className="t-small t-muted">
              Dosi per {draft.servings} {draft.servings === 1 ? 'persona' : 'persone'}. Quantità vuota = «q.b.»; puoi scrivere anche «1/2» o «1 1/2».
            </p>
            <IngredientRows<DraftIngredient>
              rows={draft.ingredients}
              onChange={(ingredients) => setDraft({ ingredients })}
              blank={() => ({ name: '', qty: null, unit: 'qb', group: 'condimento', optional: false })}
              max={45}
              fractions
              extra={(g, patch) => (
                <>
                  <label className="mini-check">
                    <input type="checkbox" checked={g.optional} onChange={(e) => patch({ optional: e.target.checked })} /> facoltativo
                  </label>
                  <select aria-label="Ricalcolo delle dosi" className="input input--scale" value={g.scale ?? ''} onChange={(e) => patch({ scale: (e.target.value || undefined) as DraftIngredient['scale'] })}>
                    <option value="">automatico</option>
                    <option value="proportional">in proporzione</option>
                    <option value="byPiece">a pezzi interi</option>
                    <option value="toTaste">a piacere</option>
                    <option value="byBatch">non cambia (una teglia, un impasto)</option>
                    <option value="asNeeded">quanto basta</option>
                  </select>
                  <input aria-label="Nota" className="input edit-row__note" value={g.note ?? ''} onChange={(e) => patch({ note: e.target.value || undefined })} maxLength={160} placeholder="nota (es. a temperatura ambiente)" />
                </>
              )}
            />
          </>
        )}

        {step === 2 && (
          <>
            <RewritePanel
              id={id}
              api={api}
              text={text}
              setText={setText}
              steps={draft.steps}
              stored={meta.rewrite?.result.steps.length ? meta.rewrite : null}
              flush={flush}
              onApply={(steps) => setDraft({ steps })}
            />
            <h2 className="t-h3 seppia-editor__h">I passaggi</h2>
            {draft.steps.length === 0 && <p className="t-small t-muted">Nessun passaggio. Usa la riscrittura o aggiungili a mano.</p>}
            <StepRows<DraftStepInput> rows={draft.steps} onChange={(steps) => setDraft({ steps })} blank={() => ({ text: '', minutes: null, timerMin: null, technique: null })} max={24} />
            <p className="t-small t-faint">
              Evita le dosi in cifre: non seguono il numero di persone. Scrivi per esempio «metà del guanciale» o «il resto».
            </p>
            <div className="field">
              <label htmlFor="s-var">Varianti <span className="t-small t-faint">una per riga, facoltative</span></label>
              <textarea
                id="s-var"
                className="input"
                rows={3}
                defaultValue={draft.variants.join('\n')}
                onBlur={(e) => setDraft({ variants: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 10) })}
                placeholder="es. Senza speck: funghi trifolati."
              />
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="s-prep">Preparazione (min)</label>
                <input id="s-prep" className="input" type="number" inputMode="numeric" min={0} max={600} value={draft.times.prep ?? ''} onChange={(e) => setDraft({ times: { ...draft.times, prep: e.target.value ? Number(e.target.value) : null } })} />
              </div>
              <div className="field">
                <label htmlFor="s-cook">Cottura (min)</label>
                <input id="s-cook" className="input" type="number" inputMode="numeric" min={0} max={600} value={draft.times.cook ?? ''} onChange={(e) => setDraft({ times: { ...draft.times, cook: e.target.value ? Number(e.target.value) : null } })} />
              </div>
            </div>
            <AutoValue
              label="Tempo totale"
              auto={v.total.suggested !== null ? `${v.total.suggested} min` : 'scrivi preparazione e cottura'}
              manual={v.total.manual}
              onMode={(m) => setDraft({ manual: toggle(draft.manual, 'total', m), times: { ...draft.times, total: m ? (draft.times.total ?? v.total.suggested) : null } })}
              hint="Preparazione più cottura. Modificalo se si sovrappongono."
            >
              <input aria-label="Tempo totale, in minuti" className="input input--short" type="number" inputMode="numeric" min={1} max={600} value={draft.times.total ?? ''} onChange={(e) => setDraft({ times: { ...draft.times, total: e.target.value ? Number(e.target.value) : null } })} />
            </AutoValue>
            <AutoValue
              label="Velocità"
              auto={v.speed.suggested ? `${v.speed.suggested} su 5 · ${RATING_LABELS.speed[v.speed.suggested]}` : 'dipende dal tempo totale'}
              manual={v.speed.manual}
              onMode={(m) => setDraft({ manual: toggle(draft.manual, 'speed', m), ratings: { ...draft.ratings, speed: m ? (draft.ratings.speed ?? v.speed.suggested) : null } })}
              hint="Calcolata dal tempo totale."
            >
              <RatingChoice kind="speed" legend="Velocità scelta da te" value={draft.ratings.speed} onChange={(n) => setDraft({ ratings: { ...draft.ratings, speed: n } })} />
            </AutoValue>
            <RatingChoice kind="cost" legend="Costo" value={draft.ratings.cost} onChange={(n) => setDraft({ ratings: { ...draft.ratings, cost: n } })} />
            <RatingChoice kind="complexity" legend="Difficoltà" value={draft.ratings.complexity} onChange={(n) => setDraft({ ratings: { ...draft.ratings, complexity: n } })} />
            <label className="mini-check">
              <input type="checkbox" checked={draft.spicy} onChange={(e) => setDraft({ spicy: e.target.checked })} /> È piccante
            </label>
            <AutoValue
              label="Allergeni"
              auto={v.allergens.suggested.length ? ALLERGENS.filter((a) => v.allergens.suggested.some((h) => h.allergen === a)).map((a) => ALLERGEN_LABEL[a]).join(', ') : names.length ? 'nessuno dei principali' : 'dipendono dagli ingredienti'}
              manual={v.allergens.manual}
              onMode={(m) => setDraft({ manual: toggle(draft.manual, 'allergens', m), allergens: m ? v.allergens.value : [] })}
              hint="Ricavati dagli ingredienti. Indicazione non garantita."
            >
              <ChipToggle legend="Allergeni scelti da te" options={ALLERGENS} labels={ALLERGEN_LABEL as Record<(typeof ALLERGENS)[number], string>} selected={draft.allergens} onChange={(allergens) => setDraft({ allergens })} />
            </AutoValue>
            {v.diets.length > 0 && (
              <p className="t-small t-muted">
                Dagli ingredienti risulta: {v.diets.filter((d) => d !== 'piccante').map((d) => ({ vegetariana: 'vegetariana', vegana: 'vegana', 'senza-carne': 'senza carne', 'senza-lattosio': 'senza latticini', piccante: '' })[d]).join(', ') || 'nessuna preferenza particolare'}.
              </p>
            )}
          </>
        )}

        {step === 4 && (
          <>
            {(
              [
                ['wine', 'Vino'],
                ['beer', 'Birra'],
              ] as const
            ).map(([k, l]) => (
              <fieldset key={k} className="field">
                <legend>
                  {l} <span className="t-small t-faint">facoltativo</span>
                </legend>
                <input aria-label={`${l}: cosa`} className="input" placeholder={k === 'wine' ? 'es. un bianco secco e sapido' : 'es. una lager leggera'} value={draft.pairing[k].style} maxLength={120} onChange={(e) => setDraft({ pairing: { ...draft.pairing, [k]: { ...draft.pairing[k], style: e.target.value } } })} />
                <input aria-label={`${l}: perché`} className="input" placeholder="Perché ci sta bene" value={draft.pairing[k].why} maxLength={320} onChange={(e) => setDraft({ pairing: { ...draft.pairing, [k]: { ...draft.pairing[k], why: e.target.value } } })} />
              </fieldset>
            ))}
            <h2 className="t-h3 seppia-editor__h">Illustrazione</h2>
            <div className="seppia-visual">
              <div className="seppia-visual__preview">
                <RecipeVisual recipe={{ id, title, pasta: { shape: draft.shape, alternatives: [] }, visual: { kind: 'illustration', sauce: draft.visual.sauce, hero: draft.visual.hero.length ? draft.visual.hero : suggested.hero.length ? suggested.hero : ['garlic'] } }} eager />
              </div>
              <div>
                <p className="t-small t-muted">Scegli il colore del condimento e gli ingredienti da disegnare.</p>
                {names.length > 0 && suggested.hero.length > 0 && (
                  <p className="t-small">
                    Proposta dagli ingredienti: <strong>{suggested.hero.map((h) => HERO_LABEL[h]).join(', ')}</strong>, condimento {SAUCE_LABEL[suggested.sauce]}.{' '}
                    <button type="button" className="link-btn" onClick={() => setDraft({ visual: suggested })}>
                      Usa la proposta
                    </button>
                  </p>
                )}
              </div>
            </div>
            <IllustrationFields sauce={draft.visual.sauce} hero={draft.visual.hero} onChange={(visual) => setDraft({ visual })} allowEmpty heroLabels={HERO_LABEL} sauceLabels={SAUCE_LABEL} />
          </>
        )}

        {step === 5 && (
          <div className="review">
            {built.recipe ? (
              <Preview recipe={built.recipe} />
            ) : (
              <>
                <h2 className="t-h2">{title}</h2>
                <div className="callout callout--warn" role="alert">
                  <p>Per pubblicare completa:</p>
                  <ul className="bullets t-small">
                    {built.issues.map((x) => (
                      <li key={x.message}>
                        {x.message}{' '}
                        <button type="button" className="link-btn" onClick={() => setStep(WHERE_STEP[x.where])}>
                          Correggi
                        </button>
                      </li>
                    ))}
                    {built.issues.length === 0 && <li>Completa tempi, costo e difficoltà.</li>}
                  </ul>
                </div>
                <p className="t-small t-muted">La bozza è salvata.</p>
              </>
            )}
            {built.warnings.length > 0 && (
              <div className="callout">
                <p>Da ricontrollare:</p>
                <ul className="bullets t-small">
                  {built.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            {isPublished && (
              <div className="seppia-editor__more">
                {meta.pending && (
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void discard()}>
                    <RotateCcw size={16} aria-hidden="true" /> Annulla le modifiche non pubblicate
                  </button>
                )}
                {meta.state === 'published' && (
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void setStatus('archived')}>
                    Archivia
                  </button>
                )}
                {meta.state === 'archived' && (
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void setStatus('active')}>
                    Ripristina nel ricettario
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="form__actions">
        <button type="button" className="btn btn--ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          <ArrowLeft size={18} aria-hidden="true" /> Indietro
        </button>
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn btn--ink" onClick={() => setStep((s) => s + 1)}>
            Avanti <ArrowRight size={18} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" className="btn btn--primary" onClick={() => void publish()} disabled={!built.recipe || busy || saveState === 'conflict' || (isPublished && !meta.pending && saveState === 'saved')}>
            {busy ? 'Attendi…' : isPublished ? 'Pubblica le modifiche' : 'Pubblica la ricetta'}
          </button>
        )}
      </div>

      <p className="seppia-editor__delete">
        <button type="button" className="btn btn--ghost btn--danger-text" disabled={busy || saveState === 'conflict'} onClick={() => setConfirmDelete(true)}>
          {isPublished ? 'Elimina la ricetta' : 'Elimina la bozza'}
        </button>
      </p>

      <SeppiaDeleteSheet
        open={confirmDelete}
        title={title}
        state={meta.state}
        busy={busy}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void remove();
        }}
      />
    </div>
  );
}

const toggle = <T,>(list: T[], item: T, on: boolean): T[] => (on ? [...new Set([...list, item])] : list.filter((x) => x !== item));

function SaveBadge({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === 'saved')
    return (
      <span className="save-badge">
        <Check size={14} aria-hidden="true" /> Salvata
      </span>
    );
  if (state === 'error')
    return (
      <span className="save-badge save-badge--warn">
        <CloudOff size={14} aria-hidden="true" /> Non salvata sul server (resta su questo dispositivo).{' '}
        <button type="button" className="link-btn" onClick={onRetry}>
          Riprova
        </button>
      </span>
    );
  if (state === 'conflict') return <span className="save-badge save-badge--warn">In attesa di una scelta</span>;
  return (
    <span className="save-badge">
      <Loader2 size={14} aria-hidden="true" className="spin" /> Salvataggio…
    </span>
  );
}

/** Un valore che il sito calcola da solo e che Seppia può decidere a mano: i due casi restano distinti e visibili. */
function AutoValue({ label, auto, manual, onMode, hint, children }: { label: string; auto: string; manual: boolean; onMode: (manual: boolean) => void; hint: string; children: React.ReactNode }) {
  return (
    <fieldset className="field auto-value">
      <legend>{label}</legend>
      <div className="seg-row" role="radiogroup" aria-label={`${label}: calcolato o scelto a mano`}>
        <button type="button" role="radio" aria-checked={!manual} className={`seg ${!manual ? 'is-on' : ''}`} onClick={() => manual && onMode(false)}>
          Calcolato
        </button>
        <button type="button" role="radio" aria-checked={manual} className={`seg ${manual ? 'is-on' : ''}`} onClick={() => !manual && onMode(true)}>
          Imposta a mano
        </button>
      </div>
      {manual ? (
        <>
          {children}
          <p className="t-small t-faint">Impostato a mano. Valore calcolato: {auto}.</p>
        </>
      ) : (
        <p className="auto-value__auto">
          <strong>{auto}</strong> <span className="t-small t-faint">{hint}</span>
        </p>
      )}
    </fieldset>
  );
}

function Preview({ recipe: r }: { recipe: NonNullable<ReturnType<typeof buildPersonal>['recipe']> }) {
  return (
    <div className="seppia-preview">
      <div className="review__visual">
        <RecipeVisual recipe={r} eager />
      </div>
      <h2 className="t-h2">{r.title}</h2>
      <p className="t-muted">{r.description}</p>
      <p className="t-small t-muted">
        {PASTA_LABEL[r.pasta.shape]} · per {r.servings} · {r.times.total} min · costo {r.ratings.cost}/5 · velocità {r.ratings.speed}/5 · difficoltà {r.ratings.complexity}/5
      </p>
      <h3 className="t-h3">Ingredienti</h3>
      <ul className="bullets t-small">
        {r.ingredients.map((i, k) => (
          <li key={k}>
            {formatQuantity(i.qty, i.unit, i.qtyMax)} {i.name}
            {i.optional ? ' (facoltativo)' : ''}
          </li>
        ))}
      </ul>
      <h3 className="t-h3">Procedimento</h3>
      <ol className="seppia-preview__steps">
        {r.steps.map((s, k) => (
          <li key={k}>
            <span className="t-small t-faint">
              {TECHNIQUE_LABEL[s.technique]}
              {s.timerMin ? ` · timer ${s.timerMin} min` : s.minutes ? ` · ${s.minutes} min` : ''}
            </span>
            <span>{s.text}</span>
          </li>
        ))}
      </ol>
      <p className="callout">Anteprima della ricetta pubblicata.</p>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------------------ */

type Proposal = Pick<RewriteReply, 'result' | 'paused'> & { forText: string };

/**
 * «Descrivi la preparazione» e «Riscrivi in stile PASTATA?!».
 * Il racconto non viene mai toccato; la proposta è sempre un'anteprima, e i passaggi cambiano solo se lo decide Seppia.
 */
function RewritePanel({
  id,
  api,
  text,
  setText,
  steps,
  stored,
  flush,
  onApply,
}: {
  id: string;
  api: Backend['seppia'];
  text: string;
  setText: (t: string) => void;
  steps: DraftStepInput[];
  stored: SeppiaWork['rewrite'];
  flush: () => Promise<boolean>;
  onApply: (steps: DraftStepInput[]) => void;
}) {
  const toast = useToast();
  const [state, setState] = useState<'idle' | 'loading'>('idle');
  const [proposal, setProposal] = useState<Proposal | null>(() => (stored ? { result: stored.result, paused: stored.result.engine === 'ai' ? null : __DEMO__ ? 'demo' : 'off', forText: text.trim() } : null));
  const [problem, setProblem] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [before, setBefore] = useState<DraftStepInput[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const ticket = useRef(0);
  const trimmed = text.trim();
  const written = steps.some((s) => s.text.trim());

  const ask = async (retry: boolean) => {
    if (state === 'loading') return;
    const mine = ++ticket.current;
    setState('loading');
    setProblem(null);
    try {
      if (!(await flush())) throw new BackendError('Modifiche non ancora salvate: controlla la connessione.', 'unavailable');
      const reply = await api.rewrite(id, trimmed, retry);
      // «Continua a mano» premuto nel frattempo: la risposta arrivata tardi non si mostra da sola.
      if (mine !== ticket.current) return;
      setProposal({ result: reply.result, paused: reply.paused, forText: trimmed });
      setCompare(false);
    } catch (e) {
      if (mine !== ticket.current) return;
      setProblem(
        e instanceof BackendError && (e.code === 'invalid' || e.code === 'rate_limited' || e.code === 'conflict' || e.code === 'unavailable')
          ? e.message
          : 'Riscrittura non riuscita. Il testo è salvato: riprova o continua a mano.',
      );
    } finally {
      if (mine === ticket.current) setState('idle');
    }
  };

  const apply = () => {
    if (!proposal) return;
    setBefore(steps);
    onApply(proposal.result.steps.map((s) => ({ text: s.text, minutes: s.minutes, timerMin: s.timerMin, technique: s.technique })));
    setProposal(null);
    setConfirm(false);
    toast.show('Passaggi aggiornati.');
  };
  const use = () => (written ? setConfirm(true) : apply());

  const res = proposal?.result;
  const stale = proposal !== null && proposal.forText !== trimmed;
  const blocking = res?.discrepancies.filter((d) => d.severity === 'block') ?? [];
  const byStep = (n: number) => res?.discrepancies.filter((d) => d.step === n) ?? [];
  const general = res?.discrepancies.filter((d) => d.step === undefined) ?? [];
  // Avvisi del modello che non sono già mostrati accanto a un passaggio; nella demo la nota sul riordino è già nel riquadro.
  const notes = res?.warnings.filter((w) => !res.discrepancies.some((d) => d.message === w) && !(proposal?.paused === 'demo' && w === FALLBACK_NOTICE)) ?? [];

  return (
    <section className="rewrite" aria-labelledby="h-rewrite">
      <div className="field">
        <label htmlFor="s-text" id="h-rewrite" className="rewrite__label">
          Descrivi la preparazione
        </label>
        <p className="t-small t-muted">Scrivi liberamente: il testo può essere riscritto in passaggi ordinati.</p>
        <textarea
          id="s-text"
          className="input rewrite__text"
          rows={9}
          value={text}
          maxLength={MAX_ORIGINAL_TEXT}
          onChange={(e) => setText(e.target.value)}
          placeholder="es. metto l’acqua, intanto taglio lo speck a listarelle e lo faccio diventare croccante in padella senza olio…"
        />
        <p className="t-small t-faint rewrite__count">
          {text.length} / {MAX_ORIGINAL_TEXT} · visibile solo a te
        </p>
      </div>

      {state === 'loading' ? (
        <div className="rewrite__loading" role="status">
          <Mascot name="chef" size={84} animated />
          <div>
            <p className="rewrite__loading-title">Riscrittura in corso…</p>
            <p className="t-small t-muted">Bastano pochi secondi.</p>
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                ticket.current++;
                setState('idle');
              }}
            >
              Continua a mano
            </button>
          </div>
        </div>
      ) : (
        <div className="row-actions">
          <button type="button" className="btn btn--primary rewrite__go" disabled={trimmed.length < MIN_TEXT} onClick={() => void ask(false)}>
            <Sparkles size={18} strokeWidth={1.9} aria-hidden="true" /> Riscrivi in stile PASTATA?!
          </button>
          {before && (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                onApply(before);
                setBefore(null);
                toast.show('Passaggi precedenti ripristinati.');
              }}
            >
              <RotateCcw size={16} aria-hidden="true" /> Ripristina i passaggi precedenti
            </button>
          )}
        </div>
      )}
      {trimmed.length > 0 && trimmed.length < MIN_TEXT && <p className="t-small t-faint">Descrivi almeno due passaggi.</p>}
      {problem && (
        <p className="callout callout--warn" role="alert">
          {problem}
        </p>
      )}

      {res && state !== 'loading' && (
        <div className="rewrite__proposal" aria-label="Proposta di riscrittura">
          <header className="rewrite__head">
            <h3 className="t-h3">{res.engine === 'ai' ? 'La proposta' : 'Riordino automatico'}</h3>
            <button type="button" className="link-btn" aria-pressed={compare} onClick={() => setCompare((c) => !c)}>
              {compare ? 'Nascondi il testo originale' : 'Confronta con il testo originale'}
            </button>
          </header>
          {proposal.paused && <p className="callout rewrite__paused">{PAUSED_TEXT[proposal.paused]}</p>}
          {res.engine === 'fallback' && !proposal.paused && <p className="callout rewrite__paused">Questo è solo il riordino automatico: passaggi separati, maiuscole e punteggiatura. Non è una riscrittura.</p>}
          {stale && <p className="callout callout--warn">Il testo è cambiato dopo questa proposta. Premi «Riprova» per aggiornarla.</p>}
          {blocking.length > 0 && (
            <div className="callout callout--warn" role="alert">
              <p>
                <strong>La proposta non corrisponde al testo originale</strong>. Puoi riprovare o modificarla a mano.
              </p>
            </div>
          )}
          {general.length > 0 && (
            <ul className="bullets t-small rewrite__issues">
              {general.map((d, k) => (
                <li key={k} className={d.severity === 'block' ? 'is-block' : ''}>
                  {d.message}
                </li>
              ))}
            </ul>
          )}
          <div className={`rewrite__compare ${compare ? 'is-on' : ''}`}>
            {compare && (
              <div className="rewrite__original">
                <p className="t-data t-faint">Testo originale</p>
                <p className="rewrite__original-text">{proposal.forText}</p>
              </div>
            )}
            <ol className="rewrite__steps">
              {res.steps.map((s, i) => {
                const issues = byStep(i + 1);
                return (
                  <li key={i} className={issues.some((d) => d.severity === 'block') ? 'is-block' : issues.length ? 'is-warn' : ''}>
                    <span className="t-small t-faint">
                      {s.technique ? TECHNIQUE_LABEL[s.technique] : 'Passaggio'}
                      {s.timerMin ? ` · timer ${String(s.timerMin).replace('.', ',')} min` : s.minutes ? ` · ${s.minutes} min` : ''}
                    </span>
                    <span>{s.text}</span>
                    {issues.map((d, k) => (
                      <span key={k} className="rewrite__flag t-small">
                        {d.message}
                      </span>
                    ))}
                  </li>
                );
              })}
            </ol>
          </div>
          {res.missingInformation.length > 0 && (
            <div className="rewrite__missing">
              <p className="t-data t-faint">Informazioni mancanti</p>
              <ul className="bullets t-small">
                {res.missingInformation.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              <p className="t-small t-faint">Se servono, aggiungile al testo o ai passaggi.</p>
            </div>
          )}
          {notes.length > 0 && (
            <ul className="bullets t-small t-muted">
              {notes.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <div className="row-actions rewrite__actions">
            <button type="button" className="btn btn--ink" disabled={!res.ok || res.steps.length === 0} onClick={use}>
              Usa questa versione
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => void ask(true)}>
              Riprova
            </button>
            {!res.ok && (
              <button type="button" className="btn btn--ghost" disabled={res.steps.length === 0} onClick={use}>
                Modifica a mano
              </button>
            )}
            <button type="button" className="btn btn--ghost" onClick={() => setProposal(null)}>
              Torna all’originale
            </button>
          </div>
          <p className="t-small t-faint">Rileggi il risultato prima di pubblicare.</p>
        </div>
      )}

      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Sostituire i passaggi?"
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setConfirm(false)}>
              Annulla
            </button>
            <button type="button" className="btn btn--ink" onClick={apply}>
              Sostituisci
            </button>
          </>
        }
      >
        <p>I passaggi attuali verranno sostituiti con questa proposta.</p>
        <p className="t-small t-muted">Potrai tornare indietro con «Ripristina i passaggi precedenti».</p>
      </Sheet>
    </section>
  );
}
