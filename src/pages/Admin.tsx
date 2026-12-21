import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Archive, Download, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useAuth, ROLE_LABELS } from '@/state/auth';
import { useCatalog } from '@/state/catalog';
import { useToast } from '@/state/toast';
import { CATEGORIES, CATEGORY_LABELS, RecipeSchema, type Category, type Recipe } from '@/domain/schema';
import { readDedication, readProfile, readStory, defaultCategoryLabel, DEFAULT_DEDICATION, DEFAULT_STORY, applyCategoryLabels } from '@/domain/settings';
import { fold } from '@/domain/text';
import { BackendError, type GiftAdminState, type Invite, type Member, type Role, type StorageInfo } from '@/lib/backend';
import { StorageNotice } from '@/components/StorageNotice';
import { SignedInOnly } from '@/components/Gate';
import { Confirm } from '@/components/Sheet';
import { EmptyState, ErrorState, Loading } from '@/components/States';
import { numberText } from '@/components/Brand';
import { useProgressive } from '@/lib/useProgressive';
import { usePageTitle } from '@/lib/usePageTitle';
import { ProposalsTab, QueueTab } from './admin/Queue';

type Tab = 'ricette' | 'coda' | 'proposte' | 'contenuti' | 'accessi' | 'regalo' | 'dati';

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
  const { can, role, backend } = useAuth();
  const [params, setParams] = useSearchParams();
  const owner = can('settings');
  const tabs: Array<[Tab, string]> = [
    ['ricette', 'Ricette'],
    ['coda', 'Candidate'],
    ['proposte', 'Proposte'],
    ['contenuti', 'Contenuti'],
    ['accessi', 'Ruoli nel ricettario'],
    ['dati', 'Dati e backup'],
  ];
  // Il regalo con codice esiste solo nella versione vera (non nella demo).
  if (backend?.gift) tabs.splice(5, 0, ['regalo', 'Regalo']);
  const tab = (tabs.find(([k]) => k === params.get('tab'))?.[0] ?? 'ricette') as Tab;
  // Il pannello (catalogo, candidate, ruoli) è solo di chi gestisce il ricettario; gli altri propongono dal profilo.
  if (!owner)
    return (
      <EmptyState title="Il pannello è di chi gestisce il ricettario" pose="scimmia">
        <p>
          Il diario, le raccolte e gli amici sono tuoi e non passano da qui. Se hai visto una pasta da provare, puoi{' '}
          <Link to="/profilo#proponi">proporre una ricetta</Link>.
        </p>
      </EmptyState>
    );
  return (
    <>
      <ActiveTabInView tab={tab} />
      <p className="t-small t-muted">Ruolo: {role ? ROLE_LABELS[role] : '—'}. Da qui si gestisce il ricettario, non le persone: diari, foto e raccolte di ognuno restano di ognuno e nel pannello non compaiono.</p>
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
        {tab === 'regalo' && owner && <GiftTab />}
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
              {numberText(r.number)} · {r.title}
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
      toast.show(e instanceof Error && /owner|proprietario|gestione|gestisc/i.test(e.message) ? 'Deve restare almeno una persona che gestisce il ricettario.' : 'Operazione non riuscita.', { tone: 'error' });
    }
  };

  if (error) return <ErrorState title="Ruoli non caricati" action={<button type="button" className="btn btn--ink" onClick={() => void load()}>Riprova</button>} />;
  if (!members) return <Loading />;
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <div className="admin-sections">
      <section>
        <h2 className="t-h3">Chi ha un ruolo nel ricettario</h2>
        <p className="t-small t-muted">Per avere un account non serve un invito: chiunque acceda con Google ha il suo diario. Qui compare solo chi ha un ruolo nel ricettario.</p>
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
          {ROLE_LABELS.member}: legge la dedica e la storia del regalo. {ROLE_LABELS.collaborator}: come sopra, ed è tra le persone del ricettario. {ROLE_LABELS.owner}: catalogo, candidate, ruoli e impostazioni. Nessun ruolo
          fa vedere il diario, le foto o le raccolte di un'altra persona.
        </p>
      </section>

      <section className="form">
        <h2 className="t-h3">Dai un ruolo</h2>
        <p className="t-small t-muted">Serve solo per dare un ruolo nel ricettario: vale per l'indirizzo Google indicato, e il ruolo viene assegnato al suo prossimo accesso. Per tutto il resto non servono inviti.</p>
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
        title="Togliere il ruolo?"
        body={<p>{removing?.email} non avrà più un ruolo nel ricettario. Il suo account, il suo diario e le sue foto restano suoi: da qui non si toccano.</p>}
        confirmLabel="Togli il ruolo"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const m = removing;
          setRemoving(null);
          if (m) void run(() => backend!.removeMember(m.userId), 'Ruolo tolto.');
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
        toast.show('Questo è un backup della versione demo: nella versione vera non si importa.', { tone: 'error' });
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
      for (const k of ['dedication', 'categories', 'featured', 'profile', 'story'] as const) if (data.settings?.[k] !== undefined) await backend!.setSetting(k, data.settings[k]);
      await reload();
      toast.show(`Ripristinate ${n} modifiche alle ricette e le impostazioni.${personal ? ' Le ricette di Seppia non sono state toccate.' : ''}`);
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
          Ricette modificate o aggiunte, impostazioni, ruoli, proposte e decisioni sulle candidate, in un file JSON. Non contiene diari, foto, raccolte o amicizie di nessuno: i tuoi dati personali li scarichi dal{' '}
          <Link to="/profilo#privacy">profilo</Link>. Conservalo in un posto privato: ci sono gli indirizzi email di chi ha un ruolo.
        </p>
        <button type="button" className="btn btn--ink" disabled={busy} onClick={() => void exportAll()}>
          <Download size={18} aria-hidden="true" /> Scarica backup
        </button>
      </section>
      {backend?.storage && <PhotoStorage />}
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
        <p className="t-small t-muted">Reimporta ricette e impostazioni da un file di backup. Non tocca i diari di nessuno né le ricette di Seppia.</p>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload size={18} aria-hidden="true" /> Scegli file
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => void importBackup(e.target.files?.[0])} />
      </section>
    </div>
  );
}

