import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Archive, Download, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useAuth, ROLE_LABELS } from '@/state/auth';
import { useCatalog } from '@/state/catalog';
import { useToast } from '@/state/toast';
import { CATEGORIES, CATEGORY_LABELS, RecipeSchema, type Category, type Recipe } from '@/domain/schema';
import { defaultCategoryLabel, applyCategoryLabels } from '@/domain/settings';
import { fold } from '@/domain/text';
import { SETTING_KEYS, type Invite, type Member, type Role, type SettingKey, type StorageInfo } from '@/lib/backend';
import { StorageNotice } from '@/components/StorageNotice';
import { SignedInOnly } from '@/components/Gate';
import { Confirm } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { numberText } from '@/components/Brand';
import { useProgressive } from '@/lib/useProgressive';
import { usePageTitle } from '@/lib/usePageTitle';
import { ProposalsTab, QueueTab } from './admin/Queue';
import { counted, plural } from '@/domain/text';

type Tab = 'ricette' | 'coda' | 'proposte' | 'contenuti' | 'accessi' | 'dati';

export default function Admin() {
  usePageTitle('Pannello', { noindex: true });
  return (
    <div className="page wrap admin">
      <header className="page-head">
        <h1 className="t-h1">Pannello</h1>
      </header>
      <SignedInOnly what="il pannello">
        <Panel />
      </SignedInOnly>
    </div>
  );
}

function Panel() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const owner = can('settings');
  const tabs: Array<[Tab, string]> = [
    ['ricette', 'Ricette'],
    ['coda', 'Candidate'],
    ['proposte', 'Proposte'],
    ['contenuti', 'Contenuti'],
    ['accessi', 'Ruoli'],
    ['dati', 'Dati e backup'],
  ];
  const tab = (tabs.find(([k]) => k === params.get('tab'))?.[0] ?? 'ricette') as Tab;
  // Il pannello (catalogo, candidate, ruoli) è solo di chi gestisce il ricettario; gli altri propongono dal profilo.
  if (!owner)
    return (
      <EmptyState title="Accesso riservato" pose="scimmia">
        <p>
          Il pannello è riservato a chi gestisce il ricettario. Puoi comunque{' '} <Link to="/profilo#proponi">proporre una ricetta</Link>.
        </p>
      </EmptyState>
    );
  return (
    <>
      <ActiveTabInView tab={tab} />
      
      <div className="tabs" role="tablist" aria-label="Sezioni del pannello">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={tab === k} aria-controls={`panel-${k}`} className={`tab ${tab === k ? 'is-on' : ''}`} onClick={() => setParams({ tab: k }, { replace: true })}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="tabpanel">
        {tab === 'ricette' && <RecipesTab />}
        {tab === 'coda' && <QueueTab />}
        {tab === 'proposte' && <ProposalsTab />}
        {tab === 'contenuti' && owner && <ContentTab />}
        {tab === 'accessi' && owner && <AccessTab />}
        {tab === 'dati' && owner && <DataTab />}
      </div>
    </>
  );
}

/** Le ricette di Seppia si gestiscono solo dal suo quaderno: su quelle righe nessun comando generico del pannello. */
function RowTools({ personal, seppiaLink, title, children }: { personal: boolean; seppiaLink: string | null; title: string; children: ReactNode }) {
  if (!personal) return <span className="admin-row__tools">{children}</span>;
  return (
    <span className="admin-row__tools">
      {seppiaLink && (
        <Link to={seppiaLink} className="icon-btn icon-btn--sm" aria-label={`Modifica ${title}`}>
          <Pencil size={16} aria-hidden="true" />
        </Link>
      )}
    </span>
  );
}

