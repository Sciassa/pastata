import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Dices, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useCollections } from '@/state/collections';
import { createStore, useStore } from '@/state/storage';
import { activeFilterCount, applyFilters, currentFilters, EMPTY_FILTERS, type Filters } from '@/domain/filters';
import { drawRecipe, reelSequence } from '@/domain/draw';
import { ingredientVocabulary } from '@/domain/pantry';
import type { Recipe } from '@/domain/schema';
import { BigNumber, Mascot, SeppiaBadge, numberText } from '@/components/Brand';
import { Swoosh } from '@/components/Swoosh';
import { RecipeVisual } from '@/components/RecipeVisual';
import { RatingRow } from '@/components/Rating';
import { FilterFields } from '@/components/Filters';
import { EmptyState } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import { counted } from '@/domain/text';

const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const recentStore = createStore<string[]>('pastata:draw-recent', [], isStrArr);
const isFilters = (v: unknown): v is Filters => typeof v === 'object' && v !== null && 'ingredients' in v && 'categories' in v;
const drawFilters = createStore<Filters>('pastata:draw-filters', EMPTY_FILTERS, isFilters);

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Phase = 'idle' | 'rolling' | 'done';

export default function Draw() {
  usePageTitle('Estrai una pastata');
  const { recipes, ready } = useCatalog();
  const { sets } = useCollections();
  const recent = useStore(recentStore);
  const saved = useStore(drawFilters);
  const f = useMemo(() => currentFilters(saved), [saved]);
  const [useFilters, setUseFilters] = useState(() => activeFilterCount(f) > 0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [display, setDisplay] = useState<number | null>(null);
  const [result, setResult] = useState<Recipe | null>(null);
  const [empty, setEmpty] = useState(false);
  const timers = useRef<number[]>([]);
  const resultRef = useRef<HTMLHeadingElement>(null);

  const pool = useMemo(() => (useFilters ? applyFilters(recipes, { ...f, q: '' }, sets) : recipes), [recipes, f, sets, useFilters]);
  const vocabulary = useMemo(() => ingredientVocabulary(recipes), [recipes]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const draw = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const res = drawRecipe(pool, recent);
    if (!res.recipe) {
      setEmpty(true);
      setResult(null);
      setPhase('idle');
      return;
    }
    const picked = res.recipe;
    setEmpty(false);
    recentStore.set((r) => [...r.filter((x) => x !== picked.id), picked.id].slice(-Math.min(12, Math.max(1, pool.length - 1))));
    const finish = () => {
      setDisplay(picked.number);
      setResult(picked);
      setPhase('done');
      navigator.vibrate?.([12, 40, 24]);
      requestAnimationFrame(() => resultRef.current?.focus({ preventScroll: false }));
    };
    if (reduced()) {
      finish();
      return;
    }
    // Rullo breve (~1,3 s): i numeri rallentano e si fermano sull'estratto.
    setPhase('rolling');
    setResult(null);
    const seq = reelSequence(picked.number, pool.map((r) => r.number), 13);
    let t = 0;
    seq.forEach((n, i) => {
      t += 40 + i * i * 1.4;
      timers.current.push(
        window.setTimeout(() => {
          setDisplay(n);
          if (i % 3 === 0) navigator.vibrate?.(4);
          if (i === seq.length - 1) finish();
        }, t),
      );
    });
  };

  const set = (patch: Partial<Filters>) => drawFilters.set((cur) => ({ ...currentFilters(cur), ...patch }));
  const nFilters = activeFilterCount(f);

  return (
    <div className="page draw wrap">
      <header className="page-head">
        <h1 className="t-h1">Estrai una pastata</h1>
        <p className="t-muted">Una ricetta a caso, con o senza filtri.</p>
      </header>

      <div className="draw__layout">
        <section className="draw__machine" aria-labelledby="draw-status">
          <div className={`stage ${phase}`} aria-hidden="true">
            <Swoosh className="stage__swoosh" />
            <Mascot name="estrai" size={170} className="stage__seppia" />
            <div className="stage__num">
              <span className="stage__label">{phase === 'done' ? 'Estrazione in corso' : phase === 'rolling' ? 'Estrazione…' : 'Pronto'}</span>
              <BigNumber text={display ? numberText(display) : '???'} className="stage__digits" size="xl" />
            </div>
            <Mascot name="seppia" size={140} className="stage__scimmia" />
          </div>
          <p id="draw-status" className="sr-only" aria-live="polite">
            {phase === 'rolling' ? 'Estrazione in corso' : result ? (result.personal ? `Estratta una ricetta di Seppia: ${result.title}` : `Estratta la numero ${result.number}: ${result.title}`) : ''}
          </p>

          <div className="draw__mode" role="radiogroup" aria-label="Ricette da includere">
            <button type="button" role="radio" aria-checked={!useFilters} className={`seg ${!useFilters ? 'is-on' : ''}`} onClick={() => setUseFilters(false)}>
              Tutte <span className="t-data">{recipes.length}</span>
            </button>
            <button type="button" role="radio" aria-checked={useFilters} className={`seg ${useFilters ? 'is-on' : ''}`} onClick={() => setUseFilters(true)}>
              <SlidersHorizontal size={16} aria-hidden="true" /> Con filtri <span className="t-data">{useFilters ? pool.length : '·'}</span>
            </button>
          </div>

          <button type="button" className="btn btn--primary btn--xl draw__go" onClick={draw} disabled={!ready || phase === 'rolling'}>
            {phase === 'done' ? (
              <>
                <RotateCcw size={22} aria-hidden="true" /> Estrai di nuovo
              </>
            ) : (
              <>
                <Dices size={24} strokeWidth={1.8} aria-hidden="true" /> Estrai una pastata
              </>
            )}
          </button>
          <p className="t-small t-faint draw__note">
            {useFilters ? `${counted(pool.length, 'ricetta inclusa', 'ricette incluse')}.` : 'Tutte le ricette sono incluse.'} Le ultime estratte sono escluse.
          </p>
        </section>

        <section className="draw__result" aria-label="Risultato">
          {empty ? (
            <EmptyState title="Nessuna ricetta con questi filtri" pose="affamata">
              <p>Modifica un filtro e riprova.</p>
            </EmptyState>
          ) : result ? (
            <article className="draw-card">
              <div className="draw-card__visual reveal">
                <RecipeVisual recipe={result} size={40} eager />
              </div>
              <div className="draw-card__body">
                {result.personal && <SeppiaBadge />}
                <h2 className="t-h1" ref={resultRef} tabIndex={-1}>
                  {result.title}
                </h2>
                <p className="t-muted">{result.description}</p>
                <dl className="spec">
                  <RatingRow kind="cost" value={result.ratings.cost} />
                  <RatingRow kind="speed" value={result.ratings.speed} extra={`${result.times.total} min`} />
                  <RatingRow kind="complexity" value={result.ratings.complexity} />
                </dl>
                <div className="row-actions">
                  <Link to={`/ricette/${result.slug}`} className="btn btn--primary">
                    Apri la ricetta
                  </Link>
                  <Link to={`/ricette/${result.slug}/cucina`} className="btn btn--outline">
                    Cucina adesso
                  </Link>
                </div>
              </div>
            </article>
          ) : (
            <div className="draw__placeholder t-muted">
              <p>La ricetta estratta appare qui.</p>
            </div>
          )}
        </section>

        {useFilters && (
          <section className="draw__filters" aria-labelledby="draw-f">
            <div className="section-head">
              <h2 id="draw-f" className="t-h3">
                Filtri dell'estrazione
              </h2>
              {nFilters > 0 && (
                <button type="button" className="link-btn" onClick={() => drawFilters.set(EMPTY_FILTERS)}>
                  Azzera
                </button>
              )}
            </div>
            <FilterFields f={f} set={set} vocabulary={vocabulary} showCollections showProvenance />
          </section>
        )}
      </div>
    </div>
  );
}
