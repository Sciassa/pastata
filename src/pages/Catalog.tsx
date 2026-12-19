import { useEffect, useMemo, useState, useDeferredValue } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { ArrowRight, Search, SlidersHorizontal, X } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useCollections } from '@/state/collections';
import { CATEGORIES, DIETS, CATEGORY_LABELS } from '@/domain/constants';
import { activeFilterCount, applyFilters, EMPTY_FILTERS, filtersToParams, paramsToFilters, type Filters, type SortKey } from '@/domain/filters';
import { ingredientVocabulary } from '@/domain/pantry';
import { DIET_LABEL } from '@/domain/labels';
import { RecipeCard } from '@/components/RecipeCard';
import { Mascot } from '@/components/Brand';
import { FilterFields } from '@/components/Filters';
import { Sheet } from '@/components/Sheet';
import { EmptyState, SkeletonCards } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';

const SAVED = 'pastata:catalog-filters';
const SORTS: Array<[SortKey, string]> = [
  ['numero', 'Numero'],
  ['tempo', 'Più rapide'],
  ['costo', 'Più economiche'],
  ['complessita', 'Più semplici'],
  ['alfabetico', 'A–Z'],
];

export default function Catalog() {
  usePageTitle('Ricette');
  const { recipes, ready } = useCatalog();
  const { sets } = useCollections();
  const [params, setParams] = useSearchParams();
  const [sheet, setSheet] = useState(false);
  const focusSearch = Boolean((useLocation().state as { focusSearch?: boolean } | null)?.focusSearch);

  // Ripristina gli ultimi filtri se si arriva senza parametri (navigazione dal menu).
  useEffect(() => {
    if ([...params.keys()].length === 0) {
      const saved = sessionStorage.getItem(SAVED);
      if (saved) setParams(new URLSearchParams(saved), { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const f = useMemo(() => paramsToFilters(params, { categories: CATEGORIES, diets: DIETS }), [params]);
  const set = (patch: Partial<Filters>) => {
    const next = filtersToParams({ ...f, ...patch });
    sessionStorage.setItem(SAVED, next.toString());
    setParams(next, { replace: true });
  };
  const reset = () => {
    sessionStorage.removeItem(SAVED);
    setParams(filtersToParams(EMPTY_FILTERS), { replace: true });
  };

  const deferredF = useDeferredValue(f);
  const results = useMemo(() => applyFilters(recipes, deferredF, sets), [recipes, deferredF, sets]);
  // Le card si disegnano a blocchi: le prime subito, le altre mentre si scorre (in anticipo di ~800 px).
  // Il primo disegno resta leggero (ogni card ha un'illustrazione SVG) e non serve un pulsante "carica altro".
  const [shown, sentinelRef] = useProgressive(results.length);
  const vocabulary = useMemo(() => ingredientVocabulary(recipes), [recipes]);
  const nSeppia = useMemo(() => recipes.filter((r) => r.personal).length, [recipes]);
  const n = activeFilterCount(f) - (f.q.trim() ? 1 : 0);

  const activeChips: Array<{ label: string; clear: () => void }> = [
    ...f.ingredients.map((i) => ({ label: i, clear: () => set({ ingredients: f.ingredients.filter((x) => x !== i) }) })),
    ...(f.timeMax ? [{ label: `≤ ${f.timeMax} min`, clear: () => set({ timeMax: null }) }] : []),
    ...(f.availMax ? [{ label: f.availMax === 'A' ? 'Spesa semplice' : 'Niente sperimentali', clear: () => set({ availMax: null }) }] : []),
    ...(f.from ? [{ label: f.from === 'seppia' ? 'Le ricette di Seppia' : 'Ricettario originale', clear: () => set({ from: null }) }] : []),
    ...(f.costMax ? [{ label: `Costo ≤ ${f.costMax}`, clear: () => set({ costMax: null }) }] : []),
    ...(f.speedMin ? [{ label: `Velocità ≥ ${f.speedMin}`, clear: () => set({ speedMin: null }) }] : []),
    ...(f.complexityMax ? [{ label: `Complessità ≤ ${f.complexityMax}`, clear: () => set({ complexityMax: null }) }] : []),
    ...f.diets.map((d) => ({ label: DIET_LABEL[d], clear: () => set({ diets: f.diets.filter((x) => x !== d) }) })),
    ...f.categories.map((c) => ({ label: CATEGORY_LABELS[c], clear: () => set({ categories: f.categories.filter((x) => x !== c) }) })),
    ...(f.collection ? [{ label: { favorite: 'Preferite', to_try: 'Da provare', not_cooked: 'Mai cucinate' }[f.collection], clear: () => set({ collection: null }) }] : []),
  ];

  return (
    <div className="page catalog">
      <header className="page-head wrap">
        <h1 className="t-h1">Ricette</h1>
        <p className="t-muted">
          <span className="t-data">{ready ? recipes.length : '—'}</span> pastate da cucinare.
        </p>
        <Link to="/le-ricette-di-seppia" className="seppia-link">
          <Mascot name="seppia-testa" size={26} />
          <span>
            Le ricette di Seppia{nSeppia ? <span className="t-data"> · {nSeppia}</span> : null}
          </span>
          <ArrowRight size={16} strokeWidth={2.2} aria-hidden="true" />
        </Link>
      </header>

      <div className="catalog__layout wrap">
        <aside className="catalog__side" aria-label="Filtri">
          <FilterFields f={f} set={set} vocabulary={vocabulary} showCollections showProvenance />
          {n > 0 && (
            <button type="button" className="btn btn--ghost btn--block" onClick={reset}>
              Azzera filtri
            </button>
          )}
        </aside>

        <div className="catalog__main">
          <div className="toolbar">
            <label className="search">
              <Search size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">Cerca per nome o ingrediente</span>
              <input
                type="search"
                value={f.q}
                placeholder="Ricetta o ingrediente"
                autoFocus={focusSearch}
                enterKeyHint="search"
                onChange={(e) => set({ q: e.target.value })}
              />
              {f.q && (
                <button type="button" className="icon-btn icon-btn--sm" aria-label="Cancella ricerca" onClick={() => set({ q: '' })}>
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </label>
            <button type="button" className="btn btn--ghost toolbar__filters" onClick={() => setSheet(true)} aria-haspopup="dialog">
              <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden="true" /> Filtri{n ? <span className="badge">{n}</span> : null}
            </button>
            <label className="sort">
              <span className="sr-only">Ordina</span>
              <select value={f.sort} onChange={(e) => set({ sort: e.target.value as SortKey })}>
                {SORTS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {activeChips.length > 0 && (
            <div className="chip-row active-chips" aria-label="Filtri attivi">
              {activeChips.map((c) => (
                <button key={c.label} type="button" className="chip is-on chip--removable" onClick={c.clear} aria-label={`Rimuovi filtro ${c.label}`}>
                  {c.label} <X size={14} aria-hidden="true" />
                </button>
              ))}
              <button type="button" className="link-btn" onClick={reset}>
                Azzera
              </button>
            </div>
          )}

          <h2 className="sr-only">Risultati</h2>
          <p className="results-count t-small t-muted" aria-live="polite">
            {ready ? (results.length === 1 ? '1 ricetta' : `${results.length} ricette`) : 'Caricamento…'}
          </p>

          {!ready ? (
            <SkeletonCards n={6} />
          ) : results.length === 0 && f.collection === 'favorite' && activeFilterCount({ ...f, collection: null }) === 0 && !f.q ? (
            <EmptyState
              title="Ancora nessuna preferita"
              pose="preferiti"
              action={
                <button type="button" className="btn btn--ink" onClick={reset}>
                  Vedi tutte le ricette
                </button>
              }
            >
              <p>Tocca il cuore su una ricetta e la ritrovi qui.</p>
            </EmptyState>
          ) : results.length === 0 ? (
            <EmptyState
              title="Nessuna pastata con questi filtri"
              pose="affamata"
              action={
                <div className="row-actions">
                  <button type="button" className="btn btn--ink" onClick={reset}>
                    Azzera filtri
                  </button>
                  <Link to="/in-casa" className="btn btn--ghost">
                    Cerca per ingredienti
                  </Link>
                </div>
              }
            >
              <p>Togli un filtro alla volta: di solito il colpevole è il tempo massimo o un ingrediente.</p>
            </EmptyState>
          ) : (
            <div className="grid-cards">
              {results.slice(0, shown).map((r, i) => (
                <RecipeCard key={r.id} recipe={r} eager={i < 4} />
              ))}
              {shown < results.length && <span ref={sentinelRef} className="grid-cards__more" aria-hidden="true" />}
            </div>
          )}
        </div>
      </div>

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Filtri"
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={reset}>
              Azzera
            </button>
            <button type="button" className="btn btn--ink" onClick={() => setSheet(false)}>
              Mostra {results.length} {results.length === 1 ? 'ricetta' : 'ricette'}
            </button>
          </>
        }
      >
        <FilterFields f={f} set={set} vocabulary={vocabulary} showCollections showProvenance />
      </Sheet>
    </div>
  );
}

const FIRST_BATCH = 12;
const NEXT_BATCH = 24;
/** Quante card mostrare: le prime subito, poi altre quando la sentinella in fondo alla griglia si avvicina allo schermo. */
function useProgressive(total: number): [number, (el: HTMLElement | null) => void] {
  const [state, setState] = useState({ total, shown: Math.min(total, FIRST_BATCH) });
  // nuova lista (filtri cambiati): si riparte dal primo blocco
  if (state.total !== total) setState({ total, shown: Math.min(total, FIRST_BATCH) });
  const shown = state.total === total ? state.shown : Math.min(total, FIRST_BATCH);
  const [sentinel, setSentinel] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!sentinel || shown >= total) return;
    if (typeof IntersectionObserver !== 'function') {
      setState({ total, shown: total });
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setState((s) => (s.total === total ? { total, shown: Math.min(total, s.shown + NEXT_BATCH) } : s));
      },
      { rootMargin: '800px 0px' },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [sentinel, shown, total]);
  return [shown, setSentinel];
}