const mb = (n: number | undefined) => `${((n ?? 0) / 1_000_000).toFixed(n && n < 10_000_000 ? 1 : 0)} MB`;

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
        toast.show('Pulizia fatta.');
      })
      .catch(() => toast.show('Pulizia non riuscita.', { tone: 'error' }));

  const pct = info?.usedBytes !== undefined && info.quotaBytes ? Math.min(100, Math.round((info.usedBytes / info.quotaBytes) * 100)) : 0;
  return (
    <section className="form" aria-labelledby="h-storage">
      <h2 id="h-storage" className="t-h3">
        Spazio delle foto
      </h2>
      <p className="t-small t-muted">Quanto spazio occupano, in tutto, le foto di tutti i diari. Sono solo numeri: le foto e i ricordi degli altri da qui non si vedono e non si scaricano.</p>
      {failed && (
        <p className="t-small t-muted">
          Lo spazio non è leggibile in questo momento.{' '}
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
          {(info.toDelete ?? 0) + (info.pending ?? 0) > 0 && (
            <p className="t-small t-muted">
              Ci sono {(info.toDelete ?? 0) + (info.pending ?? 0)} residui di foto eliminate o caricamenti interrotti
              {(info.toDeleteBytes ?? 0) + (info.pendingBytes ?? 0) > 0 ? ` (${mb((info.toDeleteBytes ?? 0) + (info.pendingBytes ?? 0))})` : ''}: contano nello spazio usato finché non vengono
              puliti.{' '}
              <button type="button" className="link-btn" onClick={() => void cleanup()}>
                Pulisci
              </button>
            </p>
          )}
        </>
      )}
      <p className="t-small t-muted">
        Le foto vecchie non vengono mai cancellate da sole. Le tue le scarichi dal <Link to="/profilo#privacy">profilo</Link>, in un archivio ZIP con l’elenco e l’impronta di ogni file.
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

/** Codice regalo monouso: si crea qui, si vede una volta sola, e chi lo usa prende la gestione del ricettario. */
function GiftTab() {
  const { backend } = useAuth();
  const toast = useToast();
  const [state, setState] = useState<GiftAdminState | null>(null);
  const [failed, setFailed] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [days, setDays] = useState('0');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'create' | 'revoke' | null>(null);
  const load = useCallback(() => {
    setFailed(false);
    backend?.gift
      ?.adminState()
      .then(setState)
      .catch(() => setFailed(true));
  }, [backend]);
  useEffect(load, [load]);
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

  const create = async () => {
    setBusy(true);
    try {
      const res = await backend!.gift!.create(Number(days) || null);
      setCode(res.code);
      load();
    } catch (e) {
      toast.show(e instanceof BackendError && e.message ? e.message : 'Codice non creato: controlla la connessione.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const revoke = async () => {
    setBusy(true);
    try {
      await backend!.gift!.revoke();
      setCode(null);
      load();
      toast.show('Codice annullato: non vale più.');
    } catch {
      toast.show('Non riuscito: controlla la connessione.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (failed) return <ErrorState title="Stato del regalo non disponibile" action={<button type="button" className="btn btn--ink" onClick={load}>Riprova</button>}><p>Controlla la connessione.</p></ErrorState>;
  if (!state) return <Loading label="Carico lo stato del regalo" />;
  return (
    <div className="admin-sections">
      <section className="form" aria-labelledby="h-gift">
        <h2 id="h-gift" className="t-h3">
          Codice regalo
        </h2>
        {!state.configured ? (
          <p className="t-small t-muted">Il regalo non è ancora configurato sul server (manca il segreto dei codici). È un passaggio della guida di pubblicazione.</p>
        ) : state.state === 'redeemed' ? (
          <p>
            Regalo scartato il {day(state.redeemedAt)}
            {state.redeemedBy ? ` da ${state.redeemedBy}` : ''}. Il codice non vale più e non se ne possono creare altri.
          </p>
        ) : (
          <>
            <p className="t-small t-muted">
              Chi apre la pagina del regalo, entra con Google e scrive questo codice prende la gestione del ricettario; chi la aveva resta in collaborazione. Insieme al regalo riceve, condiviso, il ricordo della
              Pastata #001 (resta tuo), e diventate amici in cucina. Nient'altro di tuo passa: né il diario, né le foto, né le raccolte. Il codice vale una volta sola e qui si vede una volta sola:
              nel database non c’è, quindi non si può rileggere. Se lo perdi, creane un altro (il precedente smette di valere).
            </p>
            <p className="t-small">
              {state.state === 'active' && `C’è un codice valido, creato il ${day(state.createdAt)}${state.expiresAt ? `, scade il ${day(state.expiresAt)}` : ', senza scadenza'}.`}
              {state.state === 'expired' && `L’ultimo codice è scaduto il ${day(state.expiresAt)}.`}
              {state.state === 'revoked' && 'L’ultimo codice è stato annullato.'}
              {state.state === 'none' && 'Nessun codice creato.'}
            </p>
            {code && (
              <div className="callout" role="status">
                <p className="t-small">Scrivilo adesso sulla cartolina. Chiusa questa pagina non si può più vedere.</p>
                <p className="gift-code" data-testid="gift-code">
                  {code}
                </p>
                <button type="button" className="btn btn--ghost" onClick={() => void navigator.clipboard?.writeText(code).then(() => toast.show('Codice copiato.'))}>
                  Copia
                </button>
              </div>
            )}
            <div className="field">
              <label htmlFor="gift-days">Scadenza</label>
              <select id="gift-days" className="input" value={days} onChange={(e) => setDays(e.target.value)}>
                <option value="0">Nessuna scadenza</option>
                <option value="30">30 giorni</option>
                <option value="90">90 giorni</option>
                <option value="365">Un anno</option>
              </select>
            </div>
            <div className="row-actions">
              <button type="button" className="btn btn--ink" disabled={busy} onClick={() => (state.state === 'active' ? setConfirm('create') : void create())}>
                {state.state === 'active' ? 'Crea un codice nuovo' : 'Crea il codice regalo'}
              </button>
              {state.state === 'active' && (
                <button type="button" className="link-btn link-btn--danger" disabled={busy} onClick={() => setConfirm('revoke')}>
                  Annulla il codice
                </button>
              )}
            </div>
          </>
        )}
      </section>
      <Confirm
        open={confirm !== null}
        title={confirm === 'create' ? 'Creare un codice nuovo?' : 'Annullare il codice?'}
        body={<p>{confirm === 'create' ? 'Il codice attuale smette di valere subito. Se è già su una cartolina, quella cartolina non funzionerà più.' : 'Il codice attuale smette di valere subito. Potrai crearne un altro.'}</p>}
        confirmLabel={confirm === 'create' ? 'Crea nuovo codice' : 'Annulla codice'}
        danger
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const what = confirm;
          setConfirm(null);
          void (what === 'create' ? create() : revoke());
        }}
      />
    </div>
  );
}
