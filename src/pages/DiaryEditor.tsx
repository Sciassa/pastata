import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Camera, ImagePlus, RotateCcw, X } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import { useDiary } from '@/state/diary';
import { SignedInOnly } from '@/components/Gate';
import { FriendPicker, linkedUsernames, sameSet, saveMemoryPeople, useFriends } from '@/components/FriendPicker';
import { PrivatePhoto } from '@/components/PrivatePhoto';
import { StorageNotice } from '@/components/StorageNotice';
import { TagInput } from '@/components/Filters';
import { Loading, EmptyState } from '@/components/States';
import { numberText, pad3 } from '@/components/Brand';
import { SERVINGS_MAX, SERVINGS_MIN } from '@/domain/diary';
import { usePageTitle } from '@/lib/usePageTitle';
import { prepareImage, formatBytes, ImageError, ACCEPTED, type PreparedImage } from '@/lib/image';
import { BackendError, type DiaryEntry, type DiaryEntryInput, type DiaryRating, type StorageInfo } from '@/lib/backend';

type Precision = DiaryEntry['datePrecision'];

interface QueuedPhoto {
  key: string;
  name: string;
  state: 'preparing' | 'ready' | 'uploading' | 'done' | 'error';
  progress: number;
  prepared?: PreparedImage;
  error?: string;
}

export default function DiaryEditor() {
  const { id } = useParams();
  usePageTitle(id ? 'Modifica pastata' : 'Nuova pastata', { noindex: true });
  return (
    <div className="page wrap memory-editor">
      <SignedInOnly>
        <Editor id={id} />
      </SignedInOnly>
    </div>
  );
}

function Editor({ id }: { id?: string }) {
  const { status, entries } = useDiary();
  if (status !== 'ready') return <Loading />;
  const existing = id ? entries.find((e) => e.id === id) : undefined;
  if (id && !existing) return <EmptyState title="Pastata non trovata" action={<Link to="/diario" className="btn btn--ink">Diario</Link>} />;
  // Un ricordo lo modifica solo chi l'ha scritto: chi partecipa aggiunge foto e voto dalla pagina del ricordo.
  if (existing && !existing.mine)
    return (
      <EmptyState title="Questo ricordo non è tuo" pose="diario" action={<Link to={`/diario/${existing.id}`} className="btn btn--ink">Torna al ricordo</Link>}>
        <p>Lo ha scritto {existing.owner?.displayName ?? 'un’altra persona'}: tu puoi aggiungere le tue foto e il tuo voto dalla sua pagina.</p>
      </EmptyState>
    );
  return <Form existing={existing} key={existing?.id ?? 'new'} />;
}

function dateValue(e?: DiaryEntry): string {
  if (!e?.cookedOn) return '';
  if (e.datePrecision === 'month') return e.cookedOn.slice(0, 7);
  if (e.datePrecision === 'year') return e.cookedOn.slice(0, 4);
  return e.cookedOn;
}

