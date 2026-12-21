import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Download, ImagePlus, LogOut, Pencil, Trash2, UserPlus } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import { useDiary, formatDiaryDate, averageScore } from '@/state/diary';
import { SignedInOnly } from '@/components/Gate';
import { Avatar } from '@/components/Avatar';
import { FriendPicker, linkedUsernames, sameSet, saveMemoryPeople, useFriends } from '@/components/FriendPicker';
import { PrivatePhoto } from '@/components/PrivatePhoto';
import { BigNumber, Mascot, pad3 } from '@/components/Brand';
import { Confirm, Sheet } from '@/components/Sheet';
import { EmptyState, Loading } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';
import { ACCEPTED, ImageError, prepareImage } from '@/lib/image';
import { entryTitle } from './Diary';
import { BackendError, type DiaryEntry, type DiaryPhoto, type DiaryRating, type MemoryPerson } from '@/lib/backend';

const REDO = { si: 'Sì, da rifare', no: 'No', forse: 'Forse, con qualche modifica' } as const;
const PERSON_STATUS: Record<MemoryPerson['status'], string> = { invited: 'invito in attesa', accepted: 'nel ricordo', declined: 'ha rifiutato' };

export default function DiaryEntryPage() {
  usePageTitle('Diario', { noindex: true });
  return (
    <div className="page wrap memory-page">
      <SignedInOnly>
        <Entry />
      </SignedInOnly>
    </div>
  );
}

/** Il nome sotto cui salvo il mio voto in un ricordo altrui: il mio nome, e se è già usato da un altro, con lo username. */
export function myRatingName(e: Pick<DiaryEntry, 'ratings'>, displayName: string, username: string | null): string {
  const taken = e.ratings.some((r) => !r.mine && r.participant === displayName);
  return taken && username ? `${displayName} (@${username})`.slice(0, 40) : displayName;
}

