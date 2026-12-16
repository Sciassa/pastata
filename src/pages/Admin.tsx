import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Archive, Download, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useAuth, ROLE_LABELS } from '@/state/auth';
import { useCatalog } from '@/state/catalog';
import { useToast } from '@/state/toast';
import { CATEGORIES, CATEGORY_LABELS, RecipeSchema, type Category, type Recipe } from '@/domain/schema';
import { readDedication, readProfile, readStory, defaultCategoryLabel, DEFAULT_DEDICATION, DEFAULT_STORY, applyCategoryLabels } from '@/domain/settings';
import { fold } from '@/domain/text';
import type { Invite, Member, Role } from '@/lib/backend';
import { MembersOnly } from '@/components/Gate';
import { Confirm } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { pad3 } from '@/components/Brand';
import { usePageTitle } from '@/lib/usePageTitle';
import { ProposalsTab, QueueTab } from './admin/Queue';

type Tab = 'ricette' | 'coda' | 'proposte' | 'contenuti' | 'accessi' | 'dati';

export default function Admin() {
  usePageTitle('Pannello', { noindex: true });
  return (
    <div className="page wrap admin">
      <header className="page-head">
        <h1 className="t-h1">Pannello</h1>
      </header>
      <MembersOnly what="il pannello">
        <Panel />
      </MembersOnly>
    </div>
  );
}

