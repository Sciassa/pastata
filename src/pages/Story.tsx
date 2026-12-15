import { useMemo } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Plus } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { useDiary, formatDiaryDate } from '@/state/diary';
import { readDedication, readStory, storyParts, FIRST_PASTATA_INGREDIENTS } from '@/domain/settings';
import { Mascot, pad3, type MascotName } from '@/components/Brand';
import { PrivatePhoto } from '@/components/PrivatePhoto';
import { SignInButton } from '@/components/Gate';
import { usePageTitle } from '@/lib/usePageTitle';
import primaPastataUrl from '@/assets/mascots/prima-pastata.svg';
import { entryTitle } from './Diary';

const INGREDIENT_ART: Record<(typeof FIRST_PASTATA_INGREDIENTS)[number], MascotName> = {
  'Crema di peperoni': 'ingrediente-peperone',
  'Speck croccante': 'ingrediente-speck',
  Burrata: 'ingrediente-burrata',
};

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
  const story = storyParts(readStory(settings.story).text);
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
          <h1 className="story-hero__title">La nostra storia</h1>
          {story.headline && <p className="story-hero__headline">{story.headline}</p>}
        </div>
        <div className="story-hero__art">
          <Mascot name="ricordo" size={600} priority className="story-hero__mascots" alt="La seppia e la scimmietta a tavola, davanti alla prima pastata" />
        </div>
      </header>

      {story.body.length > 0 && (
        <section className="wrap story-text" aria-label="Il racconto">
          {story.body.map((p, i) => (
            <p key={i} className={i === 0 ? 'story-text__lead' : undefined}>
              {p}
            </p>
          ))}
        </section>
      )}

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
                <img className="first__art" src={primaPastataUrl} alt="Illustrazione della prima pastata: crema di peperoni, speck croccante e burrata" width={320} height={200} loading="lazy" decoding="async" />
                <figcaption className="first__tag">Illustrazione, non la foto vera</figcaption>
              </>
            )}
          </figure>
          <div className="first__body">
            <p className="kicker kicker--red">Pastata #001</p>
            <h2 id="first-title" className="t-h1">Dove tutto è iniziato.</h2>
            <ul className="trio" role="list" aria-label="Gli ingredienti della prima pastata">
              {FIRST_PASTATA_INGREDIENTS.map((name) => (
                <li key={name} className="trio__item">
                  <Mascot name={INGREDIENT_ART[name]} size={64} className="trio__art" />
                  <span className="trio__name">{name}</span>
                </li>
              ))}
            </ul>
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

      {story.closing && (
        <section className="wrap story-closing" aria-label="La chiusa">
          <p>{story.closing}</p>
        </section>
      )}

      <section className="wrap story-block" aria-labelledby="tl-title">
        <h2 id="tl-title" className="kicker">Le tappe</h2>
        <ol className="timeline" role="list">
          <li className="timeline__item">
            <span className="timeline__when">All'inizio</span>
            <span className="timeline__what">A casa della zia di Seppia, la prima pastata.</span>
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
          <Mascot name="scimmia" size={104} className="story-dedication__mascot" />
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
