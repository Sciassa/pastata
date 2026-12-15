import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight, Pause, Play, Plus, Timer, X } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useCollections } from '@/state/collections';
import { useAuth } from '@/state/auth';
import { scaleIngredients, formatQuantity } from '@/domain/scaling';
import { TECHNIQUE_LABEL } from '@/domain/labels';
import type { Recipe } from '@/domain/schema';
import { TechniqueGlyph } from '@/components/TechniqueGlyph';
import { RecipeNumber, Mascot } from '@/components/Brand';
import { Confirm } from '@/components/Sheet';
import { EmptyState, Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import { useWakeLock } from '@/lib/wakeLock';
import { addTime, formatClock, pauseTimer, remaining, resumeTimer, startTimer, tick, type KitchenTimer } from '@/lib/timers';

interface CookState {
  step: number;
  checked: number[];
  timers: KitchenTimer[];
}

function loadState(id: string): CookState {
  try {
    const raw = sessionStorage.getItem(`pastata:cook:${id}`);
    if (raw) {
      const v = JSON.parse(raw) as CookState;
      if (typeof v.step === 'number' && Array.isArray(v.checked) && Array.isArray(v.timers)) return v;
    }
  } catch {
    /* stato corrotto: si riparte */
  }
  return { step: 0, checked: [], timers: [] };
}

/** Breve segnale sonoro generato al volo (nessun file audio), solo a pagina visibile. */
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    for (let i = 0; i < 3; i++) {
      const t = ctx.currentTime + i * 0.32;
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    }
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 1);
    o.onended = () => void ctx.close();
  } catch {
    /* audio non disponibile */
  }
}

export default function CookMode() {
  const { slug = '' } = useParams();
  const { bySlug, ready } = useCatalog();
  const recipe = bySlug.get(slug);
  usePageTitle(recipe ? `Cucina: ${recipe.title}` : undefined);
  if (!ready) return <Loading label="Preparo la cucina" />;
  if (!recipe)
    return (
      <div className="page wrap">
        <EmptyState title="Ricetta non trovata" action={<Link to="/ricette" className="btn btn--ink">Ricette</Link>} />
      </div>
    );
  return <Cook recipe={recipe} />;
}

