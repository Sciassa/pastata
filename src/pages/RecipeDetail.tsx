import { appUrl } from '@/lib/env';
import { useMemo } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { Bookmark, Check, ChefHat, ExternalLink, Heart, Minus, Pencil, Plus, Share2, ShoppingBasket } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useCollections } from '@/state/collections';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import { addToShopping } from '@/state/shopping';
import { CATEGORY_LABELS } from '@/domain/constants';
import type { Ingredient, Recipe } from '@/domain/schema';
import { scaleIngredients, formatQuantity, scalingNotes, servingsFromParam, clampServings, SERVINGS_DEFAULT, SERVINGS_MAX, SERVINGS_MIN } from '@/domain/scaling';
import { ALLERGEN_LABEL, AUDIT_LABEL, BASIS_LABEL, CUISINE_LABEL, DIET_LABEL, PASTA_LABEL, PLATFORM_LABEL, TECHNIQUE_LABEL } from '@/domain/labels';
import { RecipeVisual } from '@/components/RecipeVisual';
import { Mascot, RecipeMark } from '@/components/Brand';
import { AVAILABILITY_HINTS, AVAILABILITY_LABELS } from '@/domain/availability';
import { RatingRow } from '@/components/Rating';
import { RecipeCard } from '@/components/RecipeCard';
import { TechniqueGlyph } from '@/components/TechniqueGlyph';
import { EmptyState, Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';

const GROUPS: Array<[Ingredient['group'], string]> = [
  ['pasta', 'Pasta'],
  ['condimento', 'Condimento'],
  ['guarnizione', 'Per finire'],
  ['dispensa', 'Dalla dispensa'],
];

function related(all: Recipe[], r: Recipe): Recipe[] {
  const hero = new Set(r.visual.hero);
  return all
    .filter((x) => x.id !== r.id)
    .map((x) => ({
      x,
      s: (x.category === r.category ? 2 : 0) + x.visual.hero.filter((h) => hero.has(h)).length + (x.cuisine === r.cuisine ? 0.5 : 0) + (x.pasta.shape === r.pasta.shape ? 0.5 : 0),
    }))
    .filter((o) => o.s > 0)
    .sort((a, b) => b.s - a.s || a.x.number - b.x.number)
    .slice(0, 4)
    .map((o) => o.x);
}

export function shareRecipe(r: Recipe, toast: ReturnType<typeof useToast>) {
  const url = appUrl(`/ricette/${r.slug}`);
  const data = { title: `${r.title} — PASTATA?!`, text: r.personal ? `Una ricetta di Seppia: ${r.title}` : `Pastata n. ${r.number}: ${r.title}`, url };
  if (navigator.share) {
    navigator.share(data).catch(() => {});
    return;
  }
  navigator.clipboard
    ?.writeText(url)
    .then(() => toast.show('Link copiato.'))
    .catch(() => toast.show('Copia non riuscita: il link è nella barra degli indirizzi.', { tone: 'error' }));
}

export default function RecipeDetail() {
  const { slug = '' } = useParams();
  const { bySlug, byId, recipes, ready } = useCatalog();
  // Si arriva anche con l'identificativo (collegamenti interni): poi si passa all'indirizzo vero della ricetta.
  const recipe = bySlug.get(slug) ?? byId.get(slug);
  usePageTitle(recipe?.title ?? (ready ? 'Ricetta non trovata' : undefined));

  if (!ready) return <Loading label="Apro la ricetta" />;
  // Link a una ricetta poi accorpata: si apre quella che la sostituisce, con il suo indirizzo.
  if (recipe && recipe.slug !== slug) return <Navigate to={`/ricette/${recipe.slug}`} replace />;
  if (!recipe)
    return (
      <div className="page wrap">
        <EmptyState
          title="Questa ricetta non c'è"
          action={
            <Link to="/ricette" className="btn btn--ink">
              Torna alle ricette
            </Link>
          }
        >
          <p>Forse è stata archiviata o il link è sbagliato.</p>
        </EmptyState>
      </div>
    );
  return <Detail recipe={recipe} all={recipes} />;
}

function Detail({ recipe: r, all }: { recipe: Recipe; all: Recipe[] }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { has, toggle } = useCollections();
  const { can } = useAuth();
  const src = r.source;
  // Persone (M07): 1–8, default 2. Le dosi salvate sono quelle della fonte; la vista ricalcola sempre dalla base.
  const servings = servingsFromParam(params.get('porzioni'));
  const setServings = (n: number) => {
    const p = new URLSearchParams(params);
    const v = clampServings(n);
    if (v === SERVINGS_DEFAULT) p.delete('porzioni');
    else p.set('porzioni', String(v));
    setParams(p, { replace: true, preventScrollReset: true });
  };
  const ings = useMemo(() => scaleIngredients(r.ingredients, r.servings, servings), [r, servings]);
  const notes = useMemo(() => scalingNotes(r.ingredients, r.servings, servings), [r, servings]);
  const rel = useMemo(() => related(all, r), [all, r]);
  const fav = has('favorite', r.id);
  const toTry = has('to_try', r.id);
  const cooked = has('cooked', r.id);
  const archived = r.status === 'archived';

  const markCooked = async () => {
    await toggle('cooked', r.id);
    if (!cooked) {
      if (toTry) void toggle('to_try', r.id);
      toast.show('Segnata come cucinata.', can('diary') ? { action: { label: 'Al diario', run: () => navigate(`/diario/nuova?ricetta=${r.id}`) } } : {});
    }
  };

  return (
    <article className="page recipe">
      <header className="recipe-hero wrap">
        <div className="recipe-hero__visual">
          <RecipeVisual recipe={r} size={44} eager />
          <span className="recipe-hero__caption t-small t-faint">Illustrazione PASTATA?!, non una foto del piatto</span>
        </div>
        <div className="recipe-hero__body">
          <p className="recipe-hero__kicker">
            <RecipeMark recipe={r} />
            <span className="kicker">{CATEGORY_LABELS[r.category]}</span>
          </p>
          <h1 className="t-h1 recipe-hero__title">{r.title}</h1>
          {archived && <p className="pill">Archiviata</p>}
          <p className="recipe-hero__desc">{r.description}</p>
          {r.tags.includes('pastata-001') && (
            <p className="t-small">
              <Link to="/la-nostra-storia" className="link-more">
                Ispirata alla Pastata #001 · la nostra storia
              </Link>
            </p>
          )}
          <ul className="meta-list t-small" aria-label="In breve">
            <li>{PASTA_LABEL[r.pasta.shape]}</li>
            <li>{CUISINE_LABEL[r.cuisine] ?? r.cuisine}</li>
            <li title={AVAILABILITY_HINTS[r.availability.level]}>{AVAILABILITY_LABELS[r.availability.level]}</li>
            {r.diets.map((d) => (
              <li key={d}>{DIET_LABEL[d]}</li>
            ))}
          </ul>
          <dl className="spec">
            <RatingRow kind="cost" value={r.ratings.cost} />
            <RatingRow kind="speed" value={r.ratings.speed} extra={`${r.times.total} min`} />
            <RatingRow kind="complexity" value={r.ratings.complexity} />
          </dl>
          {r.editorial.complexityWhy && <p className="t-small t-muted recipe-hero__why">{r.editorial.complexityWhy}</p>}
          <dl className="times t-small">
            <div>
              <dt>Preparazione</dt>
              <dd className="t-data">{r.times.prep} min</dd>
            </div>
            <div>
              <dt>Cottura</dt>
              <dd className="t-data">{r.times.cook} min</dd>
            </div>
            {r.times.active != null && (
              <div>
                <dt>Mani in pasta</dt>
                <dd className="t-data">{r.times.active} min</dd>
              </div>
            )}
            <div>
              <dt>In tutto</dt>
              <dd className="t-data">{r.times.total} min</dd>
            </div>
          </dl>
          <p className="t-small t-faint times__note">
            {r.personal && !r.personal.manual.includes('total') ? 'Il totale è preparazione più cottura.' : "Il totale tiene conto delle cose che si fanno in parallelo mentre l'acqua bolle."}
          </p>
        </div>
      </header>

      <div className="action-bar wrap" role="group" aria-label="Azioni sulla ricetta">
        <Link to={`/ricette/${r.slug}/cucina${servings !== SERVINGS_DEFAULT ? `?porzioni=${servings}` : ''}`} className="btn btn--primary action-bar__main">
          <ChefHat size={18} strokeWidth={1.75} aria-hidden="true" /> Cucina adesso
        </Link>
        <button type="button" className={`tool ${fav ? 'is-on' : ''}`} aria-pressed={fav} onClick={() => void toggle('favorite', r.id)}>
          <Heart size={18} strokeWidth={1.75} fill={fav ? 'currentColor' : 'none'} aria-hidden="true" />
          <span>Preferita</span>
        </button>
        <button type="button" className={`tool ${toTry ? 'is-on' : ''}`} aria-pressed={toTry} onClick={() => void toggle('to_try', r.id)}>
          <Bookmark size={18} strokeWidth={1.75} fill={toTry ? 'currentColor' : 'none'} aria-hidden="true" />
          <span>Da provare</span>
        </button>
        <button type="button" className={`tool ${cooked ? 'is-on' : ''}`} aria-pressed={cooked} onClick={() => void markCooked()}>
          <Check size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Cucinata</span>
        </button>
        <button
          type="button"
          className="tool"
          onClick={() => {
            addToShopping(r.id, servings);
            toast.show(`Ingredienti per ${servings} aggiunti alla spesa.`, { action: { label: 'Apri', run: () => navigate('/spesa') } });
          }}
        >
          <ShoppingBasket size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Spesa</span>
        </button>
        <button type="button" className="tool" onClick={() => shareRecipe(r, toast)}>
          <Share2 size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>Condividi</span>
        </button>
        {r.personal && can('seppia') && (
          <Link to={`/le-ricette-di-seppia/${r.id}/modifica`} className="tool">
            <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Modifica</span>
          </Link>
        )}
        {!r.personal && can('editRecipes') && (
          <Link to={`/admin/ricette/${r.id}`} className="tool">
            <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Modifica</span>
          </Link>
        )}
      </div>

      <div className="recipe-body wrap">
        <section className="recipe-ings" aria-labelledby="h-ing">
          <div className="section-head">
            <h2 id="h-ing" className="t-h2">
              Ingredienti
            </h2>
            <div className="stepper" role="group" aria-label="Persone">
              <button type="button" className="icon-btn" aria-label="Una persona in meno" disabled={servings <= SERVINGS_MIN} onClick={() => setServings(servings - 1)}>
                <Minus size={18} aria-hidden="true" />
              </button>
              <output className="stepper__value" aria-live="polite">
                <span className="t-data">{servings}</span> {servings === 1 ? 'persona' : 'persone'}
              </output>
              <button type="button" className="icon-btn" aria-label="Una persona in più" disabled={servings >= SERVINGS_MAX} onClick={() => setServings(servings + 1)}>
                <Plus size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
          <label className="servings-slider">
            <span className="sr-only">Persone</span>
            <input
              type="range"
              min={SERVINGS_MIN}
              max={SERVINGS_MAX}
              step={1}
              value={servings}
              aria-valuetext={`${servings} ${servings === 1 ? 'persona' : 'persone'}`}
              onChange={(e) => setServings(Number(e.currentTarget.value))}
            />
          </label>
          <p className="t-small t-faint">
            {r.personal ? '' : r.audit?.servingsEstimated
              ? `Quantità della fonte; le porzioni (${r.servings}) sono una nostra stima, perché la fonte non le dichiara. `
              : ''}
            {servings === r.servings ? 'Sono le dosi originali della ricetta.' : `Ricalcolate dalle dosi originali (per ${r.servings}${r.audit?.servingsEstimated ? ', stimate' : ''}).`}{' '}
            Sale, pepe e “q.b.” restano a occhio; tempi e temperature non cambiano.
          </p>
          {notes.map((n) => (
            <p key={n} className="t-small t-muted">
              {n}
            </p>
          ))}
          {GROUPS.map(([g, label]) => {
            const list = ings.filter((i) => i.group === g);
            if (!list.length) return null;
            return (
              <div key={g} className="ing-group">
                <h3 className="ing-group__title">{label}</h3>
                <ul className="ing-list">
                  {list.map((i, k) => (
                    <li key={k} className={`ing ${i.optional ? 'ing--optional' : ''}`}>
                      <span className="ing__qty t-data">{formatQuantity(i.qty, i.unit, i.qtyMax)}</span>
                      <span className="ing__name">
                        {i.name}
                        {i.optional && <span className="ing__tag"> facoltativo</span>}
                        {i.note && <span className="ing__note t-small t-faint">{i.note}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {r.availability.special.length > 0 && (
            <div className="ing-group ing-special">
              <h3 className="ing-group__title">Da cercare</h3>
              <ul className="ing-special__list t-small">
                {r.availability.special.map((sp) => (
                  <li key={sp.name}>
                    <strong>{sp.name}</strong>
                    {sp.level === 'C' ? ' — negozio specializzato. ' : ' — supermercato ben fornito. '}
                    {sp.alternative ? `In alternativa: ${sp.alternative}.` : 'Nessuna alternativa che regga.'}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {r.pasta.alternatives.length > 0 && (
            <p className="t-small t-muted">
              Al posto di {PASTA_LABEL[r.pasta.shape].toLowerCase()}: {r.pasta.alternatives.map((a) => PASTA_LABEL[a].toLowerCase()).join(', ')}.
            </p>
          )}
          {r.equipment.length > 0 && (
            <div className="ing-group">
              <h3 className="ing-group__title">Attrezzatura</h3>
              <p className="t-small">{r.equipment.join(' · ')}</p>
            </div>
          )}
        </section>

        <section className="recipe-steps" aria-labelledby="h-steps">
          <h2 id="h-steps" className="t-h2">
            Procedimento
          </h2>
          <ol className="steps">
            {r.steps.map((s, i) => (
              <li key={i} className="step">
                <div className="step__glyph" title={TECHNIQUE_LABEL[s.technique]}>
                  <TechniqueGlyph technique={s.technique} size={40} />
                  <span className="step__n t-data">{String(i + 1).padStart(2, '0')}</span>
                </div>
                <div className="step__body">
                  <p className="step__technique t-small t-faint">
                    {TECHNIQUE_LABEL[s.technique]}
                    {s.minutes ? <span className="t-data"> · {s.minutes} min</span> : null}
                  </p>
                  <p className="step__text">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {(r.pairing.wine || r.pairing.beer || r.pairing.soft) && (
      <section className="band wrap" aria-labelledby="h-pair">
        <h2 id="h-pair" className="t-h2">
          Da bere
        </h2>
        <div className="pairings">
          {(
            [
              ['Vino', r.pairing.wine],
              ['Birra', r.pairing.beer],
              ['Senza alcol', r.pairing.soft],
            ] as const
          ).map(([k, p]) => p && (
            <div key={k} className="pairing">
              <p className="pairing__kind t-data t-faint">{k}</p>
              <p className="pairing__style">{p.style}</p>
              {p.why && <p className="pairing__why t-small t-muted">{p.why}</p>}
            </div>
          ))}
        </div>
        <p className="t-small t-faint">Suggerimenti di stile, non di marca. Un bicchiere accompagna, non sostituisce l'acqua.</p>
      </section>
      )}

      <section className="band wrap notes-grid" aria-label="Consigli">
        {r.substitutions.length > 0 && (
          <div>
            <h2 className="t-h3">{r.personal ? 'Varianti' : 'Sostituzioni'}</h2>
            <ul className="bullets">
              {r.substitutions.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>
        )}
        {r.mistakes.length > 0 && (
          <div>
            <h2 className="t-h3">Errori da evitare</h2>
            <ul className="bullets">
              {r.mistakes.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <h2 className="t-h3">Allergeni indicativi</h2>
          <p>{r.allergens.length ? r.allergens.map((a) => ALLERGEN_LABEL[a] ?? a).join(', ') : 'Nessuno dei principali, salvo tracce.'}</p>
          <p className="t-small t-faint">
            {r.personal ? (r.personal.manual.includes('allergens') ? 'Indicati da Seppia' : 'Ricavati dagli ingredienti') : 'Indicazione editoriale'}: controlla sempre le etichette dei prodotti che usi.
          </p>
          {r.foodSafety.length > 0 && (
            <ul className="bullets t-small">
              {r.foodSafety.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {r.personal && (
        <section className="band wrap source seppia-origin" aria-labelledby="h-seppia">
          <div className="seppia-origin__head">
            <Mascot name="seppia" size={64} />
            <div>
              <h2 id="h-seppia" className="t-h3">
                {r.personal.example ? 'Una ricetta di esempio' : 'Ricetta originale di Seppia'}
              </h2>
              <p className="t-small t-muted">
                {r.personal.example
                  ? 'Sta nella sezione di Seppia per iniziare il suo ricettario: può modificarla, farla sua o toglierla.'
                  : 'Scritta da Seppia, con le sue dosi e i suoi tempi. Non viene da una fonte esterna e non è passata dai controlli del ricettario.'}
              </p>
            </div>
          </div>
          {r.personal.story && <p className="prose seppia-origin__story">{r.personal.story}</p>}
          {r.personal.notes && <p className="prose t-muted">{r.personal.notes}</p>}
          {r.personal.link && (
            <p>
              <a href={r.personal.link} target="_blank" rel="noopener noreferrer nofollow" className="link-ext">
                Da dove è partita l’idea <ExternalLink size={14} aria-hidden="true" />
              </a>
            </p>
          )}
          <p className="t-small">
            <Link to="/le-ricette-di-seppia" className="link-more">
              Tutte le ricette di Seppia
            </Link>
          </p>
        </section>
      )}

      {src && (
        <section className="band wrap source" aria-labelledby="h-src">
          <h2 id="h-src" className="t-h3">
            Fonte
          </h2>
          <p>
            Ispirata a <strong>{r.originalTitle ?? r.title}</strong> di {src.author}
            {src.publication !== src.author ? ` (${src.publication})` : ''}, {PLATFORM_LABEL[src.platform]}.
          </p>
          <p>
            <a href={src.url} target="_blank" rel="noopener noreferrer nofollow" className="link-ext">
              Vai alla ricetta originale <ExternalLink size={14} aria-hidden="true" />
              <span className="t-small t-faint"> {src.domain}</span>
            </a>
          </p>
          <p className={`t-small ${src.contentBasis === 'title' ? 'basis-warn' : 't-muted'}`}>
            {BASIS_LABEL[src.contentBasis]}.{r.audit ? ` ${AUDIT_LABEL[r.audit.status]}.` : ''}
          </p>
          {r.editorial.adapted && <p className="t-small t-muted">Adattamento: {r.editorial.adapted}</p>}
          <p className="t-small t-faint">
            Testo riscritto da PASTATA?!; dosi originali per {r.servings} {r.servings === 1 ? 'porzione' : 'porzioni'}{r.audit?.servingsEstimated ? ' (porzioni stimate da noi, la fonte non le dichiara)' : ''}{r.editorial.estimated ? ', tempi e quantità in parte stimati' : ''}. Fonte controllata il{' '}
            <span className="t-data">{src.verifiedAt.split('-').reverse().join('.')}</span>.
          </p>
        </section>
      )}

      {rel.length > 0 && (
        <section className="band wrap" aria-labelledby="h-rel">
          <h2 id="h-rel" className="t-h2">
            Della stessa famiglia
          </h2>
          <div className="grid-cards">
            {rel.map((x) => (
              <RecipeCard key={x.id} recipe={x} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