function toCookedOn(value: string, p: Precision): string | null {
  if (p === 'unknown' || !value) return null;
  if (p === 'year') return /^\d{4}$/.test(value) ? `${value}-01-01` : null;
  if (p === 'month') return /^\d{4}-\d{2}$/.test(value) ? `${value}-01` : null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function Form({ existing }: { existing?: DiaryEntry }) {
  const { recipes, byId } = useCatalog();
  const { backend, can, profile } = useAuth();
  const { entries, upsertLocal } = useDiary();
  const friends = useFriends();
  const toast = useToast();
  // Spazio delle foto: una sola richiesta all'apertura; dopo ogni caricamento il server ridice il livello.
  const [storageLevel, setStorageLevel] = useState<StorageInfo['level']>();
  useEffect(() => {
    let alive = true;
    backend
      ?.storage?.()
      .then((s) => alive && setStorageLevel(s.level))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [backend]);
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [number, setNumber] = useState<number>(existing?.number ?? 0);
  const [mode, setMode] = useState<'recipe' | 'custom' | 'none'>(existing ? (existing.recipeId ? 'recipe' : existing.customTitle ? 'custom' : 'none') : 'recipe');
  const [recipeId, setRecipeId] = useState<string>(existing?.recipeId ?? params.get('ricetta') ?? '');
  const [recipeQuery, setRecipeQuery] = useState('');
  const [customTitle, setCustomTitle] = useState(existing?.customTitle ?? '');
  const [precision, setPrecision] = useState<Precision>(existing?.datePrecision ?? 'day');
  const [date, setDate] = useState(existing ? dateValue(existing) : new Date().toISOString().slice(0, 10));
  const [participants, setParticipants] = useState<string[]>(existing?.participants ?? []);
  const [servings, setServings] = useState<string>(existing?.servings ? String(existing.servings) : '');
  const [people, setPeople] = useState<string[]>(() => linkedUsernames(existing?.people ?? []));
  // Solo i voti che ho messo io: quelli degli amici collegati li mettono loro, e qui non si toccano.
  const [scores, setScores] = useState<Record<string, number | ''>>(() => Object.fromEntries((existing?.ratings ?? []).filter((r) => r.mine !== false).map((r) => [r.participant, r.score])));
  const [wouldRedo, setWouldRedo] = useState<DiaryEntry['wouldRedo']>(existing?.wouldRedo ?? null);
  const [changes, setChanges] = useState(existing?.changes ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(existing?.id ?? null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!existing && backend) backend.nextDiaryNumber().then(setNumber).catch(() => setNumber(entries.filter((e) => e.mine).reduce((m, e) => Math.max(m, e.number), 0) + 1));
  }, [existing, backend, entries]);

  useEffect(() => () => queue.forEach((q) => q.prepared && URL.revokeObjectURL(q.prepared.previewUrl)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const recipeMatches = useMemo(() => {
    const q = recipeQuery.trim().toLowerCase();
    if (!q) return [];
    return recipes.filter((r) => r.title.toLowerCase().includes(q) || String(r.number) === q).slice(0, 8);
  }, [recipeQuery, recipes]);

  // Ognuno ha la sua numerazione: conta solo ciò che ho scritto io.
  const usedNumber = entries.some((e) => e.mine && e.number === number && e.id !== existing?.id);
  const servingsNum = servings.trim() ? Number(servings) : null;
  const servingsOk = servingsNum === null || (Number.isInteger(servingsNum) && servingsNum >= SERVINGS_MIN && servingsNum <= SERVINGS_MAX);
  // Chi vota in questa scheda: io e le persone scritte a mano. Un nome già usato per il voto di un amico resta suo.
  const othersVotes = (existing?.ratings ?? []).filter((r) => r.mine === false);
  const myName = profile?.displayName ?? 'Io';
  const voters = [...new Set([myName, ...participants])].filter((n) => !othersVotes.some((r) => r.participant === n));

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    const list = [...files].slice(0, 10);
    for (const file of list) {
      const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 6)}`;
      setQueue((q) => [...q, { key, name: file.name, state: 'preparing', progress: 0 }]);
      try {
        const prepared = await prepareImage(file);
        setQueue((q) => q.map((x) => (x.key === key ? { ...x, state: 'ready', prepared } : x)));
      } catch (e) {
        setQueue((q) => q.map((x) => (x.key === key ? { ...x, state: 'error', error: e instanceof ImageError ? e.message : 'Foto non leggibile.' } : x)));
      }
    }
  };

  const uploadOne = async (entryId: string, q: QueuedPhoto): Promise<boolean> => {
    if (!q.prepared || !backend) return false;
    setQueue((l) => l.map((x) => (x.key === q.key ? { ...x, state: 'uploading', progress: 0, error: undefined } : x)));
    try {
      const photo = await backend.uploadPhoto(entryId, q.prepared.blob, { width: q.prepared.width, height: q.prepared.height, ext: q.prepared.ext }, (p) =>
        setQueue((l) => l.map((x) => (x.key === q.key ? { ...x, progress: p } : x))),
      );
      setQueue((l) => l.map((x) => (x.key === q.key ? { ...x, state: 'done', progress: 1 } : x)));
      const hint = backend.storageLevelHint?.();
      if (hint) setStorageLevel(hint);
      const cur = entriesRef.current.find((e) => e.id === entryId);
      if (cur) upsertLocal({ ...cur, photos: [...cur.photos, photo] });
      return true;
    } catch (e) {
      const msg =
        e instanceof BackendError && e.code === 'quota'
          ? e.message || 'Spazio per le foto esaurito: elimina qualche foto dal tuo diario e riprova.'
          : e instanceof BackendError && e.code === 'invalid' && e.message
            ? e.message
            : 'Caricamento non riuscito. Riprova.';
      if (e instanceof BackendError && e.detail.storage === 'blocked') setStorageLevel('blocked');
      setQueue((l) => l.map((x) => (x.key === q.key ? { ...x, state: 'error', error: msg } : x)));
      return false;
    }
  };
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!backend || saving) return;
    if (usedNumber) {
      toast.show(`Il numero ${number} è già usato.`, { tone: 'error' });
      return;
    }
    setSaving(true);
    try {
      let entryId = savedId;
      const input: DiaryEntryInput = {
        id: entryId ?? undefined,
        number,
        recipeId: mode === 'recipe' && recipeId ? recipeId : null,
        customTitle: mode === 'custom' && customTitle.trim() ? customTitle.trim().slice(0, 120) : null,
        cookedOn: toCookedOn(date, precision),
        datePrecision: toCookedOn(date, precision) ? precision : 'unknown',
        participants,
        servings: servingsNum,
        notes: notes.trim() || null,
        changes: changes.trim() || null,
        wouldRedo,
      };
      const saved = await backend.saveDiaryEntry(input);
      entryId = saved.id;
      setSavedId(saved.id);
      // Si manda l'elenco intero: i miei voti aggiornati più quelli degli amici, lasciati com'erano.
      const ratings: DiaryRating[] = [...othersVotes, ...voters.flatMap((p) => (typeof scores[p] === 'number' ? [{ participant: p, score: scores[p] as number, mine: true }] : []))];
      const ratingsChanged = JSON.stringify(ratings.map((r) => [r.participant, r.score]).sort()) !== JSON.stringify(saved.ratings.map((r) => [r.participant, r.score]).sort());
      if (ratingsChanged) await backend.setRatings(saved.id, ratings);
      let current: DiaryEntry = { ...saved, ratings, photos: entriesRef.current.find((e) => e.id === saved.id)?.photos ?? saved.photos };
      upsertLocal(current);
      // Amici collegati: una richiesta solo se l'elenco è cambiato. Gli inviti partono adesso.
      let invited = 0;
      if (!sameSet(linkedUsernames(saved.people), people)) {
        try {
          const withPeople = await saveMemoryPeople(backend, saved, people);
          invited = people.filter((u) => !linkedUsernames(saved.people).includes(u)).length;
          current = withPeople;
          upsertLocal(current);
        } catch (e) {
          toast.show(e instanceof BackendError && e.message && e.code !== 'unavailable' ? `Pastata salvata, ma gli inviti no: ${e.message}` : 'Pastata salvata, ma gli inviti non sono partiti: riprova.', { tone: 'error' });
          return;
        }
      }
      entriesRef.current = [...entriesRef.current.filter((e) => e.id !== saved.id), current];
      let ok = true;
      for (const q of queue.filter((x) => x.state === 'ready' || x.state === 'error')) if (q.prepared) ok = (await uploadOne(saved.id, q)) && ok;
      if (ok) {
        toast.show(`${existing ? 'Modifiche salvate.' : `Pastata #${pad3(number)} salvata.`}${invited ? (invited === 1 ? ' Invito mandato.' : ` ${invited} inviti mandati.`) : ''}`);
        navigate(`/diario/${saved.id}`, { replace: true, state: existing ? undefined : { fresh: true } });
      } else {
        toast.show('Voce salvata, ma alcune foto non sono state caricate: riprova da qui.', { tone: 'error' });
      }
    } catch (e) {
      toast.show(
        e instanceof BackendError && e.code === 'invalid' ? 'Dati non validi: controlla il numero e i campi.' : e instanceof BackendError && (e.code === 'rate_limited' || e.code === 'quota') && e.message ? e.message : 'Salvataggio non riuscito: controlla la connessione.',
        { tone: 'error' },
      );
    } finally {
      setSaving(false);
    }
  };

  const selected = recipeId ? byId.get(recipeId) : undefined;

  return (
    <form className="form diary-form" onSubmit={(e) => void save(e)}>
      <header className="page-head">
        <h1 className="t-h1">{existing ? `Pastata #${pad3(existing.number)}` : 'Nuova pastata'}</h1>
        <p className="t-muted">Scrivi solo quello che ricordi: tutto tranne il numero è facoltativo. Il ricordo nasce privato.</p>
      </header>

      {/* Due colonne su schermo largo: a sinistra che cosa, quando e con chi; a destra il racconto e le foto. */}
      <div className="diary-form__cols">
      <div className="diary-form__main">
      <div className="field field--inline">
        <label htmlFor="d-num">Numero</label>
        <input id="d-num" className="input input--short t-data" type="number" min={1} max={9999} value={number || ''} onChange={(e) => setNumber(Number(e.target.value))} required aria-invalid={usedNumber} />
        {usedNumber && <p className="field__error">Già usato da un'altra tua pastata.</p>}
      </div>

      <fieldset className="field">
        <legend>Che cosa hai cucinato</legend>
        <div className="seg-row" role="radiogroup">
          {(
            [
              ['recipe', 'Dal ricettario'],
              ['custom', 'Altra ricetta'],
              ['none', 'Non ricordo'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} className={`seg ${mode === k ? 'is-on' : ''}`} onClick={() => setMode(k)}>
              {l}
            </button>
          ))}
        </div>
        {mode === 'recipe' &&
          (selected ? (
            <p className="picked">
              <span className="t-data">{numberText(selected.number)}</span> {selected.title}
              <button type="button" className="link-btn" onClick={() => setRecipeId('')}>
                Cambia
              </button>
            </p>
          ) : (
            <div className="combo">
              <label htmlFor="d-recipe" className="sr-only">
                Cerca la ricetta
              </label>
              <input id="d-recipe" className="input" value={recipeQuery} onChange={(e) => setRecipeQuery(e.target.value)} placeholder="Cerca per nome o numero" autoComplete="off" />
              {recipeMatches.length > 0 && (
                <ul className="suggest">
                  {recipeMatches.map((r) => (
                    <li key={r.id}>
                      <button type="button" className="suggest__item" onClick={() => { setRecipeId(r.id); setRecipeQuery(''); }}>
                        <span className="t-data">{numberText(r.number)}</span> {r.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        {mode === 'custom' && (
          <>
            <label htmlFor="d-title" className="sr-only">
              Nome della ricetta
            </label>
            <input id="d-title" className="input" value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} maxLength={120} placeholder="Come la chiami tu" />
          </>
        )}
      </fieldset>

      <fieldset className="field">
        <legend>Quando</legend>
        <div className="seg-row" role="radiogroup" aria-label="Precisione della data">
          {(
            [
              ['day', 'Giorno'],
              ['month', 'Mese'],
              ['year', 'Anno'],
              ['unknown', 'Non so'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={precision === k}
              className={`seg ${precision === k ? 'is-on' : ''}`}
              onClick={() => {
                setPrecision(k);
                if (k === 'month') setDate((d) => d.slice(0, 7));
                if (k === 'year') setDate((d) => d.slice(0, 4));
              }}
            >
              {l}
            </button>
          ))}
        </div>
        {precision !== 'unknown' && (
          <input
            aria-label="Data"
            className="input input--short"
            type={precision === 'day' ? 'date' : precision === 'month' ? 'month' : 'number'}
            min={precision === 'year' ? 2000 : undefined}
            max={precision === 'year' ? 2100 : undefined}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        )}
      </fieldset>

      <fieldset className="field memory-with">
        <legend>Con chi hai fatto questa pastata?</legend>
        <p className="t-small t-muted">Scegli gli amici che c'erano: ricevono un invito e, se accettano, ritrovano il ricordo nel loro diario. Nessun altro lo vede.</p>
        <FriendPicker friends={friends} linked={existing?.people} selected={people} onChange={setPeople} />
        <div className="memory-with__more">
          <div className="field">
            <TagInput id="d-people" label="Chi c'era senza account" values={participants} onChange={(p) => setParticipants(p.slice(0, 12))} suggestions={[]} placeholder="Nome e invio" lowercase={false} />
          </div>
          <div className="field">
            <label htmlFor="d-servings">In quanti eravate</label>
            <input id="d-servings" className="input input--short t-data" type="number" inputMode="numeric" min={SERVINGS_MIN} max={SERVINGS_MAX} value={servings} onChange={(e) => setServings(e.target.value)} aria-invalid={!servingsOk} placeholder="—" />
            {!servingsOk && <p className="field__error">Da {SERVINGS_MIN} a {SERVINGS_MAX}.</p>}
          </div>
        </div>
      </fieldset>

      <fieldset className="field">
        <legend>Voti (1–10)</legend>
        <ul className="score-inputs">
          {voters.map((p) => (
            <li key={p}>
              <label htmlFor={`s-${p}`}>{p === myName ? `${p} (tu)` : p}</label>
              <select id={`s-${p}`} className="input input--short" value={scores[p] ?? ''} onChange={(e) => setScores((s) => ({ ...s, [p]: e.target.value ? Number(e.target.value) : '' }))}>
                <option value="">—</option>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </li>
          ))}
          {othersVotes.map((r) => (
            <li key={r.participant} className="score-inputs__fixed">
              <span>{r.participant}</span>
              <span className="t-data">{r.score}/10</span>
            </li>
          ))}
        </ul>
        {people.length > 0 && <p className="t-small t-faint">Gli amici che inviti mettono il loro voto da soli, dopo aver accettato.</p>}
      </fieldset>

      </div>
      <div className="diary-form__side">
      <fieldset className="field">
        <legend>Da rifare?</legend>
        <div className="seg-row" role="radiogroup">
          {(
            [
              ['si', 'Sì'],
              ['forse', 'Forse'],
              ['no', 'No'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={wouldRedo === k} className={`seg ${wouldRedo === k ? 'is-on' : ''}`} onClick={() => setWouldRedo(wouldRedo === k ? null : k)}>
              {l}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="d-changes">Cosa è cambiato rispetto alla ricetta</label>
        <textarea id="d-changes" className="input" rows={3} maxLength={2000} value={changes} onChange={(e) => setChanges(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="d-notes">Note</label>
        <textarea id="d-notes" className="input" rows={4} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <fieldset className="field">
        <legend>Foto</legend>
        <StorageNotice level={storageLevel} manager={can('settings')} />
        {__DEMO__ && (
          <p className="callout t-small">
            Versione demo: le foto restano solo in questo browser e si perdono se ne cancelli i dati. Meglio usare foto di prova, non foto personali.
          </p>
        )}
        {existing && existing.photos.length > 0 && (
          <div className="thumbs">
            {existing.photos.map((p) => (
              <PrivatePhoto key={p.id} photo={p} alt="" className="thumb" sizes="120px" />
            ))}
          </div>
        )}
        <div className="row-actions">
          <button type="button" className="btn btn--ghost" onClick={() => fileRef.current?.click()}>
            <ImagePlus size={18} aria-hidden="true" /> Dalla galleria
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => camRef.current?.click()}>
            <Camera size={18} aria-hidden="true" /> Scatta
          </button>
        </div>
        <input ref={fileRef} type="file" accept={ACCEPTED.join(',')} multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
        <p className="t-small t-faint">Le foto vengono ridotte e ripulite dai metadati (posizione GPS compresa) prima di partire. Le vedi solo tu e le persone che inviti a questo ricordo.</p>
        {queue.length > 0 && (
          <ul className="upload-list">
            {queue.map((q) => (
              <li key={q.key} className={`upload upload--${q.state}`}>
                {q.prepared ? <img src={q.prepared.previewUrl} alt="" width={64} height={64} className="upload__preview" /> : <span className="upload__preview sk" />}
                <span className="upload__info">
                  <span className="t-small">
                    {q.state === 'preparing' && 'Preparo…'}
                    {q.state === 'ready' && `Pronta · ${formatBytes(q.prepared!.blob.size)}`}
                    {q.state === 'uploading' && `Carico… ${Math.round(q.progress * 100)}%`}
                    {q.state === 'done' && 'Caricata'}
                    {q.state === 'error' && <span className="field__error">{q.error}</span>}
                  </span>
                  {(q.state === 'uploading' || q.state === 'done') && (
                    <span className="bar" role="progressbar" aria-valuenow={Math.round(q.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Caricamento ${q.name}`}>
                      <span style={{ width: `${q.progress * 100}%` }} />
                    </span>
                  )}
                </span>
                {q.state === 'error' && q.prepared && savedId && (
                  <button type="button" className="icon-btn icon-btn--sm" aria-label="Riprova caricamento" onClick={() => void uploadOne(savedId, q)}>
                    <RotateCcw size={16} aria-hidden="true" />
                  </button>
                )}
                {q.state !== 'uploading' && q.state !== 'done' && (
                  <button type="button" className="icon-btn icon-btn--sm" aria-label="Togli foto" onClick={() => setQueue((l) => l.filter((x) => x.key !== q.key))}>
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      </div>
      </div>

      <div className="form__actions">
        <Link to={existing ? `/diario/${existing.id}` : '/diario'} className="btn btn--ghost">
          Annulla
        </Link>
        <button type="submit" className="btn btn--primary" disabled={saving || !number || !servingsOk || queue.some((q) => q.state === 'preparing')}>
          {saving ? 'Salvo…' : 'Salva'}
        </button>
      </div>
    </form>
  );
}
