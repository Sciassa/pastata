import { useMemo } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { readProfile } from '@/domain/settings';
import { CATEGORY_LABELS, type Category } from '@/domain/constants';
import type { Recipe } from '@/domain/schema';
import { RecipeVisual } from '@/components/RecipeVisual';
import { RecipeNumber, Mascot } from '@/components/Brand';
import { RatingRow } from '@/components/Rating';
import { RecipeCard, Minutes } from '@/components/RecipeCard';
import { SkeletonCards, ErrorState } from '@/components/States';
import { PASTA_LABEL } from '@/domain/labels';
import { usePageTitle } from '@/lib/usePageTitle';
import { seeded } from '@/domain/draw';

/** Ricetta consigliata: scelta dal proprietario, altrimenti una al giorno (stabile per tutta la giornata). */
function useFeatured(recipes: Recipe[], featuredId: unknown): Recipe | undefined {
  return useMemo(() => {
    if (!recipes.length) return undefined;
    const chosen = typeof featuredId === 'string' ? recipes.find((r) => r.id === featuredId) : undefined;
    if (chosen) return chosen;
    const d = new Date();
    const rng = seeded(d.getFullYear() * 1000 + Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 864e5));
    const pool = recipes.filter((r) => r.source.contentBasis !== 'title');
    return (pool.length ? pool : recipes)[Math.floor(rng() * (pool.length || recipes.length))];
  }, [recipes, featuredId]);
}

