import { Link } from 'react-router';
import { useCatalog } from '@/state/catalog';
import { useDiary, averageScore, formatDiaryDate } from '@/state/diary';
import { CATEGORY_LABELS, type Category } from '@/domain/constants';
import { SignedInOnly } from '@/components/Gate';
import { BigNumber, pad3 } from '@/components/Brand';
import { EmptyState, Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import { entryTitle } from './Diary';

export default function HallOfFame() {
  usePageTitle('Hall of Fame', { noindex: true });
  return (
    <div className="page wrap hof">
      <header className="page-head">
        <h1 className="t-h1">Hall of Fame</h1>
        <p className="t-muted">Calcolata solo dalle pastate del tuo diario: le tue e quelle che altri hanno condiviso con te.</p>
      </header>
      <SignedInOnly what="la Hall of Fame">
        <Board />
      </SignedInOnly>
    </div>
  );
}

const fmt = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 1 });

function Board() {
  const { status, entries } = useDiary();
  const { byId } = useCatalog();
  if (status !== 'ready') return <Loading />;
  if (entries.length === 0)
    return (
      <EmptyState
        title="Ancora niente da premiare"
        pose="riuscita"
        action={
          <Link to="/diario/nuova" className="btn btn--ink">
            Registra una pastata
          </Link>
        }
      >
        <p>Le classifiche nascono dalle pastate del tuo diario, con i voti di chi c'era. Nessun numero inventato.</p>
      </EmptyState>
    );

  const rated = entries
    .map((e) => ({ e, avg: averageScore(e) }))
    .filter((x): x is { e: (typeof entries)[number]; avg: number } => x.avg !== null)
    .sort((a, b) => b.avg - a.avg || a.e.number - b.e.number);

  const byRecipe = new Map<string, number>();
  for (const e of entries)
    if (e.recipeId) {
      const rid = byId.get(e.recipeId)?.id ?? e.recipeId; // vecchi id accorpati contano con la ricetta che resta
      byRecipe.set(rid, (byRecipe.get(rid) ?? 0) + 1);
    }
  const most = [...byRecipe.entries()]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const redo = entries.filter((e) => e.wouldRedo === 'si');
  // Il diario è già in ordine di data: i numeri sono per persona e tra ricordi miei e condivisi non si confrontano.
  const latest = entries.slice(0, 3);

  const cats = new Map<Category, number>();
  for (const e of entries) {
    const r = e.recipeId ? byId.get(e.recipeId) : undefined;
    if (r) cats.set(r.category, (cats.get(r.category) ?? 0) + 1);
  }
  const catList = [...cats.entries()].sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...catList.map(([, n]) => n));
  const allScores = entries.flatMap((e) => e.ratings.map((r) => r.score));

  const people = new Map<string, number[]>();
  for (const e of entries)
    for (const r of e.ratings) people.set(r.participant, [...(people.get(r.participant) ?? []), r.score]);

  return (
    <div className="hof__grid">
      <section className="hof__stat">
        <BigNumber text={pad3(entries.length)} size="lg" />
        <p className="t-small t-muted">
          {entries.length === 1 ? 'pastata registrata' : 'pastate registrate'}
        </p>
      </section>
      {allScores.length > 0 && (
        <section className="hof__stat">
          <BigNumber
            text={fmt(allScores.reduce((a, b) => a + b, 0) / allScores.length).replace(',', '.')}
            size="lg"
          />
          <p className="t-small t-muted">voto medio su {allScores.length} voti</p>
        </section>
      )}

      <section className="hof__block">
        <h2 className="t-h3">Le migliori</h2>
        {rated.length ? (
          <ol className="podium">
            {rated.slice(0, 5).map(({ e, avg }, i) => (
              <li key={e.id}>
                <span className="podium__pos t-data">{i + 1}</span>
                <Link to={`/diario/${e.id}`}>{entryTitle(e, byId)}</Link>
                <span className="t-data">{fmt(avg)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="t-muted t-small">Servono dei voti: si danno modificando una pastata del diario.</p>
        )}
      </section>

      <section className="hof__block">
        <h2 className="t-h3">Da rifare</h2>
        {redo.length ? (
          <ul className="plain-list">
            {redo.map((e) => (
              <li key={e.id}>
                <Link to={`/diario/${e.id}`}>
                  #{pad3(e.number)} {entryTitle(e, byId)}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="t-muted t-small">Nessuna segnata come “da rifare”, per ora.</p>
        )}
      </section>

      {most.length > 0 && (
        <section className="hof__block">
          <h2 className="t-h3">Le più cucinate</h2>
          <ul className="plain-list">
            {most.map(([id, n]) => (
              <li key={id}>
                {byId.get(id)?.title ?? id} <span className="t-data t-faint">×{n}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {people.size > 1 && (
        <section className="hof__block">
          <h2 className="t-h3">Chi vota più alto</h2>
          <ul className="plain-list">
            {[...people.entries()]
              .map(([p, s]) => [p, s.reduce((a, b) => a + b, 0) / s.length] as const)
              .sort((a, b) => b[1] - a[1])
              .map(([p, avg]) => (
                <li key={p}>
                  {p} <span className="t-data t-faint">{fmt(avg)}</span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {catList.length > 0 && (
        <section className="hof__block">
          <h2 className="t-h3">Per tipo</h2>
          <ul className="bars">
            {catList.map(([c, n]) => (
              <li key={c}>
                <span className="bars__label t-small">{CATEGORY_LABELS[c]}</span>
                <span className="bars__track" aria-hidden="true">
                  <span style={{ width: `${(n / maxCat) * 100}%` }} />
                </span>
                <span className="t-data t-small">{n}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="hof__block">
        <h2 className="t-h3">Le ultime</h2>
        <ul className="plain-list">
          {latest.map((e) => (
            <li key={e.id}>
              <Link to={`/diario/${e.id}`}>
                #{pad3(e.number)} {entryTitle(e, byId)}
              </Link>{' '}
              <span className="t-small t-faint">{formatDiaryDate(e)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
