import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Download, Pencil, Trash2 } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import { useDiary, formatDiaryDate, averageScore } from '@/state/diary';
import { MembersOnly } from '@/components/Gate';
import { PrivatePhoto } from '@/components/PrivatePhoto';
import { BigNumber, Mascot, pad3 } from '@/components/Brand';
import { Confirm } from '@/components/Sheet';
import { EmptyState, Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import { entryTitle } from './Diary';
import type { DiaryPhoto } from '@/lib/backend';

const REDO = { si: 'Sì, da rifare', no: 'No', forse: 'Forse, con qualche modifica' } as const;

export default function DiaryEntryPage() {
  usePageTitle('Diario', { noindex: true });
  return (
    <div className="page wrap page--narrow">
      <MembersOnly>
        <Entry />
      </MembersOnly>
    </div>
  );
}

function Entry() {
  const { id = '' } = useParams();
  const { status, entries, removeLocal, upsertLocal } = useDiary();
  const { byId } = useCatalog();
  const { backend, user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const [delPhoto, setDelPhoto] = useState<DiaryPhoto | null>(null);
  const location = useLocation();
  // Il "Pastata registrata." si vede solo all'arrivo dal salvataggio: lo stato si toglie subito dalla cronologia,
  // così un refresh o il tasto indietro non lo ripropongono.
  const [fresh] = useState(() => (location.state as { fresh?: boolean } | null)?.fresh === true);
  useEffect(() => {
    if ((location.state as { fresh?: boolean } | null)?.fresh) navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);
  if (status !== 'ready') return <Loading label="Apro la pastata" />;
  const e = entries.find((x) => x.id === id);
  if (!e)
    return (
      <EmptyState title="Pastata non trovata" action={<Link to="/diario" className="btn btn--ink">Diario</Link>}>
        <p>Forse è stata eliminata.</p>
      </EmptyState>
    );
  const recipe = e.recipeId ? byId.get(e.recipeId) : undefined;
  const title = entryTitle(e, byId);
  const canEdit = can('editRecipes') || e.createdBy === user?.id;
  const avg = averageScore(e);

  const download = async (p: DiaryPhoto) => {
    try {
      const url = await backend!.photoUrl(p.path, 60);
      const blob = await (await fetch(url)).blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pastata-${pad3(e.number)}-${p.id.slice(0, 6)}.${p.path.endsWith('.jpg') ? 'jpg' : 'webp'}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch {
      toast.show('Download non riuscito.', { tone: 'error' });
    }
  };

  return (
    <article className="entry">
      {fresh && (
        <div className="entry__fresh" role="status">
          <Mascot name="riuscita" size={240} animated />
          <p className="entry__fresh-text">Pastata registrata.</p>
        </div>
      )}
      <header className="entry__head">
        <p className="entry__number" aria-label={`Pastata numero ${e.number}`}>
          <BigNumber text={`#${pad3(e.number)}`} size="md" />
        </p>
        <h1 className="t-h1">{title}</h1>
        <p className="t-muted">{formatDiaryDate(e)}</p>
        {recipe && (
          <p>
            <Link to={`/ricette/${recipe.slug}`}>Apri la ricetta n. {recipe.number}</Link>
          </p>
        )}
        {!e.recipeId && !e.customTitle && <p className="t-small t-faint">Ricetta non ancora indicata: si può aggiungere modificando la voce.</p>}
      </header>

      {e.photos.length > 0 && (
        <div className={`entry__photos ${e.photos.length === 1 ? 'is-single' : ''}`}>
          {e.photos.map((p, i) => (
            <figure key={p.id} className="entry__photo">
              <PrivatePhoto photo={p} alt={p.caption ?? `Foto ${i + 1} della pastata #${pad3(e.number)}`} eager={i === 0} />
              <figcaption className="entry__photo-actions">
                {p.caption && <span className="t-small t-muted">{p.caption}</span>}
                <button type="button" className="icon-btn icon-btn--sm" aria-label="Scarica foto" onClick={() => void download(p)}>
                  <Download size={16} aria-hidden="true" />
                </button>
                {(can('editRecipes') || p.createdBy === user?.id) && (
                  <button type="button" className="icon-btn icon-btn--sm" aria-label="Elimina foto" onClick={() => setDelPhoto(p)}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      <dl className="entry__facts">
        {e.participants.length > 0 && (
          <div>
            <dt>Chi c'era</dt>
            <dd>{e.participants.join(', ')}</dd>
          </div>
        )}
        {e.ratings.length > 0 && (
          <div>
            <dt>Voti</dt>
            <dd>
              <ul className="scores">
                {e.ratings.map((r) => (
                  <li key={r.participant}>
                    <span>{r.participant}</span> <span className="t-data">{r.score}/10</span>
                  </li>
                ))}
              </ul>
              {avg !== null && e.ratings.length > 1 && <p className="t-small t-muted">Media {avg.toLocaleString('it-IT', { maximumFractionDigits: 1 })}</p>}
            </dd>
          </div>
        )}
        {e.wouldRedo && (
          <div>
            <dt>Da rifare?</dt>
            <dd>{REDO[e.wouldRedo]}</dd>
          </div>
        )}
        {e.changes && (
          <div>
            <dt>Cosa abbiamo cambiato</dt>
            <dd className="pre">{e.changes}</dd>
          </div>
        )}
        {e.notes && (
          <div>
            <dt>Note</dt>
            <dd className="pre">{e.notes}</dd>
          </div>
        )}
      </dl>

      {canEdit && (
        <div className="row-actions">
          <Link to={`/diario/${e.id}/modifica`} className="btn btn--ink">
            <Pencil size={16} aria-hidden="true" /> Modifica
          </Link>
          <button type="button" className="btn btn--ghost btn--danger-text" onClick={() => setConfirm(true)}>
            <Trash2 size={16} aria-hidden="true" /> Elimina
          </button>
        </div>
      )}

      <Confirm
        open={confirm}
        title={`Eliminare la pastata #${pad3(e.number)}?`}
        body={<p>Cancello la voce, i voti e le foto dallo spazio privato. Non si torna indietro.</p>}
        confirmLabel="Elimina"
        danger
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          try {
            await backend!.deleteDiaryEntry(e.id);
            removeLocal(e.id);
            toast.show('Pastata eliminata.');
            navigate('/diario', { replace: true });
          } catch {
            toast.show('Eliminazione non riuscita.', { tone: 'error' });
            setConfirm(false);
          }
        }}
      />
      <Confirm
        open={delPhoto !== null}
        title="Eliminare questa foto?"
        body={<p>La foto viene cancellata dallo spazio privato.</p>}
        confirmLabel="Elimina"
        danger
        onClose={() => setDelPhoto(null)}
        onConfirm={async () => {
          if (!delPhoto) return;
          try {
            await backend!.deletePhoto(delPhoto);
            upsertLocal({ ...e, photos: e.photos.filter((p) => p.id !== delPhoto.id) });
          } catch {
            toast.show('Eliminazione non riuscita.', { tone: 'error' });
          }
          setDelPhoto(null);
        }}
      />
    </article>
  );
}