export default function HomePage() {
  usePageTitle();
  const { recipes, ready, error, settings } = useCatalog();
  const { status } = useAuth();
  const featured = useFeatured(recipes, (settings.featured as { id?: string } | undefined)?.id);

  const quick = useMemo(() => recipes.filter((r) => r.times.total <= 20).sort((a, b) => a.times.total - b.times.total).slice(0, 8), [recipes]);
  const cheap = useMemo(() => recipes.filter((r) => r.ratings.cost === 1 && r.id !== featured?.id).slice(0, 4), [recipes, featured]);
  const byCategory = useMemo(() => {
    const m = new Map<Category, number>();
    for (const r of recipes) m.set(r.category, (m.get(r.category) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [recipes]);

  if (error) return <div className="page"><ErrorState title="Il ricettario non si è caricato">{error}</ErrorState></div>;

  return (
    <div className="home">
      <section className="home-hero" aria-labelledby="hero-title">
        <div className="home-hero__intro wrap">
          <p className="home-hero__owner">
            Il ricettario di {readProfile(settings.profile).ownerName}{ready ? <> · <span className="t-data">{recipes.length}</span> ricette</> : null}
          </p>
          <Link to="/estrai" className="btn btn--primary btn--lg home-hero__draw">
            Estrai una pastata
          </Link>
        </div>

        {featured ? (
          <article className="poster wrap">
            <Link to={`/ricette/${featured.slug}`} className="poster__visual" tabIndex={-1} aria-hidden="true">
              <RecipeVisual recipe={featured} size={44} eager decorative />
            </Link>
            <div className="poster__body">
              <p className="poster__kicker">
                <RecipeNumber n={featured.number} height={14} />
                <span className="t-small t-muted">La pastata di oggi</span>
              </p>
              <h1 id="hero-title" className="t-display poster__title">
                <Link to={`/ricette/${featured.slug}`}>{featured.title}</Link>
              </h1>
              <p className="poster__desc prose t-muted">{featured.description}</p>
              <dl className="spec">
                <RatingRow kind="cost" value={featured.ratings.cost} />
                <RatingRow kind="speed" value={featured.ratings.speed} extra={`${featured.times.total} min`} />
                <RatingRow kind="complexity" value={featured.ratings.complexity} />
              </dl>
              <Link to={`/ricette/${featured.slug}`} className="btn btn--ink">
                Apri la ricetta <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
          </article>
        ) : (
          <div className="wrap">
            <h1 id="hero-title" className="sr-only">PASTATA?!</h1>
            <div className="poster poster--skeleton" aria-hidden="true" />
          </div>
        )}
      </section>

      <section className="band wrap" aria-labelledby="quick-title">
        <header className="band__head">
          <h2 id="quick-title" className="t-h2">Entro venti minuti</h2>
          <Link to="/ricette?minuti=20&ordine=tempo" className="link-more">
            Tutte
          </Link>
        </header>
        {ready ? (
          <ol className="quick-list" role="list">
            {quick.map((r) => (
              <li key={r.id}>
                <Link to={`/ricette/${r.slug}`} className="quick-item">
                  <RecipeVisual recipe={r} size={28} decorative className="quick-item__visual" />
                  <span className="quick-item__title">{r.title}</span>
                  <span className="quick-item__meta t-small t-faint">{PASTA_LABEL[r.pasta.shape]}</span>
                  <Minutes m={r.times.total} />
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <SkeletonCards n={3} />
        )}
      </section>

      <section className="band band--split wrap" aria-labelledby="pantry-title">
        <div className="pantry-cta">
          <h2 id="pantry-title" className="t-h1">Cosa abbiamo in casa?</h2>
          <p className="t-muted prose">Scrivi cosa c'è in frigo e in dispensa: ti mostriamo le pastate che puoi fare con quello, e cosa manca.</p>
          <div className="chip-row">
            {['limone', 'tonno', 'ceci', 'zucchine', 'uova', 'pomodorini'].map((i) => (
              <Link key={i} to={`/in-casa?ing=${encodeURIComponent(i)}`} className="chip">
                {i}
              </Link>
            ))}
          </div>
          <Link to="/in-casa" className="btn btn--ghost">
            Apri la dispensa
          </Link>
        </div>
        <div className="cheap">
          <h2 className="t-h3">Con quasi niente</h2>
          <p className="t-small t-faint">Costo: una stella su cinque.</p>
          <div className="grid-cards grid-cards--2">
            {cheap.map((r) => (
              <RecipeCard key={r.id} recipe={r} />
            ))}
          </div>
        </div>
      </section>

      <section className="band wrap" aria-labelledby="cat-title">
        <header className="band__head">
          <h2 id="cat-title" className="t-h2">Per tipo di pastata</h2>
        </header>
        <ul className="index-list" role="list">
          {byCategory.map(([c, n]) => (
            <li key={c}>
              <Link to={`/ricette?cat=${c}`} className="index-list__item">
                <span className="index-list__name">{CATEGORY_LABELS[c]}</span>
                <span className="index-list__count t-data">{n}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="band band--diary wrap" aria-labelledby="diary-title">
        <div className="diary-teaser">
          <Mascot pose="idle" size={120} animated className="diary-teaser__mascot" />
          <div>
            <h2 id="diary-title" className="t-h2">Il diario delle pastate</h2>
            <p className="t-muted prose">
              Le pastate cucinate davvero, con foto, voti e cosa avete cambiato. Si comincia dalla #001.
            </p>
            {status === 'member' ? (
              <Link to="/diario" className="btn btn--ink">
                Apri il diario
              </Link>
            ) : (
              <Link to="/diario" className="btn btn--ghost">
                {status === 'unconfigured' ? 'Com’è fatto il diario' : 'Accedi al diario'}
              </Link>
            )}
          </div>
        </div>
      </section>

      <footer className="site-footer wrap">
        <p className="t-small t-faint">
          Edizione 001 · 22.12.2026. Ogni ricetta riporta la sua fonte; testi riscritti, illustrazioni originali.
        </p>
        <nav className="site-footer__links t-small" aria-label="Altre pagine">
          <Link to="/hall-of-fame">Hall of Fame</Link>
          <Link to="/in-casa">Cosa abbiamo in casa</Link>
          <Link to="/profilo">Profilo e app</Link>
        </nav>
      </footer>
    </div>
  );
}
