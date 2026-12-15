import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useDiary, formatDiaryDate, averageScore } from '@/state/diary';
import { MembersOnly } from '@/components/Gate';
import { PrivatePhoto } from '@/components/PrivatePhoto';
import { BigNumber, pad3 } from '@/components/Brand';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import type { DiaryEntry } from '@/lib/backend';

export function entryTitle(e: DiaryEntry, byId: Map<string, { title: string }>): string {
  return e.customTitle ?? (e.recipeId ? byId.get(e.recipeId)?.title : undefined) ?? 'Ricetta da scrivere';
}

export default function Diary() {
  usePageTitle('Diario', { noindex: true });
  return (
    <div className="page wrap diary">
      <header className="page-head page-head--row">
        <div>
          <h1 className="t-h1">Diario delle pastate</h1>
          <p className="t-muted">Solo quelle cucinate davvero.</p>
        </div>
      </header>
      <MembersOnly>
        <DiaryList />
      </MembersOnly>
    </div>
  );
}

function DiaryList() {
  const { status, entries, error, reload } = useDiary();
  const { byId } = useCatalog();
  if (status === 'loading' || status === 'idle') return <Loading label="Apro il diario" />;
  if (status === 'error')
    return (
      <ErrorState title="Il diario non si è caricato" action={<button type="button" className="btn btn--ink" onClick={() => void reload()}>Riprova</button>}>
        <p>{error}</p>
      </ErrorState>
    );
  return (
    <>
      <div className="row-actions">
        <Link to="/diario/nuova" className="btn btn--primary">
          <Plus size={18} aria-hidden="true" /> Nuova pastata
        </Link>
        {entries.length > 0 && (
          <Link to="/hall-of-fame" className="btn btn--ghost">
            Hall of Fame
          </Link>
        )}
      </div>
      {entries.length === 0 ? (
        <EmptyState title="Ancora nessuna pastata registrata" pose="diario">
          <p>Quando ne cucinate una, segnatela qui: foto, chi c'era, voti, cosa avete cambiato.</p>
        </EmptyState>
      ) : (
        <ol className="archive" reversed>
          {entries.map((e) => {
            const avg = averageScore(e);
            const title = entryTitle(e, byId);
            return (
              <li key={e.id} className="archive__item">
                <Link to={`/diario/${e.id}`} className="archive__link">
                  <span className="archive__media">
                    {e.photos[0] ? (
                      <PrivatePhoto photo={e.photos[0]} alt="" sizes="(min-width: 900px) 33vw, 100vw" />
                    ) : (
                      <span className="archive__nophoto">
                        <BigNumber text={pad3(e.number)} size="md" />
                      </span>
                    )}
                  </span>
                  <span className="archive__body">
                    <span className="archive__number t-data">Pastata #{pad3(e.number)}</span>
                    <span className="archive__title">{title}</span>
                    <span className="t-small t-muted">
                      {formatDiaryDate(e)}
                      {avg !== null ? ` · media ${avg.toLocaleString('it-IT', { maximumFractionDigits: 1 })}/10` : ''}
                      {e.photos.length > 1 ? ` · ${e.photos.length} foto` : ''}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
