import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { cleanHave, pantryStore } from '@/state/pantry';
import { useStore } from '@/state/storage';
import { pullPersonalState } from '@/state/sync';
import { matchPantry, ingredientVocabulary, BASE_PANTRY } from '@/domain/pantry';
import { RecipeVisual } from '@/components/RecipeVisual';
import { RecipeMark } from '@/components/Brand';
import { Minutes } from '@/components/RecipeCard';
import { TagInput } from '@/components/Filters';
import { EmptyState, SkeletonCards } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import { plural } from '@/domain/text';

const STARTERS = ['limone', 'tonno', 'pomodorini', 'zucchine', 'uova', 'pecorino', 'guanciale', 'ceci', 'ricotta', 'acciughe', 'pangrattato', 'burro'];

export default function Pantry() {
  usePageTitle('Cosa abbiamo in casa?');
  const { recipes, ready } = useCatalog();
  const [params, setParams] = useSearchParams();
  const { status } = useAuth();
  const { have, assumeBase } = useStore(pantryStore);
  // Un link con ?ing=… (dalla home, o condiviso) dice che cosa c'è in casa: lo si adotta e l'indirizzo torna pulito.
  // Da lì in poi l'elenco sta sul dispositivo e, per chi ha fatto l'accesso, segue l'account.
  useEffect(() => {
    if (!params.has('ing') && !params.has('base')) return;
    pantryStore.set((p) => ({ have: params.has('ing') ? cleanHave(params.getAll('ing')) : p.have, assumeBase: params.has('base') ? params.get('base') !== '0' : p.assumeBase }));
    setParams({}, { replace: true });
  }, [params, setParams]);
  // «In casa» si legge dal server solo quando si apre questa pagina, una volta per sessione.
  useEffect(() => {
    if (status === 'user') void pullPersonalState('pantry');
  }, [status]);
  const setHave = (next: string[]) => pantryStore.set((p) => ({ ...p, have: cleanHave(next) }));
  const vocabulary = useMemo(() => ingredientVocabulary(recipes), [recipes]);
  const results = useMemo(() => matchPantry(recipes, have, { assumeBase, limit: 24 }), [recipes, have, assumeBase]);
  const full = results.filter((m) => m.missingEssential.length === 0 && m.missing.length === 0);
  const rest = results.filter((m) => !full.includes(m));

  return (
    <div className="page wrap pantry">
      <header className="page-head">
        <h1 className="t-h1">Cosa abbiamo in casa?</h1>
        <p className="t-muted">Inserisci gli ingredienti che hai per trovare le ricette adatte.</p>
      </header>

      <div className="pantry__input">
        <TagInput id="have" label="Ingredienti" values={have} onChange={setHave} suggestions={vocabulary} placeholder="es. limone, tonno, zucchine" />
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
            onChange={(e) => pantryStore.set((p) => ({ ...p, assumeBase: e.target.checked }))}
          />
          <span className="switch__track" aria-hidden="true" />
          <span>
            Sono già inclusi pasta, {BASE_PANTRY.slice(0, 4).join(', ')} e peperoncino
          </span>
        </label>
      </div>

      {!ready ? (
        <SkeletonCards n={3} />
      ) : have.length === 0 ? null : results.length === 0 ? (
        <EmptyState title="Nessuna ricetta" pose="affamata" action={<Link to="/estrai" className="btn btn--ink">Estrai a caso</Link>}>
          <p>Nessuna ricetta contiene questi ingredienti. Prova con nomi più semplici, per esempio “pomodoro”.</p>
        </EmptyState>
      ) : (
        <>
          {full.length > 0 && (
            <section className="band" aria-labelledby="h-full">
              <h2 id="h-full" className="t-h2">
                Hai tutto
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
                {full.length ? 'Manca qualche ingrediente' : 'Manca poco'}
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
            <RecipeMark recipe={m.recipe} compact />
            <Minutes m={m.recipe.times.total} />
          </span>
          <span className="match__title">{m.recipe.title}</span>
          <span className="match__bar" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </span>
          <span className="t-small t-muted">
            {m.have}/{m.total} {plural(m.total, 'ingrediente', 'ingredienti')}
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