function Entry() {
  const { id = '' } = useParams();
  const { status, entries, removeLocal, upsertLocal, reload } = useDiary();
  const { byId } = useCatalog();
  const { backend, profile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [sharing, setSharing] = useState(false);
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
        <p>Forse è stata eliminata, oppure non è (più) condivisa con te.</p>
      </EmptyState>
    );
  const recipe = e.recipeId ? byId.get(e.recipeId) : undefined;
  const title = entryTitle(e, byId);
  const avg = averageScore(e);
  const accepted = e.people.filter((p) => p.status === 'accepted');
  const others = e.mine ? e.people : accepted.filter((p) => p.username !== profile?.username);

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
    <article className="entry memory">
      {fresh && (
        <div className="entry__fresh" role="status">
          <Mascot name="riuscita" size={240} animated />
          <p className="entry__fresh-text">Pastata registrata.</p>
        </div>
      )}
      <header className="entry__head memory__head">
        <p className="entry__number" aria-label={`Pastata numero ${e.number}`}>
          <BigNumber text={`#${pad3(e.number)}`} size="md" />
        </p>
        <h1 className="t-h1">{title}</h1>
        <p className="t-muted">
          {formatDiaryDate(e)}
          {e.servings ? ` · ${e.servings === 1 ? 'in solitaria' : `eravamo in ${e.servings}`}` : ''}
        </p>
        {!e.mine && e.owner && (
          <p className="memory__owner">
            <Avatar name={e.owner.avatar} size={32} />
            <span>
              Un ricordo di <strong>{e.owner.displayName}</strong> <span className="t-muted">@{e.owner.username}</span>, condiviso con te
            </span>
          </p>
        )}
        {e.mine && e.people.length === 0 && <p className="memory__private t-small t-muted">Privato: lo vedi solo tu.</p>}
        {e.mine && e.gift && <p className="pill">Fa parte del regalo: chi lo scarta lo riceve condiviso</p>}
        {recipe && (
          <p>
            <Link to={`/ricette/${recipe.slug}`}>Apri la ricetta n. {recipe.number}</Link>
          </p>
        )}
        {!e.recipeId && !e.customTitle && e.mine && <p className="t-small t-faint">Ricetta non ancora indicata: si può aggiungere modificando la voce.</p>}
      </header>

      <div className="memory__grid">
        <div className="memory__photos">
          {e.photos.length > 0 ? (
            <div className={`entry__photos ${e.photos.length === 1 ? 'is-single' : ''}`}>
              {e.photos.map((p, i) => (
                <figure key={p.id} className="entry__photo">
                  <PrivatePhoto photo={p} alt={p.caption ?? `Foto ${i + 1} della pastata #${pad3(e.number)}`} eager={i === 0} />
                  <figcaption className="entry__photo-actions">
                    <span className="t-small t-muted">{p.caption ?? (p.by && !p.mine ? `di @${p.by}` : p.mine && !e.mine ? 'tua' : '')}</span>
                    <button type="button" className="icon-btn icon-btn--sm" aria-label="Scarica foto" onClick={() => void download(p)}>
                      <Download size={16} aria-hidden="true" />
                    </button>
                    {(e.mine || p.mine) && (
                      <button type="button" className="icon-btn icon-btn--sm" aria-label="Elimina foto" onClick={() => setDelPhoto(p)}>
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <div className="memory__nophoto">
              <BigNumber text={`#${pad3(e.number)}`} size="lg" />
              <p className="t-small">Ancora nessuna foto di questa pastata.</p>
            </div>
          )}
          {!e.mine && <AddPhotos entry={e} onAdded={(photo) => upsertLocal({ ...e, photos: [...e.photos, photo] })} />}
        </div>

        <div className="memory__side">
          <dl className="entry__facts">
            {(e.participants.length > 0 || others.length > 0) && (
              <div>
                <dt>Chi c'era</dt>
                <dd>
                  {others.length > 0 && (
                    <ul className="memory__people" role="list">
                      {others.map((p) => (
                        <li key={p.username} className={`memory__person memory__person--${p.status}`}>
                          <Avatar name={p.avatar} size={30} />
                          <span>
                            {p.displayName} <span className="t-small t-muted">@{p.username}{e.mine ? ` · ${PERSON_STATUS[p.status]}` : ''}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {e.participants.length > 0 && <p>{e.participants.join(', ')}</p>}
                </dd>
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
                <dt>Cosa è cambiato</dt>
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

          {!e.mine && <MyVote entry={e} onSaved={(ratings) => upsertLocal({ ...e, ratings })} />}

          {e.mine ? (
            <div className="row-actions">
              <Link to={`/diario/${e.id}/modifica`} className="btn btn--ink">
                <Pencil size={16} aria-hidden="true" /> Modifica
              </Link>
              <button type="button" className="btn btn--ghost" onClick={() => setSharing(true)}>
                <UserPlus size={16} aria-hidden="true" /> {e.people.length ? 'Persone' : 'Invita amici'}
              </button>
              <button type="button" className="btn btn--ghost btn--danger-text" onClick={() => setConfirm(true)}>
                <Trash2 size={16} aria-hidden="true" /> Elimina
              </button>
            </div>
          ) : (
            <div className="row-actions">
              <button type="button" className="btn btn--ghost btn--danger-text" onClick={() => setLeaving(true)}>
                <LogOut size={16} aria-hidden="true" /> Esci dal ricordo
              </button>
            </div>
          )}
        </div>
      </div>

      {e.mine && sharing && <ShareSheet entry={e} onClose={() => setSharing(false)} onSaved={upsertLocal} />}

      <Confirm
        open={confirm}
        title={`Eliminare la pastata #${pad3(e.number)}?`}
        body={
          <>
            <p>Cancello il ricordo, i voti e le foto dallo spazio privato. Non si torna indietro.</p>
            {e.people.length > 0 && <p className="t-small t-muted">Sparisce anche dal diario delle persone con cui l'hai condiviso, con le foto che avevano aggiunto.</p>}
          </>
        }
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
        open={leaving}
        title="Uscire da questo ricordo?"
        body={
          <>
            <p>Sparisce dal tuo diario, insieme alle foto e al voto che ci hai messo tu.</p>
            <p className="t-small t-muted">Per {e.owner?.displayName ?? 'chi l’ha scritto'} il ricordo resta. Per rientrare servirà un nuovo invito.</p>
          </>
        }
        confirmLabel="Esci dal ricordo"
        danger
        onClose={() => setLeaving(false)}
        onConfirm={async () => {
          try {
            await backend!.leaveMemory(e.id);
            removeLocal(e.id);
            toast.show('Sei uscito dal ricordo.');
            navigate('/diario', { replace: true });
          } catch {
            toast.show('Non riuscito: controlla la connessione.', { tone: 'error' });
            setLeaving(false);
          }
        }}
      />
      <Confirm
        open={delPhoto !== null}
        title="Eliminare questa foto?"
        body={<p>La foto viene cancellata dallo spazio privato{e.people.length > 0 || !e.mine ? ', per tutte le persone del ricordo' : ''}.</p>}
        confirmLabel="Elimina"
        danger
        onClose={() => setDelPhoto(null)}
        onConfirm={async () => {
          if (!delPhoto) return;
          try {
            await backend!.deletePhoto(delPhoto);
            upsertLocal({ ...e, photos: e.photos.filter((p) => p.id !== delPhoto.id) });
          } catch (err) {
            toast.show('Eliminazione non riuscita.', { tone: 'error' });
            // Il ricordo può essere cambiato nel frattempo (revocato, eliminato): si rilegge.
            if (err instanceof BackendError && err.code !== 'unavailable') void reload();
          }
          setDelPhoto(null);
        }}
      />
    </article>
  );
}

/** Chi ha scritto il ricordo sceglie con quali amici condividerlo: invita i nuovi, toglie chi non c'è più. */
function ShareSheet({ entry, onClose, onSaved }: { entry: DiaryEntry; onClose: () => void; onSaved: (e: DiaryEntry) => void }) {
  const { backend } = useAuth();
  const toast = useToast();
  const friends = useFriends();
  const before = linkedUsernames(entry.people);
  const [selected, setSelected] = useState<string[]>(before);
  const [busy, setBusy] = useState(false);
  const removed = before.filter((u) => !selected.includes(u));
  const save = async () => {
    if (!backend) return;
    setBusy(true);
    try {
      const saved = await saveMemoryPeople(backend, entry, selected);
      // Voti e foto di chi è stato tolto spariscono con lui: vale ciò che dice il server.
      onSaved(saved);
      const added = selected.filter((u) => !before.includes(u)).length;
      toast.show(added ? (added === 1 ? 'Invito mandato.' : `${added} inviti mandati.`) : 'Persone aggiornate.');
      onClose();
    } catch (e) {
      toast.show(e instanceof BackendError && e.message && e.code !== 'unavailable' ? e.message : 'Non salvato: controlla la connessione.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Con chi condividi questo ricordo"
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Annulla
          </button>
          <button type="button" className="btn btn--primary" disabled={busy || friends === null || sameSet(before, selected)} onClick={() => void save()}>
            {busy ? 'Salvo…' : 'Salva'}
          </button>
        </>
      }
    >
      <div className="share-sheet">
        <p className="t-small t-muted">Chi inviti riceve una notifica. Se accetta, legge tutto il ricordo e può aggiungere foto e il suo voto. Nessun altro lo vede.</p>
        <FriendPicker friends={friends} linked={entry.people} selected={selected} onChange={setSelected} />
        {removed.length > 0 && (
          <p className="callout callout--warn t-small" role="status">
            {removed.length === 1 ? `@${removed[0]} non vedrà più questo ricordo` : `${removed.length} persone non vedranno più questo ricordo`}: spariscono anche le foto e i voti che avevano aggiunto.
          </p>
        )}
      </div>
    </Sheet>
  );
}

/** In un ricordo altrui metto (e cambio) solo il mio voto. */
function MyVote({ entry, onSaved }: { entry: DiaryEntry; onSaved: (r: DiaryRating[]) => void }) {
  const { backend, profile } = useAuth();
  const toast = useToast();
  const mine = entry.ratings.find((r) => r.mine);
  const [busy, setBusy] = useState(false);
  if (!backend || !profile) return null;
  const set = async (value: string) => {
    const score = value ? Number(value) : null;
    const name = mine?.participant ?? myRatingName(entry, profile.displayName, profile.username);
    // Si manda l'elenco intero: i voti degli altri restano com'erano (il server ignora comunque ciò che non è mio).
    const next: DiaryRating[] = [...entry.ratings.filter((r) => !r.mine), ...(score ? [{ participant: name, score, mine: true }] : [])];
    setBusy(true);
    try {
      await backend.setRatings(entry.id, next);
      onSaved(next.sort((a, b) => a.participant.localeCompare(b.participant, 'it')));
      toast.show(score ? 'Voto salvato.' : 'Voto tolto.');
    } catch {
      toast.show('Voto non salvato: controlla la connessione.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="my-vote">
      <label htmlFor="my-vote">Il tuo voto</label>
      <select id="my-vote" className="input input--short" value={mine?.score ?? ''} disabled={busy} onChange={(ev) => void set(ev.target.value)}>
        <option value="">—</option>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <span className="t-small t-muted">da 1 a 10: lo vedono le persone del ricordo</span>
    </div>
  );
}

/** Chi partecipa può aggiungere le sue foto (e poi eliminarle): ridotte e ripulite dai metadati prima di partire. */
function AddPhotos({ entry, onAdded }: { entry: DiaryEntry; onAdded: (p: DiaryPhoto) => void }) {
  const { backend } = useAuth();
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const add = async (files: FileList | null) => {
    if (!files || !backend) return;
    const list = [...files].slice(0, 6);
    let n = 0;
    for (const file of list) {
      setProgress(`Preparo ${++n} di ${list.length}…`);
      let previewUrl: string | undefined;
      try {
        const img = await prepareImage(file);
        previewUrl = img.previewUrl;
        setProgress(`Carico ${n} di ${list.length}…`);
        onAdded(await backend.uploadPhoto(entry.id, img.blob, { width: img.width, height: img.height, ext: img.ext }));
      } catch (e) {
        toast.show(e instanceof ImageError ? e.message : e instanceof BackendError && e.message && (e.code === 'quota' || e.code === 'invalid' || e.code === 'rate_limited') ? e.message : 'Foto non caricata: controlla la connessione e riprova.', { tone: 'error' });
        break;
      } finally {
        // L'anteprima temporanea non resta in memoria.
        if (previewUrl) URL.revokeObjectURL(previewUrl);
      }
    }
    setProgress(null);
  };
  return (
    <div className="memory__add">
      <button type="button" className="btn btn--ink" disabled={progress !== null} onClick={() => ref.current?.click()}>
        <ImagePlus size={18} aria-hidden="true" /> {progress ?? 'Aggiungi le tue foto'}
      </button>
      <input
        ref={ref}
        type="file"
        accept={ACCEPTED.join(',')}
        multiple
        hidden
        onChange={(ev) => {
          void add(ev.target.files);
          ev.target.value = '';
        }}
      />
      {__DEMO__ && <p className="t-small t-faint">Versione demo: le foto restano solo in questo browser.</p>}
    </div>
  );
}
