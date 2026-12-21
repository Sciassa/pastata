import { useMemo, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { ArrowRight, BookOpen, Dices } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { readProfile } from '@/domain/settings';
import { CATEGORY_LABELS, type Category } from '@/domain/constants';
import type { Recipe } from '@/domain/schema';
import { RecipeVisual } from '@/components/RecipeVisual';
import { Mascot, RecipeMark, Wordmark } from '@/components/Brand';
import { RatingRow } from '@/components/Rating';
import { Minutes } from '@/components/RecipeCard';
import { CategoryIcon } from '@/components/CategoryIcon';
import { Swoosh } from '@/components/Swoosh';
import { SkeletonCards, ErrorState } from '@/components/States';
import { PASTA_LABEL } from '@/domain/labels';
import { usePageTitle } from '@/lib/usePageTitle';
import { seeded } from '@/domain/draw';
import primaPastataUrl from '@/assets/mascots/prima-pastata.svg';

/** Ricetta consigliata: scelta dal proprietario, altrimenti una al giorno (stabile per tutta la giornata). */
function useFeatured(recipes: Recipe[], featuredId: unknown): Recipe | undefined {
  return useMemo(() => {
    if (!recipes.length) return undefined;
    const chosen = typeof featuredId === 'string' ? recipes.find((r) => r.id === featuredId) : undefined;
    if (chosen) return chosen;
    const d = new Date();
    const rng = seeded(d.getFullYear() * 1000 + Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 864e5));
    const pool = recipes.filter((r) => r.source?.contentBasis !== 'title');
    return (pool.length ? pool : recipes)[Math.floor(rng() * (pool.length || recipes.length))];
  }, [recipes, featuredId]);
}

/**
 * Illustrazione del banner #001: un piatto di pasta generico, senza condimenti.
 * La ricetta della prima pastata non è nota, quindi l'illustrazione non ne suggerisce una.
 */
/** Illustrazione della prima pastata (crema di peperoni, speck croccante, robiola): disegno, non la foto vera. */
const STORY_ART = primaPastataUrl;