function Cook({ recipe: r }: { recipe: Recipe }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { has, toggle } = useCollections();
  const { can } = useAuth();
  const servings = Math.min(12, Math.max(1, Number(params.get('porzioni')) || r.servings));
  const ings = useMemo(() => scaleIngredients(r.ingredients, r.servings, servings), [r, servings]);
  const [state, setState] = useState<CookState>(() => loadState(r.id));
  const [now, setNow] = useState(() => Date.now());
  const [ringing, setRinging] = useState<string | null>(null);
  const leaving = useRef(false);
  const total = r.steps.length + 2; // 0 = mise en place, 1..n passaggi, n+1 = fine
  const step = Math.min(state.step, total - 1);
  const wake = useWakeLock(true);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    sessionStorage.setItem(`pastata:cook:${r.id}`, JSON.stringify(state));
  }, [r.id, state]);

  // Orologio dei timer: si basa su Date.now(), quindi resta corretto anche dopo una sospensione.
  const running = state.timers.some((t) => !t.done && t.endsAt !== null);
  useEffect(() => {
    if (!running) return;
    const iv = window.setInterval(() => {
      const n = Date.now();
      setNow(n);
      setState((s) => {
        const { list, finished } = tick(s.timers, n);
        if (finished.length) {
          setRinging(finished[0]!.label);
          navigator.vibrate?.([200, 100, 200, 100, 400]);
          if (document.visibilityState === 'visible') beep();
        }
        return list === s.timers ? s : { ...s, timers: list };
      });
    }, 250);
    return () => window.clearInterval(iv);
  }, [running]);

  const go = useCallback(
    (d: number) => {
      setState((s) => ({ ...s, step: Math.max(0, Math.min(total - 1, s.step + d)) }));
      navigator.vibrate?.(8);
      requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
      window.scrollTo({ top: 0 });
    },
    [total],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select, dialog')) return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  // Uscita accidentale: chiede conferma se c'è un timer attivo o la preparazione è iniziata.
  const inProgress = running || (step > 0 && step < total - 1);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => inProgress && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!inProgress) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [inProgress]);

  const exit = () => {
    leaving.current = true;
    sessionStorage.removeItem(`pastata:cook:${r.id}`);
    if (blocker.state === 'blocked') blocker.proceed();
    else navigate(`/ricette/${r.slug}`);
  };

  const setTimers = (f: (t: KitchenTimer[]) => KitchenTimer[]) => setState((s) => ({ ...s, timers: f(s.timers) }));
  const addTimer = (label: string, min: number) => {
    setTimers((t) => [...t.filter((x) => !x.done), startTimer(label, min)]);
    setNow(Date.now());
  };

  const s = step >= 1 && step <= r.steps.length ? r.steps[step - 1]! : null;
  const pct = Math.round((step / (total - 1)) * 100);

  return (
    <div className="cook">
      <header className="cook__top">
        <button type="button" className="icon-btn" aria-label="Esci dalla modalità cucina" onClick={() => (inProgress ? navigate(`/ricette/${r.slug}`) : exit())}>
          <X size={22} aria-hidden="true" />
        </button>
        <div className="cook__title">
          <RecipeNumber n={r.number} height={11} />
          <span className="t-small cook__name">{r.title}</span>
        </div>
        <span className="t-data t-small cook__count" aria-hidden="true">
          {step}/{total - 1}
        </span>
        <div className="cook__progress" role="progressbar" aria-label="Avanzamento" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span style={{ width: `${pct}%` }} />
        </div>
      </header>

      {state.timers.length > 0 && (
        <ul className="timers" aria-label="Timer">
          {state.timers.map((t) => {
            const ms = remaining(t, now);
            return (
              <li key={t.id} className={`timer ${t.done ? 'is-done' : ''} ${t.endsAt === null && !t.done ? 'is-paused' : ''}`}>
                <span className="timer__label t-small">{t.label}</span>
                <span className="timer__clock t-data" aria-live={t.done ? 'assertive' : 'off'}>
                  {t.done ? 'Fatto' : formatClock(ms)}
                </span>
                {!t.done && (
                  <button type="button" className="icon-btn icon-btn--sm" aria-label={t.endsAt === null ? 'Riprendi timer' : 'Metti in pausa'} onClick={() => setTimers((l) => l.map((x) => (x.id === t.id ? (x.endsAt === null ? resumeTimer(x) : pauseTimer(x)) : x)))}>
                    {t.endsAt === null ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
                  </button>
                )}
                <button type="button" className="icon-btn icon-btn--sm" aria-label="Un minuto in più" onClick={() => setTimers((l) => l.map((x) => (x.id === t.id ? addTime(x, 60_000) : x)))}>
                  <Plus size={16} aria-hidden="true" />
                </button>
                <button type="button" className="icon-btn icon-btn--sm" aria-label="Elimina timer" onClick={() => setTimers((l) => l.filter((x) => x.id !== t.id))}>
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <main className="cook__stage" id="main">
        {step === 0 && (
          <section aria-labelledby="cook-h">
            <p className="cook__kicker t-data t-faint">Prima di accendere il fuoco</p>
            <h1 id="cook-h" ref={headingRef} tabIndex={-1} className="cook__heading">
              Prepara tutto sul piano
            </h1>
            <p className="t-muted">Per {servings} {servings === 1 ? 'persona' : 'persone'}. Spunta man mano.</p>
            <ul className="checklist">
              {ings.map((i, k) => {
                const on = state.checked.includes(k);
                return (
                  <li key={k}>
                    <label className={`check ${on ? 'is-on' : ''}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => setState((st) => ({ ...st, checked: on ? st.checked.filter((x) => x !== k) : [...st.checked, k] }))}
                      />
                      <span className="check__box" aria-hidden="true" />
                      <span className="check__qty t-data">{formatQuantity(i.qty, i.unit)}</span>
                      <span className="check__name">
                        {i.name}
                        {i.optional ? <span className="t-faint"> (facoltativo)</span> : null}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {s && (
          <section aria-labelledby="cook-h" className="cook__step">
            <div className="cook__glyph">
              <TechniqueGlyph technique={s.technique} size={88} />
            </div>
            <p className="cook__kicker t-data t-faint">
              Passaggio {step} di {r.steps.length} · {TECHNIQUE_LABEL[s.technique]}
            </p>
            <h1 id="cook-h" ref={headingRef} tabIndex={-1} className="cook__text">
              {s.text}
            </h1>
            {s.timerMin ? (
              <button type="button" className="btn btn--ink btn--lg cook__timer-btn" onClick={() => addTimer(`Passaggio ${step}`, s.timerMin!)}>
                <Timer size={20} aria-hidden="true" /> Avvia timer {s.timerMin} min
              </button>
            ) : null}
            {step < r.steps.length && <p className="cook__next t-small t-faint">Dopo: {r.steps[step]!.text.slice(0, 90)}{r.steps[step]!.text.length > 90 ? '…' : ''}</p>}
          </section>
        )}

        {step === total - 1 && (
          <section aria-labelledby="cook-h" className="cook__end">
            <Mascot name="riuscita" size={260} animated className="cook__end-mascot" />
            <h1 id="cook-h" ref={headingRef} tabIndex={-1} className="cook__heading">
              In tavola.
            </h1>
            <div className="row-actions">
              {!has('cooked', r.id) && (
                <button type="button" className="btn btn--ink" onClick={() => void toggle('cooked', r.id)}>
                  Segna come cucinata
                </button>
              )}
              {can('diary') && (
                <Link to={`/diario/nuova?ricetta=${r.id}`} className="btn btn--primary" onClick={() => (leaving.current = true)}>
                  Scrivila nel diario
                </Link>
              )}
              <button type="button" className="btn btn--ghost" onClick={exit}>
                Chiudi
              </button>
            </div>
          </section>
        )}
      </main>

      <p className="cook__wake t-small t-faint" role="status">
        {wake === 'active'
          ? 'Lo schermo resta acceso finché sei qui.'
          : wake === 'unsupported' || wake === 'denied'
            ? 'Questo browser non può tenere lo schermo acceso: toccalo ogni tanto. I timer restano giusti anche se si spegne, ma suonano solo a schermo acceso.'
            : ''}
      </p>

      <nav className="cook__nav" aria-label="Passaggi">
        <button type="button" className="btn btn--ghost btn--lg" onClick={() => go(-1)} disabled={step === 0}>
          <ArrowLeft size={20} aria-hidden="true" /> Indietro
        </button>
        <button type="button" className="btn btn--primary btn--lg" onClick={() => go(1)} disabled={step === total - 1}>
          {step === 0 ? 'Si parte' : step === total - 2 ? 'Finito' : 'Avanti'} <ArrowRight size={20} aria-hidden="true" />
        </button>
      </nav>

      <Confirm
        open={blocker.state === 'blocked'}
        title="Uscire dalla cucina?"
        body={<p>{running ? 'C’è un timer in corso: uscendo si ferma.' : 'Perdi il punto in cui eri arrivato.'}</p>}
        confirmLabel="Esci"
        danger
        onConfirm={exit}
        onClose={() => blocker.state === 'blocked' && blocker.reset()}
      />

      <Confirm
        open={ringing !== null}
        title="Tempo!"
        body={<p>{ringing} è finito.</p>}
        confirmLabel="Ok"
        onConfirm={() => setRinging(null)}
        onClose={() => setRinging(null)}
      />
    </div>
  );
}
