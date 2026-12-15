import { useMemo } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Plus } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { useDiary, formatDiaryDate } from '@/state/diary';
import { readDedication, readStory } from '@/domain/settings';
import { Mascot, pad3 } from '@/components/Brand';
import { Swoosh } from '@/components/Swoosh';
import { PrivatePhoto } from '@/components/PrivatePhoto';
import { SignInButton } from '@/components/Gate';
import { usePageTitle } from '@/lib/usePageTitle';
import { plateSvg } from '@/visual/plate';
import { entryTitle } from './Diary';

/** Piatto generico, senza condimenti: la ricetta della #001 non è nota e l'illustrazione non ne suggerisce una. */
const ART = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(plateSvg({ id: 'pastata-001-illustrazione', shape: 'spaghetti', sauce: 'olio', hero: [] }));

/**
 * "La nostra storia". Contiene solo ciò che è vero: il testo (modificabile dal proprietario),
 * le pastate davvero registrate nel diario, la data del regalo. La foto autentica della #001
 * resta nel diario privato e si vede solo dopo l'accesso.
 */
export default function StoryPage() {
  usePageTitle('La nostra storia', { noindex: true });
  const { settings, recipes } = useCatalog();
  const { status } = useAuth();
  const { entries } = useDiary();
  const story = readStory(settings.story);
  const ded = readDedication(settings.dedication);
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const member = status === 'member';
  const sorted = useMemo(() => [...entries].sort((a, b) => a.number - b.number), [entries]);
  const first = sorted.find((e) => e.number === 1);
  const firstPhoto = first?.photos[0];

  return (
    <article className="page story">
      <header className="story-hero wrap">
        <div className="story-hero__text">
          <p className="kicker">PASTATA?! · Edizione 001</p>
          <h1 className="t-display">La nostra storia</h1>
          <div className="story-hero__copy prose">
            {story.text.split(/\n{2,}/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </div>
        <div className="story-hero__art" aria-hidden="true">
          <Swoosh className="story-hero__swoosh" />
          <Mascot who="duo" size={520} className="story-hero__mascots" />
        </div>
      </header>

      <section className="wrap story-block" aria-labelledby="first-title">
        <div className="first">
          <figure className="first__media">
            {member && firstPhoto ? (
              <>
                <PrivatePhoto photo={firstPhoto} alt="La prima pastata, foto originale" sizes="(min-width: 900px) 40vw, 100vw" />
                <figcaption className="first__tag first__tag--real">Foto originale</figcaption>
              </>
            ) : (
              <>
                <img src={ART} alt="" width={400} height={400} loading="lazy" decoding="async" />
                <figcaption className="first__tag">Illustrazione, non la foto vera</figcaption>
              </>
            )}
          </figure>
          <div className="first__body">
            <p className="kicker kicker--red">Pastata #001</p>
            <h2 id="first-title" className="t-h1">Dove tutto è iniziato.</h2>
            {member ? (
              first ? (
                <>
                  <p className="t-muted">
                    {entryTitle(first, byId)} · {formatDiaryDate(first)}
                  </p>
                  <Link to={`/diario/${first.id}`} className="btn btn--primary">
                    Apri nel diario <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                </>
              ) : (
                <p className="t-muted">La #001 non è ancora nel diario: si aggiunge con la sua foto.</p>
              )
            ) : (
              <>
                <p className="t-muted">La foto vera della prima pastata sta nel diario privato. Si vede dopo l'accesso.</p>
                {status === 'guest' && <SignInButton next="/la-nostra-storia" className="btn btn--outline" />}
              </>
            )}
          </div>
        </div>
      </section>

      <section className="wrap story-block" aria-labelledby="tl-title">
        <h2 id="tl-title" className="kicker">Le tappe</h2>
        <ol className="timeline" role="list">
          <li className="timeline__item">
            <span className="timeline__when">All'inizio</span>
            <span className="timeline__what">Una cena a casa della zia di Seppia. Nascono le pastate.</span>
          </li>
          {member && sorted.length > 0 ? (
            sorted.map((e) => (
              <li key={e.id} className="timeline__item">
                <span className="timeline__when">#{pad3(e.number)}</span>
                <Link to={`/diario/${e.id}`} className="timeline__what">
                  {entryTitle(e, byId)} <span className="t-faint">· {formatDiaryDate(e)}</span>
                </Link>
              </li>
            ))
          ) : (
            <li className="timeline__item">
              <span className="timeline__when">#001 →</span>
              <span className="timeline__what">Le pastate fatte davvero, una per una, stanno nel diario.</span>
            </li>
          )}
          <li className="timeline__item timeline__item--gift">
            <span className="timeline__when">22.12.2026</span>
            <span className="timeline__what">PASTATA?!, il ricettario. Regalo di Natale.</span>
          </li>
          <li className="timeline__item timeline__item--next">
            <span className="timeline__when">Prossima</span>
            <Link to="/estrai" className="timeline__what">
              Da estrarre. <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </li>
        </ol>
        <div className="row-actions">
          {member ? (
            <Link to="/diario/nuova" className="btn btn--outline">
              <Plus size={18} aria-hidden="true" /> Aggiungi un ricordo
            </Link>
          ) : null}
          <Link to="/diario" className="btn btn--ghost">
            Vai al diario
          </Link>
        </div>
      </section>

      <section className="wrap story-block" aria-labelledby="ded-title">
        <div className="story-dedication">
          <Mascot who="scimmia" pose="cheer" size={96} className="story-dedication__mascot" />
          <div>
            <h2 id="ded-title" className="kicker">Una riga di Pietro</h2>
            <div className="story-dedication__text">
              {ded.text.replace('{n}', String(recipes.length)).split('\n').map((l, i) => (
                <p key={i}>{l}</p>
              ))}
            </div>
            {ded.signature ? <p className="t-small t-muted">— {ded.signature}</p> : null}
          </div>
        </div>
      </section>
    </article>
  );
}
