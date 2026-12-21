import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { useAuth } from '@/state/auth';
import { useToast } from '@/state/toast';
import {
  ALLERGENS,
  CATEGORIES,
  CATEGORY_LABELS,
  CUISINES,
  PASTA_SHAPES,
  RecipeSchema,
  type Diet,
  type Ingredient,
  isEditorial,
  type EditorialRecipe as Recipe,
  type Step,
} from '@/domain/schema';
import { ALLERGEN_LABEL, CUISINE_LABEL, PASTA_LABEL } from '@/domain/labels';
import { RATING_LABELS, speedFromMinutes } from '@/domain/ratings';
import { classifyAvailability } from '@/domain/availability';
import { dietFlags } from '@/domain/ingredients';
import { nextNumber } from '@/domain/reconcile';
import { canonicalUrl, shortHash, slugify } from '@/domain/text';
import { SignedInOnly } from '@/components/Gate';
import { ChipToggle } from '@/components/Filters';
import { IllustrationFields, IngredientRows, RatingChoice, StepRows } from '@/components/RecipeFields';
import { RecipeVisual } from '@/components/RecipeVisual';
import { EmptyState } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';

const STEPS = ['Fonte', 'Base', 'Ingredienti', 'Procedimento', 'Valutazioni', 'Controllo'] as const;
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const today = () => new Date().toISOString().slice(0, 10);

function platformOf(url: string): Recipe['source']['platform'] {
  if (/tiktok\.com/.test(url)) return 'tiktok';
  if (/instagram\.com/.test(url)) return 'instagram';
  if (/youtube\.com|youtu\.be/.test(url)) return 'youtube';
  return 'website';
}
function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^(www|m)\./, '');
  } catch {
    return '';
  }
}

function blank(number: number): Recipe {
  return {
    id: '',
    slug: '',
    number,
    title: '',
    description: '',
    category: 'salvacena',
    tags: [],
    diets: [],
    cuisine: 'italiana',
    pasta: { shape: 'spaghetti', alternatives: [] },
    servings: 2,
    ingredients: [
      { name: '', qty: 200, unit: 'g', group: 'pasta', essential: true, optional: false, pantry: false },
      { name: '', qty: null, unit: 'g', group: 'condimento', essential: true, optional: false, pantry: false },
    ],
    times: { prep: 5, cook: 12, total: 20 },
    ratings: { cost: 2, speed: 5, complexity: 2 },
    steps: [
      { text: '', minutes: null, timerMin: null, technique: 'boil' },
      { text: '', minutes: null, timerMin: null, technique: 'toss' },
    ],
    substitutions: [],
    mistakes: [],
    foodSafety: [],
    allergens: ['glutine'],
    equipment: [],
    pairing: { wine: { style: '', why: '' }, beer: { style: '', why: '' }, soft: { style: '', why: '' } },
    source: {
      url: '',
      platform: 'website',
      domain: '',
      publication: '',
      author: '',
      authorKey: 'owner',
      verification: 'owner',
      contentBasis: 'owner',
      verifiedAt: today(),
      evidence: 'Aggiunta dal pannello da chi gestisce il ricettario.',
    },
    visual: { kind: 'illustration', sauce: 'rosso', hero: ['tomato'] },
    editorial: { adapted: '', estimated: false },
    availability: { level: 'A', adaptedLevel: 'A', special: [] },
    status: 'active',
  };
}

export default function RecipeEditor() {
  const { id } = useParams();
  usePageTitle(id ? 'Modifica ricetta' : 'Nuova ricetta', { noindex: true });
  return (
    <div className="page wrap page--narrow">
      <SignedInOnly what="la modifica delle ricette">
        <Gatekeeper id={id} />
      </SignedInOnly>
    </div>
  );
}

function Gatekeeper({ id }: { id?: string }) {
  const { can } = useAuth();
  const { byId, recipes, archived } = useCatalog();
  const [params] = useSearchParams();
  if (!can('editRecipes'))
    return (
      <EmptyState title="Il catalogo lo modifica chi gestisce il ricettario" pose="scimmia">
        <p>
          Hai una ricetta da suggerire? <Link to="/profilo#proponi">Proponila dal profilo</Link>: arriva nel pannello di chi gestisce il ricettario.
        </p>
      </EmptyState>
    );
  const found = id ? byId.get(id) : undefined;
  if (found && !isEditorial(found))
    return (
      <EmptyState title="Questa è una ricetta di Seppia" pose="seppia" action={<Link to="/le-ricette-di-seppia" className="btn btn--ink">Le ricette di Seppia</Link>}>
        <p>Le ricette personali si scrivono e si modificano dalla loro sezione, e può farlo solo Seppia.</p>
      </EmptyState>
    );
  const existing = found;
  if (id && !existing) return <EmptyState title="Ricetta non trovata" action={<Link to="/admin" className="btn btn--ink">Pannello</Link>} />;
  // ?fonte=… dalla coda del catalogo o da una proposta: precompila solo il link (il resto si scrive a mano).
  const fonte = params.get('fonte');
  const fresh = blank(nextNumber([...recipes, ...archived]));
  if (!existing && fonte && /^https:\/\/\S+$/.test(fonte)) {
    fresh.source.url = fonte.slice(0, 500);
    try {
      fresh.source.domain = new URL(fonte).hostname.replace(/^www\./, '');
    } catch {
      /* link non valido: resta vuoto */
    }
  }
  return <Wizard key={id ?? 'new'} initial={existing ?? fresh} isNew={!existing} />;
}