function RecipesTab() {
  const { recipes, archived, staticRecipes, reload, sync } = useCatalog();
  const { backend, can } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'active' | 'archived'>('active');
  const [del, setDel] = useState<Recipe | null>(null);
  const list = useMemo(() => {
    const src = show === 'active' ? recipes : archived;
    const f = fold(q.trim());
    return f ? src.filter((r) => fold(r.title).includes(f) || String(r.number) === f) : src;
  }, [recipes, archived, show, q]);
  const isStatic = (id: string) => staticRecipes.some((x) => x.id === id);
  const [shown, moreRef] = useProgressive(list.length);

  const setStatus = async (r: Recipe, status: 'active' | 'archived' | 'deleted') => {
    try {
      await backend!.upsertRecipe({ id: r.id, status, origin: isStatic(r.id) ? 'catalog' : 'custom', data: isStatic(r.id) && status === 'deleted' ? null : r });
      await reload();
      toast.show(status === 'archived' ? 'Ricetta archiviata.' : status === 'deleted' ? 'Ricetta eliminata.' : 'Ricetta ripristinata.');
    } catch {
      toast.show('Operazione non riuscita: controlla connessione e permessi.', { tone: 'error' });
    }
  };

  return (
    <section>
      {sync === 'unavailable' && <ErrorState title="Database non raggiungibile">Al momento non è possibile salvare le modifiche.</ErrorState>}
      <div className="toolbar">
        <label className="search">
          <span className="sr-only">Cerca ricetta</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per titolo o numero" />
        </label>
        <Link to="/admin/ricette/nuova" className="btn btn--primary">
          <Plus size={18} aria-hidden="true" /> Nuova ricetta
        </Link>
      </div>
      <div className="seg-row" role="radiogroup" aria-label="Stato">
        <button type="button" role="radio" aria-checked={show === 'active'} className={`seg ${show === 'active' ? 'is-on' : ''}`} onClick={() => setShow('active')}>
          In catalogo <span className="t-data">{recipes.length}</span>
        </button>
        <button type="button" role="radio" aria-checked={show === 'archived'} className={`seg ${show === 'archived' ? 'is-on' : ''}`} onClick={() => setShow('archived')}>
          Archiviate <span className="t-data">{archived.length}</span>
        </button>
      </div>
      <ul className="admin-list">
        {list.slice(0, shown).map((r) => (
          <li key={r.id} className="admin-row">
            <span className="t-data t-faint">{numberText(r.number)}</span>
            <Link to={`/ricette/${r.slug}`} className="admin-row__title">
              {r.title}
            </Link>
            <span className="t-small t-faint admin-row__meta">{r.personal ? 'di Seppia' : isStatic(r.id) ? 'catalogo' : 'aggiunta'}</span>
            <RowTools personal={Boolean(r.personal)} seppiaLink={can('seppia') ? `/le-ricette-di-seppia/${r.id}/modifica` : null} title={r.title}>
              <Link to={`/admin/ricette/${r.id}`} className="icon-btn icon-btn--sm" aria-label={`Modifica ${r.title}`}>
                <Pencil size={16} aria-hidden="true" />
              </Link>
              {show === 'active' ? (
                <button type="button" className="icon-btn icon-btn--sm" aria-label={`Archivia ${r.title}`} onClick={() => void setStatus(r, 'archived')}>
                  <Archive size={16} aria-hidden="true" />
                </button>
              ) : (
                <button type="button" className="icon-btn icon-btn--sm" aria-label={`Ripristina ${r.title}`} onClick={() => void setStatus(r, 'active')}>
                  <RotateCcw size={16} aria-hidden="true" />
                </button>
              )}
              {can('deleteRecipes') && (
                <button type="button" className="icon-btn icon-btn--sm" aria-label={`Elimina ${r.title}`} onClick={() => setDel(r)}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
            </RowTools>
          </li>
        ))}
        {shown < list.length && <li ref={moreRef} aria-hidden="true" />}
      </ul>
      <Confirm
        open={del !== null}
        title={`Eliminare “${del?.title}”?`}
        body={<p>Verrà rimossa definitivamente dal catalogo. Per nasconderla, usa “Archivia”.</p>}
        confirmLabel="Elimina"
        danger
        onClose={() => setDel(null)}
        onConfirm={() => {
          if (del) void setStatus(del, 'deleted');
          setDel(null);
        }}
      />
    </section>
  );
}

function ContentTab() {
  const { settings, recipes, reload } = useCatalog();
  const { backend } = useAuth();
  const toast = useToast();
  const [featured, setFeatured] = useState<string>((settings.featured as { id?: string | null } | undefined)?.id ?? '');
  const [labels, setLabels] = useState<Record<Category, string>>(() => ({ ...CATEGORY_LABELS }));

  const saveAll = async (key: SettingKey, value: unknown) => {
    try {
      await backend!.setSetting(key, value);
      if (key === 'categories') applyCategoryLabels(value);
      await reload();
      toast.show('Salvato.');
    } catch {
      toast.show('Non salvato: controlla connessione e permessi.', { tone: 'error' });
    }
  };

  return (
    <div className="admin-sections">
      <section className="form">
        <h2 className="t-h3">Ricetta in evidenza</h2>
        <p className="t-small t-muted">Compare nella home.</p>
        <select aria-label="Ricetta in evidenza" className="input" value={featured} onChange={(e) => setFeatured(e.target.value)}>
          <option value="">Automatica, cambia ogni giorno</option>
          {recipes.map((r) => (
            <option key={r.id} value={r.id}>
              {numberText(r.number)} · {r.title}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn--ink" onClick={() => void saveAll('featured', { id: featured || null })}>
          Salva
        </button>
      </section>

      <section className="form">
        <h2 className="t-h3">Nomi delle categorie</h2>
        <ul className="cat-edit">
          {CATEGORIES.map((c) => (
            <li key={c}>
              <label htmlFor={`cat-${c}`} className="t-small t-faint">
                {defaultCategoryLabel(c)}
              </label>
              <input id={`cat-${c}`} className="input" value={labels[c]} maxLength={40} onChange={(e) => setLabels((l) => ({ ...l, [c]: e.target.value }))} />
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn btn--ink"
          onClick={() =>
            void saveAll('categories', {
              labels: Object.fromEntries(CATEGORIES.filter((c) => labels[c].trim() && labels[c].trim() !== defaultCategoryLabel(c)).map((c) => [c, labels[c].trim()])),
            })
          }
        >
          Salva nomi
        </button>
      </section>
    </div>
  );
}

function AccessTab() {
  const { backend, user } = useAuth();
  const toast = useToast();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState('');
  const [newRole, setNewRole] = useState<Role>('member');
  const [removing, setRemoving] = useState<Member | null>(null);
  const [error, setError] = useState(false);

  const load = async () => {
    try {
      const [m, i] = await Promise.all([backend!.listMembers(), backend!.listInvites()]);
      setMembers(m);
      setInvites(i);
      setError(false);
    } catch {
      setError(true);
    }
  };
  useEffect(() => {
    void load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (f: () => Promise<void>, ok: string) => {
    try {
      await f();
      toast.show(ok);
      await load();
    } catch (e) {
      toast.show(e instanceof Error && /owner|proprietario|gestione|gestisc/i.test(e.message) ? 'Deve restare almeno una persona che gestisce il ricettario.' : 'Operazione non riuscita.', { tone: 'error' });
    }
  };

  if (error) return <ErrorState title="Ruoli non caricati" action={<button type="button" className="btn btn--ink" onClick={() => void load()}>Riprova</button>} />;
  if (!members) return <Loading />;
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <div className="admin-sections">
      <section>
        <h2 className="t-h3">Persone con un ruolo</h2>
        <p className="t-small t-muted">Gli altri utenti non compaiono qui.</p>
        <ul className="admin-list">
          {members.map((m) => (
            <li key={m.userId} className="admin-row">
              <span className="admin-row__title">
                {m.displayName ?? m.email}
                <span className="t-small t-faint"> {m.email}</span>
              </span>
              <select aria-label={`Ruolo di ${m.email}`} className="input input--short" value={m.role} onChange={(e) => void run(() => backend!.setMemberRole(m.userId, e.target.value as Role), 'Ruolo aggiornato.')}>
                {(['member', 'collaborator', 'owner'] as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              {m.userId !== user?.id && (
                <button type="button" className="icon-btn icon-btn--sm" aria-label={`Rimuovi ${m.email}`} onClick={() => setRemoving(m)}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="t-small t-faint">
          {ROLE_LABELS.owner}: catalogo, candidate, proposte, ruoli e impostazioni. {ROLE_LABELS.collaborator} e {ROLE_LABELS.member} non danno accesso al pannello. Nessun ruolo dà accesso ai dati personali degli altri utenti.
        </p>
      </section>

      <section className="form">
        <h2 className="t-h3">Assegna un ruolo</h2>
        <p className="t-small t-muted">Il ruolo viene assegnato al prossimo accesso con l'indirizzo Google indicato.</p>
        <div className="field-grid">
          <input aria-label="Email da invitare" className="input" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={__DEMO__ ? 'nome@demo.invalid' : 'indirizzo dell\u2019account Google'} />
          <select aria-label="Ruolo" className="input input--short" value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
            <option value="member">{ROLE_LABELS.member}</option>
            <option value="collaborator">{ROLE_LABELS.collaborator}</option>
          </select>
          <button
            type="button"
            className="btn btn--ink"
            disabled={!validEmail}
            onClick={() =>
              void run(async () => {
                await backend!.createInvite(email.trim().toLowerCase(), newRole);
                setEmail('');
              }, 'Invito creato.')
            }
          >
            Invita
          </button>
        </div>
        {invites.length > 0 && (
          <ul className="admin-list">
            {invites.map((i) => (
              <li key={i.email} className="admin-row">
                <span className="admin-row__title">{i.email}</span>
                <span className="t-small t-faint">
                  {ROLE_LABELS[i.role]} · {i.acceptedAt ? 'accettato' : 'in attesa'}
                </span>
                {!i.acceptedAt && (
                  <button type="button" className="icon-btn icon-btn--sm" aria-label={`Annulla invito ${i.email}`} onClick={() => void run(() => backend!.deleteInvite(i.email), 'Invito annullato.')}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Confirm
        open={removing !== null}
        title="Rimuovere il ruolo?"
        body={<p>{removing?.email} non avrà più un ruolo nel ricettario. L'account e i suoi dati personali non vengono modificati.</p>}
        confirmLabel="Rimuovi"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const m = removing;
          setRemoving(null);
          if (m) void run(() => backend!.removeMember(m.userId), 'Ruolo rimosso.');
        }}
      />
    </div>
  );
}

function download(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function DataTab() {
  const { backend, can } = useAuth();
  const { recipes, archived, reload } = useCatalog();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stamp = () => new Date().toISOString().slice(0, 10);

  const exportAll = async () => {
    setBusy(true);
    try {
      // Solo il ricettario: ricette, impostazioni, ruoli, proposte, decisioni. I dati personali (diario, foto, raccolte,
      // amici) non passano dal pannello, nemmeno i miei: ognuno scarica i propri dal profilo.
      const [rows, settings, members, invites, proposals, decisions] = await Promise.all([
        backend!.listRecipeRows(),
        backend!.getSettings(),
        backend!.listMembers(),
        backend!.listInvites(),
        backend!.listProposals(),
        backend!.listCatalogDecisions(),
      ]);
      // Il quaderno di Seppia (bozze e racconti compresi) lo può scaricare solo Seppia: è una copia da conservare.
      const notebook = can('seppia') ? await backend!.seppia.list().then((items) => Promise.all(items.map((i) => backend!.seppia.get(i.id)))) : undefined;
      download(`pastata-backup-${stamp()}.json`, {
        format: 'pastata-backup',
        version: 2,
        // La versione vera rifiuta i backup della demo: i dati di prova non passano mai in produzione.
        origin: __DEMO__ ? 'demo' : 'live',
        exportedAt: new Date().toISOString(),
        note: 'Questo file contiene solo il ricettario: ricette, impostazioni, ruoli, proposte e decisioni. Diari, foto, raccolte e amicizie sono di ogni persona e si scaricano dal profilo («Scarica i miei dati»). Le ricette di Seppia sono qui come copia da conservare: «Ripristina» non le tocca.',
        recipeRows: rows,
        settings,
        members,
        invites,
        proposals,
        catalogDecisions: decisions,
        ...(notebook ? { seppiaNotebook: notebook } : {}),
      });
      toast.show('Backup scaricato.');
    } catch {
      toast.show('Esportazione non riuscita.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const importBackup = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const data = JSON.parse(await file.text()) as { format?: string; origin?: string; recipeRows?: Array<{ id: string; status: 'active' | 'archived' | 'deleted'; origin: 'catalog' | 'custom'; author?: string; data: unknown }>; settings?: Record<string, unknown> };
      if (data.format !== 'pastata-backup') throw new Error('formato');
      if (!__DEMO__ && data.origin === 'demo') {
        toast.show('I backup della demo non si possono importare.', { tone: 'error' });
        return;
      }
      let n = 0;
      let personal = 0;
      for (const row of data.recipeRows ?? []) {
        // Le ricette di Seppia non passano da qui: le scrive solo Seppia, dalla sua sezione.
        if (row.author === 'seppia' || (row.data as { personal?: unknown } | null)?.personal) {
          personal++;
          continue;
        }
        if (row.data && !RecipeSchema.safeParse({ ...(row.data as object), id: row.id }).success) continue;
        await backend!.upsertRecipe({ id: row.id, status: row.status, origin: row.origin, data: row.data });
        n++;
      }
      for (const k of SETTING_KEYS) if (data.settings?.[k] !== undefined) await backend!.setSetting(k, data.settings[k]);
      await reload();
      toast.show(`${plural(n, 'Ripristinata', 'Ripristinate')} ${counted(n, 'modifica', 'modifiche')} alle ricette e le impostazioni.${personal ? ' Le ricette di Seppia non sono state modificate.' : ''}`);
    } catch {
      toast.show('File non valido o importazione non riuscita.', { tone: 'error' });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="admin-sections">
      <section className="form">
        <h2 className="t-h3">Backup del ricettario</h2>
        <p className="t-small t-muted">
          File JSON con ricette modificate o aggiunte, impostazioni, ruoli, proposte e decisioni. Non contiene dati personali: i tuoi si scaricano dal{' '}
          <Link to="/profilo#privacy">profilo</Link>. Contiene gli indirizzi email di chi ha un ruolo: conservalo in un luogo privato.
        </p>
        <button type="button" className="btn btn--ink" disabled={busy} onClick={() => void exportAll()}>
          <Download size={18} aria-hidden="true" /> Scarica backup
        </button>
      </section>
      {backend?.storage && <PhotoStorage />}
      <section className="form">
        <h2 className="t-h3">Catalogo attuale</h2>
        <p className="t-small t-muted">
          {counted(recipes.length, 'ricetta', 'ricette')} in catalogo e {counted(archived.length, 'archiviata', 'archiviate')}, nel formato del ricettario.
        </p>
        <button type="button" className="btn btn--ghost" onClick={() => download(`pastata-ricette-${stamp()}.json`, { version: 1, generatedAt: new Date().toISOString(), recipes: [...recipes, ...archived] })}>
          <Download size={18} aria-hidden="true" /> Scarica ricette
        </button>
      </section>
      <section className="form">
        <h2 className="t-h3">Ripristina da backup</h2>
        <p className="t-small t-muted">Importa ricette e impostazioni. I diari e le ricette di Seppia non vengono modificati.</p>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload size={18} aria-hidden="true" /> Scegli file
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void importBackup(e.target.files?.[0])} />
      </section>
    </div>
  );
}

const mb = (n: number | undefined) => `${((n ?? 0) / 1_000_000).toFixed(n && n < 10_000_000 ? 1 : 0).replace('.', ',')} MB`;

/** Spazio comune delle foto: solo numeri (quanto è pieno, quante sono). Le foto degli altri da qui non si vedono né si scaricano. */
function PhotoStorage() {
  const { backend } = useAuth();
  const toast = useToast();
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    backend
      ?.storage?.()
      .then(setInfo)
      .catch(() => setFailed(true));
  }, [backend]);
  useEffect(load, [load]);

  const cleanup = () =>
    backend
      ?.cleanupStorage?.()
      .then((s) => {
        setInfo(s);
        toast.show('Pulizia completata.');
      })
      .catch(() => toast.show('Pulizia non riuscita.', { tone: 'error' }));

  const residue = (info?.toDelete ?? 0) + (info?.pending ?? 0);
  const pct = info?.usedBytes !== undefined && info.quotaBytes ? Math.min(100, Math.round((info.usedBytes / info.quotaBytes) * 100)) : 0;
  return (
    <section className="form" aria-labelledby="h-storage">
      <h2 id="h-storage" className="t-h3">
        Spazio delle foto
      </h2>
      <p className="t-small t-muted">Spazio totale occupato dalle foto di tutti gli utenti. Le foto non sono accessibili dal pannello.</p>
      {failed && (
        <p className="t-small t-muted">
          Dati non disponibili.{' '}
          <button type="button" className="link-btn" onClick={load}>
            Riprova
          </button>
        </p>
      )}
      {info && (
        <>
          <dl className="status-list t-small">
            <div>
              <dt>Spazio usato</dt>
              <dd>
                {mb(info.usedBytes)} su {mb(info.quotaBytes)} ({pct}%)
              </dd>
            </div>
            <div>
              <dt>Ancora disponibile</dt>
              <dd>circa {mb(info.freeBytes)} prima del blocco dei caricamenti</dd>
            </div>
            <div>
              <dt>Foto</dt>
              <dd>
                {info.count ?? 0}
                {info.count ? `, in media ${Math.round((info.averageBytes ?? 0) / 1000)} KB l’una` : ''}
              </dd>
            </div>
          </dl>
          <StorageNotice level={info.level} manager />
          {residue > 0 && (
            <p className="t-small t-muted">
              {plural(residue, 'C’è', 'Ci sono')} {counted(residue, 'residuo', 'residui')} di foto eliminate o caricamenti interrotti
              {(info.toDeleteBytes ?? 0) + (info.pendingBytes ?? 0) > 0 ? ` (${mb((info.toDeleteBytes ?? 0) + (info.pendingBytes ?? 0))})` : ''}: {plural(residue, 'conta', 'contano')} nello spazio usato fino alla pulizia.{' '}
              <button type="button" className="link-btn" onClick={() => void cleanup()}>
                Pulisci
              </button>
            </p>
          )}
        </>
      )}
      <p className="t-small t-muted">
        Le foto non vengono mai eliminate automaticamente.
      </p>
    </section>
  );
}

/** Su schermi stretti le sezioni scorrono in orizzontale: quella aperta deve restare visibile. */
function ActiveTabInView({ tab }: { tab: string }) {
  useEffect(() => {
    const show = () => document.getElementById(`tab-${tab}`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
    show();
    window.addEventListener('resize', show);
    return () => window.removeEventListener('resize', show);
  }, [tab]);
  return null;
}