export default function HomePage() {
  usePageTitle();
  const { recipes, ready, error, settings } = useCatalog();
  const owner = readProfile(settings.profile).ownerName;
  const featured = useFeatured(recipes, (settings.featured as { id?: string } | undefined)?.id);

  const quick = useMemo(() => recipes.filter((r) => r.times.total <= 20).sort((a, b) => a.times.total - b.times.total).slice(0, 8), [recipes]);
  const nSeppia = useMemo(() => recipes.filter((r) => r.personal).length, [recipes]);
  const byCategory = useMemo(() => {
    const m = new Map<Category, number>();
    for (const r of recipes) m.set(r.category, (m.get(r.category) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [recipes]);

  if (error) return <div className="page"><ErrorState title="Il ricettario non si è caricato">{error}</ErrorState></div>;

  return (
    <div className="home">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__inner wrap">
          <div className="hero__text">
            <p className="kicker">Il ricettario di {owner}</p>
            <h1 id="hero-title" className="hero__title">
              <Wordmark height={96} className="hero__wordmark" />
            </h1>
            <p className="hero__sub">Ricette di pasta, veloci, sfiziose e da rifare insieme.</p>
            <div className="hero__ctas">
              <Link to="/estrai" className="btn btn--primary btn--xl btn--block hero__cta">
                <Dices size={26} strokeWidth={1.8} aria-hidden="true" />
                <span>Estrai una pastata</span>
                <ArrowRight size={24} strokeWidth={2} aria-hidden="true" className="btn__end" />
              </Link>
              <Link to="/ricette" className="btn btn--outline btn--xl btn--block hero__cta">
                <BookOpen size={24} strokeWidth={1.8} aria-hidden="true" />
                <span>Vai alle ricette</span>
              </Link>
            </div>
          </div>
          <div className="hero__scene">
            <Mascot name="cucinano-hero" size={2370} priority className="hero__mascots" alt="La seppia e la scimmietta cucinano insieme una padella di spaghetti" />
          </div>
        </div>
      </section>

      {/* Su desktop i due inviti stanno affiancati (vedi .home-duo): sul telefono restano uno sotto l'altro. */}
      <div className="wrap home-duo">
        <section className="home-block" aria-label="La prima pastata">
          <Link to="/la-nostra-storia" className="story-banner" aria-label="Pastata #001 — Dove tutto è iniziato">
            <span className="story-banner__art">
              <img src={STORY_ART} alt="" width={320} height={200} loading="lazy" decoding="async" />
              <Swoosh variant="banner" className="story-banner__swoosh" />
              <span className="story-banner__tag">Illustrazione</span>
            </span>
            <span className="story-banner__text">
              <span className="kicker kicker--red">Pastata #001 —</span>
              <span className="story-banner__title">Dove tutto è iniziato</span>
            </span>
            <ArrowRight size={26} strokeWidth={2} aria-hidden="true" className="story-banner__arrow" />
          </Link>
        </section>

        <section className="home-block" aria-label="Le ricette di Seppia">
          <Link to="/le-ricette-di-seppia" className="seppia-banner">
            <Mascot name="seppia" size={92} className="seppia-banner__mascot" />
            <span className="seppia-banner__text">
              <span className="kicker kicker--red">Il suo quaderno —</span>
              <span className="seppia-banner__title">Le ricette di Seppia</span>
              <span className="t-small t-muted">
                {nSeppia === 0 ? 'Le sue invenzioni, i suoi esperimenti, le sue pastate.' : nSeppia === 1 ? '1 ricetta, e il quaderno è appena iniziato.' : `${nSeppia} ricette, tutte sue.`}
              </span>
            </span>
            <ArrowRight size={26} strokeWidth={2} aria-hidden="true" className="story-banner__arrow" />
          </Link>
        </section>
      </div>

      <section className="wrap home-block" aria-labelledby="cat-title">
        <header className="block-head">
          <h2 id="cat-title" className="kicker">Esplora per categoria</h2>
          <Link to="/ricette" className="link-more">
            Tutte <ArrowRight size={16} strokeWidth={2.2} aria-hidden="true" />
          </Link>
        </header>
        {/* Il numero di categorie arriva al CSS: la griglia sceglie righe piene (una, oppure due bilanciate). */}
        <ul className="cat-tiles" role="list" style={{ '--n': byCategory.length, '--half': Math.ceil(byCategory.length / 2) } as CSSProperties}>
          {byCategory.map((c) => (
            <li key={c}>
              <Link to={`/ricette?cat=${c}`} className="cat-tile">
                <CategoryIcon category={c} size={36} className="cat-tile__icon" />
                <span className="cat-tile__name">{CATEGORY_LABELS[c]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Sui grandi schermi la pastata di oggi e le veloci stanno affiancate (vedi .home-feature). */}
      <div className="wrap home-feature">
        {featured ? (
          <section className="home-block home-feature__today" aria-labelledby="today-title">
            <header className="block-head">
              <h2 id="today-title" className="kicker">La pastata di oggi</h2>
            </header>
            <article className="today">
              <Link to={`/ricette/${featured.slug}`} className="today__visual" tabIndex={-1} aria-hidden="true">
                <RecipeVisual recipe={featured} decorative />
              </Link>
              <div className="today__body">
                <RecipeMark recipe={featured} />
                <h3 className="t-h2 today__title">
                  <Link to={`/ricette/${featured.slug}`}>{featured.title}</Link>
                </h3>
                <p className="t-muted prose today__desc">{featured.description}</p>
                <dl className="spec">
                  <RatingRow kind="cost" value={featured.ratings.cost} />
                  <RatingRow kind="speed" value={featured.ratings.speed} extra={`${featured.times.total} min`} />
                  <RatingRow kind="complexity" value={featured.ratings.complexity} />
                </dl>
                <Link to={`/ricette/${featured.slug}`} className="btn btn--outline">
                  Apri la ricetta <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
            </article>
          </section>
        ) : null}

        <section className="home-block home-feature__quick" aria-labelledby="quick-title">
          <header className="block-head">
            <h2 id="quick-title" className="kicker">Entro venti minuti</h2>
            <Link to="/ricette?minuti=20&ordine=tempo" className="link-more">
              Tutte <ArrowRight size={16} strokeWidth={2.2} aria-hidden="true" />
            </Link>
          </header>
          {ready ? (
            <ol className="quick-list" role="list">
              {quick.map((r) => (
                <li key={r.id}>
                  <Link to={`/ricette/${r.slug}`} className="quick-item">
                    <RecipeVisual recipe={r} decorative className="quick-item__visual" />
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
      </div>

      <section className="wrap home-block" aria-labelledby="pantry-title">
        <div className="pantry-cta">
          <div>
            <h2 id="pantry-title" className="t-h2">Cosa abbiamo in casa?</h2>
            <p className="t-muted prose">Scrivi cosa c'è in frigo e in dispensa: escono le pastate che si possono fare, e cosa manca.</p>
          </div>
          <div className="chip-row">
            {['limone', 'tonno', 'ceci', 'zucchine', 'uova', 'pomodorini'].map((i) => (
              <Link key={i} to={`/in-casa?ing=${encodeURIComponent(i)}`} className="chip">
                {i}
              </Link>
            ))}
          </div>
          <Link to="/in-casa" className="btn btn--outline">
            Apri la dispensa
          </Link>
        </div>
      </section>

      <footer className="site-footer wrap">
        <Mascot name="scimmia" size={48} />
        <div>
          <p className="t-small t-faint">
            Edizione 001 · 22.12.2026. Le ricette del ricettario riportano la loro fonte; testi riscritti, illustrazioni originali.
          </p>
          <nav className="site-footer__links t-small" aria-label="Altre pagine">
            <Link to="/le-ricette-di-seppia">Le ricette di Seppia</Link>
            <Link to="/la-nostra-storia">La nostra storia</Link>
            <Link to="/hall-of-fame">Hall of Fame</Link>
            <Link to="/in-casa">Cosa abbiamo in casa</Link>
            <Link to="/guida">Guida alla pastata</Link>
            <Link to="/profilo">Profilo e app</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