function Wizard({ initial, isNew }: { initial: Recipe; isNew: boolean }) {
  const [r, setR] = useState<Recipe>(initial);
  const [step, setStep] = useState(0);
  const [subs, setSubs] = useState(initial.substitutions.join('\n'));
  const [mist, setMist] = useState(initial.mistakes.join('\n'));
  const [safety, setSafety] = useState(initial.foodSafety.join('\n'));
  const [equip, setEquip] = useState(initial.equipment.join('\n'));
  const [spicy, setSpicy] = useState(initial.diets.includes('piccante'));
  const [saving, setSaving] = useState(false);
  const { backend } = useAuth();
  const { reload, staticRecipes } = useCatalog();
  const toast = useToast();
  const navigate = useNavigate();
  const set = (patch: Partial<Recipe>) => setR((x) => ({ ...x, ...patch }));
  const setSource = (patch: Partial<Recipe['source']>) => setR((x) => ({ ...x, source: { ...x.source, ...patch } }));
  /** Ricetta finale: campi derivati calcolati qui (velocità dal tempo, diete dagli ingredienti). */
  const final = useMemo((): Recipe => {
    const names = r.ingredients.map((i) => i.name).filter(Boolean);
    const fl = dietFlags(names);
    const diets: Diet[] = [];
    if (!fl.meat && !fl.fish) diets.push('vegetariana');
    if (!fl.meat && !fl.fish && !fl.animal && !fl.dairy) diets.push('vegana');
    if (!fl.meat) diets.push('senza-carne');
    if (!fl.dairy) diets.push('senza-lattosio');
    if (spicy) diets.push('piccante');
    const url = r.source.url ? canonicalUrl(r.source.url) : '';
    const id = isNew ? `${slugify(r.title || 'ricetta', 60)}-${shortHash(url + r.title + r.number, 4)}` : r.id;
    return {
      ...r,
      id,
      slug: isNew ? id : r.slug,
      diets,
      ratings: { ...r.ratings, speed: speedFromMinutes(r.times.total) },
      substitutions: lines(subs),
      mistakes: lines(mist),
      foodSafety: lines(safety),
      equipment: lines(equip),
      ingredients: r.ingredients.filter((i) => i.name.trim()),
      availability: classifyAvailability(r.ingredients.filter((i) => i.name.trim())),
      steps: r.steps.filter((s) => s.text.trim()),
      source: isNew
        ? { ...r.source, url, domain: domainOf(url), platform: platformOf(url), authorKey: slugify(r.source.author || r.source.publication || 'owner', 40) || 'owner' }
        : r.source,
    };
  }, [r, subs, mist, safety, equip, spicy, isNew]);

  const check = RecipeSchema.safeParse(final);
  const issues = check.success ? [] : check.error.issues.map((i) => `${i.path.join(' › ')}: ${i.message}`);

  const save = async () => {
    if (!check.success || !backend) return;
    setSaving(true);
    try {
      await backend.upsertRecipe({ id: final.id, status: 'active', origin: staticRecipes.some((x) => x.id === final.id) ? 'catalog' : 'custom', data: check.data });
      await reload();
      toast.show(isNew ? 'Ricetta aggiunta al catalogo.' : 'Ricetta aggiornata.');
      navigate(`/ricette/${final.slug}`);
    } catch {
      toast.show('Salvataggio non riuscito: controlla connessione e permessi.', { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="wizard">
      <header className="page-head">
        <p className="t-data t-faint">
          <Link to="/admin">Pannello</Link> / {isNew ? 'Nuova ricetta' : `Ricetta ${r.number}`}
        </p>
        <h1 className="t-h1">{isNew ? 'Nuova ricetta' : r.title}</h1>
      </header>
      <ol className="wizard__steps" aria-label="Passaggi">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" className={`wizard__step ${i === step ? 'is-on' : ''} ${i < step ? 'is-past' : ''}`} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
              <span className="t-data">{i + 1}</span> <span className="wizard__label">{s}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="form">
        {step === 0 && (
          <>
            <p className="t-muted">Parti dal link della ricetta che vi ha ispirato. Riscrivi il procedimento con parole tue: niente copia-incolla dei testi altrui.</p>
            <div className="field">
              <label htmlFor="e-url">Link alla fonte</label>
              <input id="e-url" className="input" type="url" inputMode="url" value={r.source.url} onChange={(e) => setSource({ url: e.target.value.trim() })} placeholder="https://…" disabled={!isNew} />
              {r.source.url && <p className="t-small t-faint">{domainOf(r.source.url) || 'Link non valido'} · {platformOf(r.source.url)}</p>}
            </div>
            <div className="field">
              <label htmlFor="e-author">Autore o creator</label>
              <input id="e-author" className="input" value={r.source.author} onChange={(e) => setSource({ author: e.target.value })} maxLength={120} />
            </div>
            <div className="field">
              <label htmlFor="e-pub">Pubblicazione o canale</label>
              <input id="e-pub" className="input" value={r.source.publication} onChange={(e) => setSource({ publication: e.target.value })} maxLength={120} />
            </div>
            <div className="field">
              <label htmlFor="e-orig">Titolo originale</label>
              <input id="e-orig" className="input" value={r.originalTitle ?? ''} onChange={(e) => set({ originalTitle: e.target.value || undefined })} maxLength={200} />
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <div className="field">
              <label htmlFor="e-title">Titolo</label>
              <input id="e-title" className="input" value={r.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} required />
            </div>
            <div className="field">
              <label htmlFor="e-desc">Descrizione breve</label>
              <textarea id="e-desc" className="input" rows={3} value={r.description} onChange={(e) => set({ description: e.target.value })} maxLength={400} />
            </div>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="e-cat">Tipo</label>
                <select id="e-cat" className="input" value={r.category} onChange={(e) => set({ category: e.target.value as Recipe['category'] })}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="e-cui">Cucina</label>
                <select id="e-cui" className="input" value={r.cuisine} onChange={(e) => set({ cuisine: e.target.value as Recipe['cuisine'] })}>
                  {CUISINES.map((c) => (
                    <option key={c} value={c}>
                      {CUISINE_LABEL[c] ?? c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="e-shape">Formato</label>
                <select id="e-shape" className="input" value={r.pasta.shape} onChange={(e) => set({ pasta: { ...r.pasta, shape: e.target.value as Recipe['pasta']['shape'] } })}>
                  {PASTA_SHAPES.map((c) => (
                    <option key={c} value={c}>
                      {PASTA_LABEL[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="e-serv">Persone</label>
                <input id="e-serv" className="input" type="number" min={1} max={12} value={r.servings} onChange={(e) => set({ servings: Math.max(1, Math.min(12, Number(e.target.value) || 2)) })} />
              </div>
            </div>
            <ChipToggle legend="Formati alternativi" options={PASTA_SHAPES.filter((s) => s !== r.pasta.shape)} labels={PASTA_LABEL} selected={r.pasta.alternatives} onChange={(alternatives) => set({ pasta: { ...r.pasta, alternatives: alternatives.slice(0, 6) } })} />
            <div className="field-grid">
              <div className="field">
                <label htmlFor="e-prep">Preparazione (min)</label>
                <input id="e-prep" className="input" type="number" min={0} max={120} value={r.times.prep} onChange={(e) => set({ times: { ...r.times, prep: Number(e.target.value) || 0 } })} />
              </div>
              <div className="field">
                <label htmlFor="e-cook">Cottura (min)</label>
                <input id="e-cook" className="input" type="number" min={0} max={180} value={r.times.cook} onChange={(e) => set({ times: { ...r.times, cook: Number(e.target.value) || 0 } })} />
              </div>
              <div className="field">
                <label htmlFor="e-tot">Totale reale (min)</label>
                <input id="e-tot" className="input" type="number" min={3} max={240} value={r.times.total} onChange={(e) => set({ times: { ...r.times, total: Number(e.target.value) || 3 } })} />
                <p className="t-small t-faint">Tenendo conto di ciò che si fa in parallelo.</p>
              </div>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <p className="t-small t-muted">Dosi per {r.servings} persone. Lascia vuota la quantità per “q.b.”.</p>
            <IngredientRows<Ingredient>
              rows={r.ingredients}
              onChange={(ingredients) => set({ ingredients })}
              blank={() => ({ name: '', qty: null, unit: 'qb', group: 'condimento', essential: false, optional: false, pantry: false })}
              max={30}
              extra={(g, patch) => (
                <>
                  <label className="mini-check">
                    <input type="checkbox" checked={g.essential} onChange={(e) => patch({ essential: e.target.checked })} /> essenziale
                  </label>
                  <label className="mini-check">
                    <input type="checkbox" checked={g.optional} onChange={(e) => patch({ optional: e.target.checked })} /> facoltativo
                  </label>
                  <label className="mini-check">
                    <input type="checkbox" checked={g.pantry} onChange={(e) => patch({ pantry: e.target.checked })} /> di solito in casa
                  </label>
                </>
              )}
            />
            <div className="field">
              <label htmlFor="e-eq">Attrezzatura (una per riga)</label>
              <textarea id="e-eq" className="input" rows={2} value={equip} onChange={(e) => setEquip(e.target.value)} />
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <StepRows<Step> rows={r.steps} onChange={(steps) => set({ steps })} blank={() => ({ text: '', minutes: null, timerMin: null, technique: 'toss' })} max={14} />
            <div className="field">
              <label htmlFor="e-subs">Sostituzioni (una per riga)</label>
              <textarea id="e-subs" className="input" rows={3} value={subs} onChange={(e) => setSubs(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="e-mist">Errori da evitare (uno per riga)</label>
              <textarea id="e-mist" className="input" rows={3} value={mist} onChange={(e) => setMist(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="e-safe">Sicurezza alimentare (una per riga)</label>
              <textarea id="e-safe" className="input" rows={2} value={safety} onChange={(e) => setSafety(e.target.value)} />
            </div>
          </>
        )}

        {step === 4 && (
          <>
            {(['cost', 'complexity'] as const).map((k) => (
              <RatingChoice key={k} kind={k} value={r.ratings[k]} onChange={(n) => set({ ratings: { ...r.ratings, [k]: n } })} />
            ))}
            <p className="t-small t-muted">
              Velocità calcolata dal tempo totale: <strong>{RATING_LABELS.speed[speedFromMinutes(r.times.total)]}</strong> ({r.times.total} min).
            </p>
            <label className="mini-check">
              <input type="checkbox" checked={spicy} onChange={(e) => setSpicy(e.target.checked)} /> Piccante
            </label>
            <ChipToggle legend="Allergeni indicativi" options={ALLERGENS} labels={ALLERGEN_LABEL as Record<(typeof ALLERGENS)[number], string>} selected={r.allergens} onChange={(allergens) => set({ allergens })} />
            {(
              [
                ['wine', 'Vino'],
                ['beer', 'Birra'],
                ['soft', 'Senza alcol'],
              ] as const
            ).map(([k, l]) => (
              <fieldset key={k} className="field">
                <legend>{l}</legend>
                <input aria-label={`${l}: stile`} className="input" placeholder="Stile, es. bianco secco e sapido" value={r.pairing[k].style} maxLength={120} onChange={(e) => set({ pairing: { ...r.pairing, [k]: { ...r.pairing[k], style: e.target.value } } })} />
                <input aria-label={`${l}: perché`} className="input" placeholder="Perché funziona (acidità, grassezza, piccante…)" value={r.pairing[k].why} maxLength={320} onChange={(e) => set({ pairing: { ...r.pairing, [k]: { ...r.pairing[k], why: e.target.value } } })} />
              </fieldset>
            ))}
            <IllustrationFields sauce={r.visual.sauce} hero={r.visual.hero} onChange={(v) => set({ visual: { ...r.visual, ...v } })} />
            <div className="field">
              <label htmlFor="e-adapt">Adattamenti rispetto alla fonte</label>
              <textarea id="e-adapt" className="input" rows={2} maxLength={900} value={r.editorial.adapted} onChange={(e) => set({ editorial: { ...r.editorial, adapted: e.target.value } })} />
            </div>
          </>
        )}

        {step === 5 && (
          <div className="review">
            <div className="review__visual">
              <RecipeVisual recipe={final} size={40} />
            </div>
            <h2 className="t-h2">{final.title || 'Senza titolo'}</h2>
            <p className="t-small t-muted">
              N. {final.number} · {final.ingredients.length} ingredienti · {final.steps.length} passaggi · {final.times.total} min
            </p>
            {issues.length ? (
              <div className="callout callout--warn" role="alert">
                <p>Prima di salvare manca qualcosa:</p>
                <ul className="bullets t-small">
                  {issues.slice(0, 12).map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="callout">Tutto a posto. Salvando, la ricetta compare subito nel catalogo per tutti.</p>
            )}
          </div>
        )}
      </div>

      <div className="form__actions">
        <button type="button" className="btn btn--ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          <ArrowLeft size={18} aria-hidden="true" /> Indietro
        </button>
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn btn--ink" onClick={() => setStep((s) => s + 1)}>
            Avanti <ArrowRight size={18} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" className="btn btn--primary" onClick={() => void save()} disabled={!check.success || saving}>
            {saving ? 'Salvo…' : 'Salva ricetta'}
          </button>
        )}
      </div>
    </div>
  );
}
