import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Copy, MessageCircle, Minus, Plus, Share2, Trash2, X } from 'lucide-react';
import { useCatalog } from '@/state/catalog';
import { shoppingStore } from '@/state/shopping';
import { useStore } from '@/state/storage';
import { useToast } from '@/state/toast';
import { aggregate, groupByCategory, shoppingText, type ShoppingItem } from '@/domain/shopping';
import { shoppingCategory } from '@/domain/ingredients';
import { clampServings, formatQuantity, SERVINGS_MAX } from '@/domain/scaling';
import { fold } from '@/domain/text';
import { RecipeNumber } from '@/components/Brand';
import { Confirm } from '@/components/Sheet';
import { EmptyState } from '@/components/States';
import { usePageTitle } from '@/lib/usePageTitle';

export default function Shopping() {
  usePageTitle('Spesa');
  const { byId, recipes } = useCatalog();
  const toast = useToast();
  const s = useStore(shoppingStore);
  const [text, setText] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const items: ShoppingItem[] = useMemo(() => {
    const auto = aggregate(recipes, s.sources).filter((i) => !s.removed.includes(i.key));
    const manual: ShoppingItem[] = s.manual.map((m) => ({ ...m, recipes: [], pantry: false, optional: false, manual: true }));
    return [...auto, ...manual];
  }, [recipes, s.sources, s.removed, s.manual]);

  const toBuy = items.filter((i) => !i.pantry || i.manual);
  const pantry = items.filter((i) => i.pantry && !i.manual);
  const done = new Set(s.checked);
  const left = items.filter((i) => !done.has(i.key)).length;

  const toggle = (key: string) => shoppingStore.set((st) => ({ ...st, checked: st.checked.includes(key) ? st.checked.filter((k) => k !== key) : [...st.checked, key] }));
  const remove = (it: ShoppingItem) =>
    shoppingStore.set((st) =>
      it.manual ? { ...st, manual: st.manual.filter((m) => m.key !== it.key) } : { ...st, removed: [...st.removed, it.key], checked: st.checked.filter((k) => k !== it.key) },
    );
  const setServings = (recipeId: string, n: number) =>
    shoppingStore.set((st) => ({ ...st, sources: st.sources.map((x) => (x.recipeId === recipeId ? { ...x, servings: clampServings(n) } : x)) }));
  const removeSource = (recipeId: string) => shoppingStore.set((st) => ({ ...st, sources: st.sources.filter((x) => x.recipeId !== recipeId) }));

  const addManual = () => {
    const name = text.trim().slice(0, 60);
    if (!name) return;
    const key = `manual:${fold(name)}`;
    if (!s.manual.some((m) => m.key === key)) {
      shoppingStore.set((st) => ({ ...st, manual: [...st.manual, { key, name, qty: null, unit: 'qb', category: shoppingCategory(name) }] }));
    }
    setText('');
  };

  const body = () => shoppingText(items.map((i) => ({ ...i, done: done.has(i.key) })));
  const share = async () => {
    const t = body();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Spesa — PASTATA?!', text: t });
      } catch {
        /* annullato */
      }
    } else void copy();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body());
      toast.show('Lista copiata.');
    } catch {
      toast.show('Copia non riuscita.', { tone: 'error' });
    }
  };

  const empty = s.sources.length === 0 && s.manual.length === 0;

  const renderList = (list: ShoppingItem[]) =>
    groupByCategory(list).map(([cat, l]) => (
      <div key={cat} className="shop-group">
        <h3 className="shop-group__title t-data">{cat}</h3>
        <ul className="shop-list">
          {l.map((i) => {
            const on = done.has(i.key);
            return (
              <li key={i.key} className={`shop-item ${on ? 'is-done' : ''}`}>
                <label className="check">
                  <input type="checkbox" checked={on} onChange={() => toggle(i.key)} />
                  <span className="check__box" aria-hidden="true" />
                  <span className="check__name">
                    {i.name}
                    {i.optional && <span className="t-faint"> (facoltativo)</span>}
                  </span>
                  {i.manual ? null : <span className="check__qty t-data">{formatQuantity(i.qty, i.unit)}</span>}
                </label>
                <button type="button" className="icon-btn icon-btn--sm" aria-label={`Togli ${i.name}`} onClick={() => remove(i)}>
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    ));

  return (
    <div className="page wrap page--narrow shopping">
      <header className="page-head">
        <h1 className="t-h1">Spesa</h1>
        {!empty && (
          <p className="t-muted">
            <span className="t-data">{left}</span> {left === 1 ? 'cosa da prendere' : 'cose da prendere'}
          </p>
        )}
      </header>

      {empty ? (
        <EmptyState
          title="La lista è vuota"
          pose="spesa"
          action={
            <Link to="/ricette" className="btn btn--ink">
              Scegli una ricetta
            </Link>
          }
        >
          <p>Dalla pagina di una ricetta tocca “Spesa”: gli ingredienti arrivano qui, già sommati e divisi per reparto.</p>
        </EmptyState>
      ) : (
        <>
          {s.sources.length > 0 && (
            <section className="shop-sources" aria-label="Ricette nella lista">
              <ul>
                {s.sources.map((src) => {
                  const r = byId.get(src.recipeId);
                  if (!r) return null;
                  return (
                    <li key={src.recipeId} className="shop-source">
                      <RecipeNumber n={r.number} height={10} />
                      <Link to={`/ricette/${r.slug}`} className="shop-source__title">
                        {r.title}
                      </Link>
                      <div className="stepper stepper--sm" role="group" aria-label={`Persone per ${r.title}`}>
                        <button type="button" className="icon-btn icon-btn--sm" aria-label="Meno" disabled={src.servings <= 1} onClick={() => setServings(r.id, src.servings - 1)}>
                          <Minus size={14} aria-hidden="true" />
                        </button>
                        <output className="t-data">{src.servings}</output>
                        <button type="button" className="icon-btn icon-btn--sm" aria-label="Più" disabled={src.servings >= SERVINGS_MAX} onClick={() => setServings(r.id, src.servings + 1)}>
                          <Plus size={14} aria-hidden="true" />
                        </button>
                      </div>
                      <button type="button" className="icon-btn icon-btn--sm" aria-label={`Togli ${r.title} dalla lista`} onClick={() => removeSource(r.id)}>
                        <X size={16} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <form
            className="add-row"
            onSubmit={(e) => {
              e.preventDefault();
              addManual();
            }}
          >
            <label htmlFor="add-item" className="sr-only">
              Aggiungi alla lista
            </label>
            <input id="add-item" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Aggiungi: pane, acqua frizzante…" enterKeyHint="done" maxLength={60} />
            <button type="submit" className="btn btn--ink" disabled={!text.trim()}>
              Aggiungi
            </button>
          </form>

          <section aria-label="Da comprare">{renderList(toBuy)}</section>

          {pantry.length > 0 && (
            <details className="pantry-box">
              <summary>
                Probabilmente già in casa <span className="t-data t-faint">{pantry.length}</span>
              </summary>
              {renderList(pantry)}
            </details>
          )}

          <div className="share-row">
            <button type="button" className="btn btn--ink" onClick={() => void share()}>
              <Share2 size={18} aria-hidden="true" /> Condividi
            </button>
            <a className="btn btn--ghost" href={`https://wa.me/?text=${encodeURIComponent(body())}`} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} aria-hidden="true" /> WhatsApp
            </a>
            <button type="button" className="btn btn--ghost" onClick={() => void copy()}>
              <Copy size={18} aria-hidden="true" /> Copia
            </button>
          </div>

          <div className="row-actions row-actions--end">
            {s.checked.length > 0 && (
              <button type="button" className="link-btn" onClick={() => shoppingStore.set((st) => ({ ...st, checked: [] }))}>
                Togli le spunte
              </button>
            )}
            {s.removed.length > 0 && (
              <button type="button" className="link-btn" onClick={() => shoppingStore.set((st) => ({ ...st, removed: [] }))}>
                Ripristina tolti ({s.removed.length})
              </button>
            )}
            <button type="button" className="link-btn link-btn--danger" onClick={() => setConfirmClear(true)}>
              <Trash2 size={14} aria-hidden="true" /> Svuota lista
            </button>
          </div>
        </>
      )}

      <Confirm
        open={confirmClear}
        title="Svuotare la lista?"
        body={<p>Tolgo ricette, spunte e aggiunte a mano.</p>}
        confirmLabel="Svuota"
        danger
        onClose={() => setConfirmClear(false)}
        onConfirm={() => {
          shoppingStore.clear();
          setConfirmClear(false);
        }}
      />
    </div>
  );
}