function Panel() {
  const { can, role, backend } = useAuth();
  const { staticRecipes, ready } = useCatalog();
  const [params, setParams] = useSearchParams();
  const owner = can('settings');
  // M08: il database conosce il tetto (215) ma non il catalogo statico: l'app della proprietaria gli comunica quante
  // statiche sono attive, così il trigger e la pubblicazione mensile sanno quanti posti restano.
  useEffect(() => {
    if (!owner || !backend || !ready || !staticRecipes.length) return;
    const n = staticRecipes.length;
    void backend
      .getSettings()
      .then((s) => {
        const cur = (s as Record<string, { staticActive?: number } | undefined>).catalog_limits?.staticActive;
        if (cur !== n) return backend.setSetting('catalog_limits', { staticActive: n });
      })
      .catch(() => undefined);
  }, [owner, backend, ready, staticRecipes]);
  const tabs: Array<[Tab, string]> = [
    ['ricette', 'Ricette'],
    ['coda', 'Candidate'],
    ['proposte', 'Proposte'],
    ['contenuti', 'Contenuti'],
    ['accessi', 'Accessi'],
    ['dati', 'Dati e backup'],
  ];
  const tab = (tabs.find(([k]) => k === params.get('tab'))?.[0] ?? 'ricette') as Tab;
  // M07: il pannello (catalogo, coda, accessi) è solo della proprietaria; gli altri propongono dal profilo.
  if (!owner)
    return (
      <EmptyState title="Il pannello è della proprietaria" pose="scimmia">
        <p>
          Il tuo ruolo è {role ? ROLE_LABELS[role].toLowerCase() : 'nessuno'}: puoi usare diario e raccolte, e{' '}
          <Link to="/profilo#proponi">proporre una ricetta</Link>.
        </p>
      </EmptyState>
    );
  return (
    <>
      <p className="t-small t-muted">Ruolo: {role ? ROLE_LABELS[role] : '—'}. I permessi sono controllati anche dal database, non solo da questa pagina.</p>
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

  const setStatus = async (r: Recipe, status: 'active' | 'archived' | 'deleted') => {
    try {
      await backend!.upsertRecipe({ id: r.id, status, origin: isStatic(r.id) ? 'catalog' : 'custom', data: isStatic(r.id) && status === 'deleted' ? null : r });
      await reload();
      toast.show(status === 'archived' ? 'Archiviata: non compare più in catalogo ed estrazione.' : status === 'deleted' ? 'Ricetta eliminata.' : 'Ripristinata.');
    } catch {
      toast.show('Operazione non riuscita: controlla connessione e permessi.', { tone: 'error' });
    }
  };

  return (
    <section>
      {sync === 'unavailable' && <ErrorState title="Database non raggiungibile">Le modifiche non si possono salvare finché non torna disponibile.</ErrorState>}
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
        {list.map((r) => (
          <li key={r.id} className="admin-row">
            <span className="t-data t-faint">{pad3(r.number)}</span>
            <Link to={`/ricette/${r.slug}`} className="admin-row__title">
              {r.title}
            </Link>
            <span className="t-small t-faint admin-row__meta">{isStatic(r.id) ? 'catalogo' : 'aggiunta'}</span>
            <span className="admin-row__tools">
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
            </span>
          </li>
        ))}
      </ul>
      <Confirm
        open={del !== null}
        title={`Eliminare “${del?.title}”?`}
        body={<p>Sparisce dal catalogo per tutti e non ricompare con gli aggiornamenti. Se vuoi solo nasconderla, usa “Archivia”.</p>}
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
  const profile = readProfile(settings.profile);
  const ded = readDedication(settings.dedication);
  const [ownerName, setOwnerName] = useState(profile.ownerName);
  const [tagline, setTagline] = useState(profile.tagline ?? '');
  const [dedText, setDedText] = useState(ded.text);
  const [signature, setSignature] = useState(ded.signature ?? '');
  const [storyText, setStoryText] = useState(readStory(settings.story).text);
  const [featured, setFeatured] = useState<string>((settings.featured as { id?: string | null } | undefined)?.id ?? '');
  const [labels, setLabels] = useState<Record<Category, string>>(() => ({ ...CATEGORY_LABELS }));

  const saveAll = async (key: 'profile' | 'dedication' | 'featured' | 'categories' | 'story', value: unknown) => {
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
        <h2 className="t-h3">Profilo</h2>
        <div className="field">
          <label htmlFor="c-owner">Di chi è il ricettario</label>
          <input id="c-owner" className="input" value={ownerName} maxLength={40} onChange={(e) => setOwnerName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="c-tag">Riga sotto il nome (facoltativa)</label>
          <input id="c-tag" className="input" value={tagline} maxLength={120} onChange={(e) => setTagline(e.target.value)} />
        </div>
        <button type="button" className="btn btn--ink" disabled={!ownerName.trim()} onClick={() => void saveAll('profile', { ownerName: ownerName.trim(), ...(tagline.trim() ? { tagline: tagline.trim() } : {}) })}>
          Salva profilo
        </button>
      </section>

      <section className="form">
        <h2 className="t-h3">Ricetta in evidenza</h2>
        <p className="t-small t-muted">Senza scelta, la homepage ne propone una diversa ogni giorno.</p>
        <select aria-label="Ricetta in evidenza" className="input" value={featured} onChange={(e) => setFeatured(e.target.value)}>
          <option value="">Automatica, cambia ogni giorno</option>
          {recipes.map((r) => (
            <option key={r.id} value={r.id}>
              {pad3(r.number)} · {r.title}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn--ink" onClick={() => void saveAll('featured', { id: featured || null })}>
          Salva
        </button>
      </section>

      <section className="form">
        <h2 className="t-h3">Dedica della pagina regalo</h2>
        <p className="t-small t-muted">Visibile solo ai membri. “{'{n}'}” diventa il numero di ricette.</p>
        <textarea aria-label="Testo della dedica" className="input" rows={5} maxLength={400} value={dedText} onChange={(e) => setDedText(e.target.value)} />
        <input aria-label="Firma" className="input" value={signature} maxLength={60} onChange={(e) => setSignature(e.target.value)} placeholder="Firma" />
        <div className="row-actions">
          <button type="button" className="btn btn--ink" disabled={!dedText.trim()} onClick={() => void saveAll('dedication', { text: dedText.trim(), ...(signature.trim() ? { signature: signature.trim() } : {}) })}>
            Salva dedica
          </button>
          <button type="button" className="link-btn" onClick={() => setDedText(DEFAULT_DEDICATION)}>
            Testo originale
          </button>
        </div>
      </section>

      <section className="form">
        <h2 className="t-h3">La nostra storia</h2>
        <p className="t-small t-muted">Il testo della pagina “La nostra storia”. Visibile solo ai membri; agli altri appare il testo di partenza. Una riga vuota separa i paragrafi.</p>
        <textarea aria-label="Testo della storia" className="input" rows={8} maxLength={2000} value={storyText} onChange={(e) => setStoryText(e.target.value)} />
        <div className="row-actions">
          <button type="button" className="btn btn--primary" disabled={!storyText.trim()} onClick={() => void saveAll('story', { text: storyText.trim() })}>
            Salva la storia
          </button>
          <button type="button" className="link-btn" onClick={() => setStoryText(DEFAULT_STORY)}>
            Testo di partenza
          </button>
        </div>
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
      toast.show(e instanceof Error && /owner|proprietario/i.test(e.message) ? 'Deve restare almeno un proprietario.' : 'Operazione non riuscita.', { tone: 'error' });
    }
  };

  if (error) return <ErrorState title="Accessi non caricati" action={<button type="button" className="btn btn--ink" onClick={() => void load()}>Riprova</button>} />;
  if (!members) return <Loading />;
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <div className="admin-sections">
      <section>
        <h2 className="t-h3">Persone con accesso</h2>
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
        <p className="t-small t-faint">Membro: diario, raccolte e proposte di ricette. Collaboratore: anche correzione delle voci del diario di tutti. Proprietario: catalogo, candidate, accessi e dati.</p>
      </section>

      <section className="form">
        <h2 className="t-h3">Invita</h2>
        <p className="t-small t-muted">L'invito vale per l'indirizzo Google indicato: al primo accesso con quell'account il ruolo viene assegnato.</p>
        <div className="field-grid">
          <input aria-label="Email da invitare" className="input" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={__DEMO__ ? 'nome@demo.invalid' : 'indirizzo dell\u2019account Google'} />
          <select aria-label="Ruolo" className="input input--short" value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
            <option value="member">Membro</option>
            <option value="collaborator">Collaboratore</option>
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
        title="Togliere l'accesso?"
        body={<p>{removing?.email} non vedrà più diario e foto. Le pastate che ha scritto restano.</p>}
        confirmLabel="Togli accesso"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const m = removing;
          setRemoving(null);
          if (m) void run(() => backend!.removeMember(m.userId), 'Accesso rimosso.');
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
  const { backend } = useAuth();
  const { recipes, archived, reload } = useCatalog();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stamp = () => new Date().toISOString().slice(0, 10);

  const exportAll = async () => {
    setBusy(true);
    try {
      const [rows, settings, diary, collections, members, invites, proposals, decisions] = await Promise.all([
        backend!.listRecipeRows(),
        backend!.getSettings(),
        backend!.listDiary(),
        backend!.listCollections(),
        backend!.listMembers(),
        backend!.listInvites(),
        backend!.listProposals(),
        backend!.listCatalogDecisions(),
      ]);
      download(`pastata-backup-${stamp()}.json`, {
        format: 'pastata-backup',
        version: 1,
        // La versione vera rifiuta i backup della demo: i dati di prova non passano mai in produzione.
        origin: __DEMO__ ? 'demo' : 'live',
        exportedAt: new Date().toISOString(),
        note: 'Le foto non sono incluse: si scaricano dalla pagina di ogni pastata o dal pannello Supabase (Storage › diary-photos).',
        recipeRows: rows,
        settings,
        diary,
        collections,
        members,
        invites,
        proposals,
        catalogDecisions: decisions,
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
      const data = JSON.parse(await file.text()) as { format?: string; origin?: string; recipeRows?: Array<{ id: string; status: 'active' | 'archived' | 'deleted'; origin: 'catalog' | 'custom'; data: unknown }>; settings?: Record<string, unknown> };
      if (data.format !== 'pastata-backup') throw new Error('formato');
      if (!__DEMO__ && data.origin === 'demo') {
        toast.show('Questo è un backup della versione demo: nella versione vera non si importa.', { tone: 'error' });
        return;
      }
      let n = 0;
      for (const row of data.recipeRows ?? []) {
        if (row.data && !RecipeSchema.safeParse({ ...(row.data as object), id: row.id }).success) continue;
        await backend!.upsertRecipe({ id: row.id, status: row.status, origin: row.origin, data: row.data });
        n++;
      }
      for (const k of ['dedication', 'categories', 'featured', 'profile', 'story'] as const) if (data.settings?.[k] !== undefined) await backend!.setSetting(k, data.settings[k]);
      await reload();
      toast.show(`Ripristinate ${n} modifiche alle ricette e le impostazioni. Il diario si ripristina dalla guida.`);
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
        <h2 className="t-h3">Backup dei dati</h2>
        <p className="t-small t-muted">Ricette modificate o aggiunte, impostazioni, diario con voti, raccolte, accessi, proposte e decisioni sulle candidate, in un file JSON. Le foto non sono incluse. Conservalo in un posto privato: contiene dati personali.</p>
        <button type="button" className="btn btn--ink" disabled={busy} onClick={() => void exportAll()}>
          <Download size={18} aria-hidden="true" /> Scarica backup
        </button>
      </section>
      <section className="form">
        <h2 className="t-h3">Catalogo attuale</h2>
        <p className="t-small t-muted">
          Le {recipes.length} ricette in catalogo e le {archived.length} archiviate, nel formato del ricettario.
        </p>
        <button type="button" className="btn btn--ghost" onClick={() => download(`pastata-ricette-${stamp()}.json`, { version: 1, generatedAt: new Date().toISOString(), recipes: [...recipes, ...archived] })}>
          <Download size={18} aria-hidden="true" /> Scarica ricette
        </button>
      </section>
      <section className="form">
        <h2 className="t-h3">Ripristina da backup</h2>
        <p className="t-small t-muted">Reimporta ricette e impostazioni da un file di backup. Non tocca il diario.</p>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload size={18} aria-hidden="true" /> Scegli file
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void importBackup(e.target.files?.[0])} />
      </section>
    </div>
  );
}
