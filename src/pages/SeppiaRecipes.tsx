import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PenLine, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useCollections } from '@/state/collections';
import { useAuth } from '@/state/auth';
import { CATEGORIES, DIETS } from '@/domain/constants';
import { activeFilterCount, applyFilters, EMPTY_FILTERS, filtersToParams, paramsToFilters, type Filters, type SortKey } from '@/domain/filters';
import { ingredientVocabulary } from '@/domain/pantry';
import type { SeppiaListItem } from '@/lib/backend/types';
import { RecipeCard } from '@/components/RecipeCard';
import { FilterFields } from '@/components/Filters';
import { Sheet } from '@/components/Sheet';
import { Mascot } from '@/components/Brand';
import { EmptyState, SkeletonCards } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import { useProgressive } from '@/lib/useProgressive';
import { useSeppiaDelete } from '@/components/SeppiaDelete';

const SORTS: Array<[SortKey | 'recenti', string]> = [
  ['recenti', 'Più recenti'],
  ['tempo', 'Più rapide'],
  ['costo', 'Più economiche'],
  ['complessita', 'Più semplici'],
  ['alfabetico', 'A–Z'],
];

const STATE_LABEL = { draft: 'Bozza', published: 'Pubblicata', archived: 'Archiviata' } as const;

/** Le ricette di Seppia: pagina pubblica. Seppia vede in più le bozze e il pulsante per aggiungere una ricetta. */
export default function SeppiaRecipes() {
  usePageTitle('Le ricette di Seppia');
  const { recipes, ready: loaded, sync } = useCatalog();
  const { sets } = useCollections();
  const { can } = useAuth();
  const mine = can('seppia');
  const [params, setParams] = useSearchParams();
  const [sheet, setSheet] = useState(false);

  const all = useMemo(() => recipes.filter((r) => r.personal), [recipes]);
  // Le ricette di Seppia arrivano dal database, dopo il catalogo: prima di allora «nessuna» non sarebbe vero.
  const ready = loaded && (all.length > 0 || sync === 'synced' || sync === 'unavailable');
  const recent = params.get('ordine') === null;
  const f = useMemo(() => ({ ...paramsToFilters(params, { categories: CATEGORIES, diets: DIETS }), from: null }), [params]);
  const set = (patch: Partial<Filters>) => setParams(filtersToParams({ ...f, ...patch }), { replace: true });
  const reset = () => setParams(filtersToParams(EMPTY_FILTERS), { replace: true });
  const results = useMemo(() => {
    const list = applyFilters(all, f, sets);
    // Senza un ordine scelto: le ultime scritte per prime (i numeri delle ricette di Seppia crescono nel tempo).
    return recent && !f.q.trim() ? [...list].sort((a, b) => b.number - a.number) : list;
  }, [all, f, sets, recent]);
  const vocabulary = useMemo(() => ingredientVocabulary(all), [all]);
  const n = activeFilterCount(f) - (f.q.trim() ? 1 : 0);
  // Come nel catalogo: le prime card subito, le altre mentre si scorre. Il quaderno può crescere quanto vuole.
  const [shown, sentinelRef] = useProgressive(results.length);

  return (
    <div className="page seppia-page">
      <header className="seppia-head wrap">
        <Mascot name="seppia" size={132} animated priority className="seppia-head__mascot" alt="La seppia" />
        <div className="seppia-head__text">
          <h1 className="t-h1">Le ricette di Seppia</h1>
          <p className="t-muted t-small">
            {ready ? (
              <>
                <span className="t-data">{all.length}</span> {all.length === 1 ? 'ricetta' : 'ricette'}
              </>
            ) : (
              'Caricamento…'
            )}
          </p>
          {mine && all.length > 0 && (
            <Link to="/le-ricette-di-seppia/nuova" className="btn btn--primary seppia-head__new">
              <PenLine size={18} strokeWidth={1.9} aria-hidden="true" /> Aggiungi ricetta
            </Link>
          )}
        </div>
      </header>

      {mine && <Notebook />}

      <div className="wrap seppia-page__main">
        {all.length > 1 && (
          <div className="toolbar">
            <label className="search">
              <Search size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="sr-only">Cerca tra le ricette di Seppia</span>
              <input type="search" value={f.q} placeholder="Ricetta o ingrediente" enterKeyHint="search" onChange={(e) => set({ q: e.target.value })} />
              {f.q && (
                <button type="button" className="icon-btn icon-btn--sm" aria-label="Cancella ricerca" onClick={() => set({ q: '' })}>
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </label>
            <button type="button" className="btn btn--ghost toolbar__filters toolbar__filters--always" onClick={() => setSheet(true)} aria-haspopup="dialog">
              <SlidersHorizontal size={18} strokeWidth={1.75} aria-hidden="true" /> Filtri{n ? <span className="badge">{n}</span> : null}
            </button>
            <label className="sort">
              <span className="sr-only">Ordina</span>
              <select
                value={recent ? 'recenti' : f.sort}
                onChange={(e) => {
                  const p = filtersToParams(f);
                  if (e.target.value === 'recenti') p.delete('ordine');
                  else p.set('ordine', e.target.value);
                  setParams(p, { replace: true });
                }}
              >
                {SORTS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <h2 className="sr-only">Ricette pubblicate</h2>
        {!ready ? (
          <SkeletonCards n={3} />
        ) : all.length === 0 ? (
          <EmptyState
            title="Nessuna ricetta pubblicata"
            pose="chef"
            action={
              mine ? (
                <Link to="/le-ricette-di-seppia/nuova" className="btn btn--ink">
                  Aggiungi ricetta
                </Link>
              ) : (
                <Link to="/ricette" className="btn btn--ink">
                  Vai al ricettario
                </Link>
              )
            }
          />
        ) : results.length === 0 ? (
          <EmptyState
            title="Nessuna ricetta con questi filtri"
            pose="affamata"
            action={
              <button type="button" className="btn btn--ink" onClick={reset}>
                Azzera filtri
              </button>
            }
          />
        ) : (
          <>
            {(n > 0 || f.q.trim()) && (
              <p className="results-count t-small t-muted" aria-live="polite">
                {results.length === 1 ? '1 ricetta' : `${results.length} ricette`}
              </p>
            )}
            <div className="grid-cards">
              {results.slice(0, shown).map((r, i) => (
                <RecipeCard key={r.id} recipe={r} eager={i < 4} />
              ))}
              {shown < results.length && <span ref={sentinelRef} className="grid-cards__more" aria-hidden="true" />}
            </div>
          </>
        )}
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
        <FilterFields f={f} set={set} vocabulary={vocabulary} showCollections />
      </Sheet>
    </div>
  );
}

/** Il quaderno privato: bozze, modifiche in sospeso e ricette archiviate. Lo vede solo Seppia. */
function Notebook() {
  const { backend } = useAuth();
  const [items, setItems] = useState<SeppiaListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    if (!backend) return;
    setFailed(false);
    backend.seppia.list().then(setItems, () => setFailed(true));
  }, [backend]);
  useEffect(load, [load]);
  const del = useSeppiaDelete(load);

  if (failed)
    return (
      <section className="wrap seppia-notebook" aria-label="Bozze e modifiche">
        <p className="callout callout--warn">
          Bozze non caricate: controlla la connessione.{' '}
          <button type="button" className="link-btn" onClick={load}>
            Riprova
          </button>
        </p>
      </section>
    );
  // Nel quaderno stanno le ricette che chiedono attenzione: quelle pubblicate e a posto sono già nella griglia qui sotto.
  const open = (items ?? []).filter((i) => i.state !== 'published' || i.pending);
  if (!open.length) return null;
  return (
    <section className="wrap seppia-notebook" aria-labelledby="h-notebook">
      <h2 id="h-notebook" className="kicker">
        Bozze e modifiche
      </h2>
      <p className="t-small t-muted">Visibili solo a te.</p>
      <ul className="seppia-notebook__list" role="list">
        {open.map((i) => (
          <li key={i.id}>
            <Link to={`/le-ricette-di-seppia/${i.id}/modifica`} className="seppia-notebook__row">
              <span className="seppia-notebook__title">{i.title.trim() || 'Senza titolo'}</span>
              <span className={`pill ${i.state === 'draft' ? '' : 'pill--quiet'}`}>{i.state === 'published' ? 'Modifiche da pubblicare' : i.pending && i.state === 'archived' ? 'Archiviata, con modifiche' : STATE_LABEL[i.state]}</span>
              <span className="t-small t-faint seppia-notebook__date">{new Date(i.updatedAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</span>
            </Link>
            {/* Una ricetta pubblicata si elimina dall'editor: qui il cestino sembrerebbe buttare solo le modifiche. */}
            {i.state !== 'published' && (
              <button type="button" className="icon-btn seppia-notebook__del" aria-label={`Elimina ${i.state === 'draft' ? 'la bozza' : 'la ricetta'} ${i.title.trim() || 'Senza titolo'}`} onClick={() => del.ask(i)}>
                <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {del.sheet}
    </section>
  );
}
