import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useCatalog } from '@/state/catalog';
import { matchPantry, ingredientVocabulary, BASE_PANTRY } from '@/domain/pantry';
import { RecipeVisual } from '@/components/RecipeVisual';
import { RecipeNumber } from '@/components/Brand';
import { Minutes } from '@/components/RecipeCard';
import { TagInput } from '@/components/Filters';
import { EmptyState, SkeletonCards } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';

const STARTERS = ['limone', 'tonno', 'pomodorini', 'zucchine', 'uova', 'pecorino', 'guanciale', 'ceci', 'ricotta', 'acciughe', 'pangrattato', 'burro'];

export default function Pantry() {
  usePageTitle('Cosa abbiamo in casa?');
  const { recipes, ready } = useCatalog();
  const [params, setParams] = useSearchParams();
  const have = params.getAll('ing').map((s) => s.toLowerCase().slice(0, 40)).slice(0, 12);
  const assumeBase = params.get('base') !== '0';
  const setHave = (next: string[]) => {
    const p = new URLSearchParams();
    next.forEach((n) => p.append('ing', n));
    if (!assumeBase) p.set('base', '0');
    setParams(p, { replace: true });
  };
  const vocabulary = useMemo(() => ingredientVocabulary(recipes), [recipes]);
  const results = useMemo(() => matchPantry(recipes, have, { assumeBase, limit: 24 }), [recipes, have, assumeBase]);
  const full = results.filter((m) => m.missingEssential.length === 0 && m.missing.length === 0);
  const rest = results.filter((m) => !full.includes(m));

  return (
    <div className="page wrap pantry">
      <header className="page-head">
        <h1 className="t-h1">Cosa abbiamo in casa?</h1>
        <p className="t-muted">Scrivi quello che c'è in frigo e in dispensa: ti dico cosa ci viene fuori, e cosa manca.</p>
      </header>

      <div className="pantry__input">
        <TagInput id="have" label="In casa ci sono" values={have} onChange={setHave} suggestions={vocabulary} placeholder="es. limone, tonno, zucchine" />
        {have.length === 0 && (
          <div className="chip-row" aria-label="Suggerimenti">
            {STARTERS.map((s) => (
              <button key={s} type="button" className="chip" onClick={() => setHave([...have, s])}>
                + {s}
              </button>
            ))}
          </div>
        )}
        <label className="switch">
          <input
            type="checkbox"
            checked={assumeBase}
            onChange={(e) => {
              const p = new URLSearchParams(params);
              if (e.target.checked) p.delete('base');
              else p.set('base', '0');
              setParams(p, { replace: true });
            }}
          />
          <span className="switch__track" aria-hidden="true" />
          <span>
            Do per scontati pasta, {BASE_PANTRY.slice(0, 4).join(', ')} e peperoncino
          </span>
        </label>
      </div>

      {!ready ? (
        <SkeletonCards n={3} />
      ) : have.length === 0 ? null : results.length === 0 ? (
        <EmptyState title="Niente che li usi" pose="affamata" action={<Link to="/estrai" className="btn btn--ink">Estrai a caso</Link>}>
          <p>Nessuna ricetta del catalogo contiene questi ingredienti. Prova con il nome più semplice (“pomodoro” invece di “passata di pomodoro datterino”).</p>
        </EmptyState>
      ) : (
        <>
          {full.length > 0 && (
            <section className="band" aria-labelledby="h-full">
              <h2 id="h-full" className="t-h2">
                Si fa subito
              </h2>
              <ul className="match-list">
                {full.map((m) => (
                  <MatchRow key={m.recipe.id} m={m} />
                ))}
              </ul>
            </section>
          )}
          {rest.length > 0 && (
            <section className="band" aria-labelledby="h-rest">
              <h2 id="h-rest" className="t-h2">
                {full.length ? 'Con qualcosa da prendere' : 'Ci manca poco'}
              </h2>
              <ul className="match-list">
                {rest.map((m) => (
                  <MatchRow key={m.recipe.id} m={m} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function MatchRow({ m }: { m: ReturnType<typeof matchPantry>[number] }) {
  const pct = Math.round(m.ratio * 100);
  return (
    <li className="match">
      <Link to={`/ricette/${m.recipe.slug}`} className="match__link">
        <span className="match__visual">
          <RecipeVisual recipe={m.recipe} size={28} decorative />
        </span>
        <span className="match__body">
          <span className="match__meta">
            <RecipeNumber n={m.recipe.number} height={10} />
            <Minutes m={m.recipe.times.total} />
          </span>
          <span className="match__title">{m.recipe.title}</span>
          <span className="match__bar" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </span>
          <span className="t-small t-muted">
            {m.have}/{m.total} ingredienti
            {m.missing.length > 0 && (
              <>
                {' · manca '}
                {m.missing.slice(0, 3).map((x, i) => (
                  <span key={x} className={m.missingEssential.includes(x) ? 'missing-essential' : undefined}>
                    {i ? ', ' : ''}
                    {x}
                  </span>
                ))}
                {m.missing.length > 3 ? ` e altri ${m.missing.length - 3}` : ''}
              </>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}
