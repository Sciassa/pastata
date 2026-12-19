import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { HERO_GLYPHS, SAUCES, TECHNIQUES, UNITS, type HeroGlyph, type Sauce, type Technique, type Unit } from '@/domain/constants';
import { TECHNIQUE_LABEL } from '@/domain/labels';
import { RATING_LABELS } from '@/domain/ratings';
import { ChipToggle } from './Filters';

/**
 * Campi condivisi dai due editor di ricette: quello del ricettario (pannello) e quello di Seppia.
 * Stesso aspetto e stessi comandi; ciò che cambia (caselle in più, limiti) arriva dalle proprietà.
 */

export function move<T>(list: T[], i: number, d: number): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const c = [...list];
  [c[i], c[j]] = [c[j]!, c[i]!];
  return c;
}

function RowTools({ what, onUp, onDown, onDelete }: { what: string; onUp: () => void; onDown: () => void; onDelete: () => void }) {
  return (
    <span className="edit-row__tools">
      <button type="button" className="icon-btn icon-btn--sm" aria-label="Sposta su" onClick={onUp}>
        <ChevronUp size={16} aria-hidden="true" />
      </button>
      <button type="button" className="icon-btn icon-btn--sm" aria-label="Sposta giù" onClick={onDown}>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <button type="button" className="icon-btn icon-btn--sm" aria-label={`Elimina ${what}`} onClick={onDelete}>
        <Trash2 size={16} aria-hidden="true" />
      </button>
    </span>
  );
}

/** «1/2», «1 1/2», «0,5», «2»: la quantità come la si scrive a mano. Vuoto o non leggibile = nessuna quantità. */
export function parseQty(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  const mixed = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(t);
  const frac = /^(\d+)\s*\/\s*(\d+)$/.exec(t);
  const n = mixed ? Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]) : frac ? Number(frac[1]) / Number(frac[2]) : Number(t);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null;
}
const FRACTIONS: Array<[number, string]> = [
  [0.25, '1/4'],
  [1 / 3, '1/3'],
  [0.5, '1/2'],
  [2 / 3, '2/3'],
  [0.75, '3/4'],
];
/** Il contrario: 0.5 → «1/2», 1.5 → «1 1/2», 200 → «200». */
export function formatQty(n: number | null): string {
  if (n === null) return '';
  const whole = Math.floor(n);
  const f = FRACTIONS.find(([v]) => Math.abs(n - whole - v) < 0.004);
  if (f) return whole ? `${whole} ${f[1]}` : f[1];
  return String(n).replace('.', ',');
}

interface IngredientRow {
  name: string;
  qty: number | null;
  unit: Unit;
  group: 'pasta' | 'condimento' | 'dispensa' | 'guarnizione';
}

export function IngredientRows<T extends IngredientRow>({
  rows,
  onChange,
  blank,
  max,
  extra,
  fractions = false,
}: {
  rows: T[];
  onChange: (rows: T[]) => void;
  /** Riga vuota da aggiungere. */
  blank: () => T;
  max: number;
  /** Caselle e campi in più per ogni riga. */
  extra?: (row: T, patch: (p: Partial<T>) => void, i: number) => ReactNode;
  /** Quantità scritte a mano, frazioni comprese («1/2»). */
  fractions?: boolean;
}) {
  const patchAt = (i: number) => (p: Partial<T>) => onChange(rows.map((g, k) => (k === i ? { ...g, ...p } : g)));
  return (
    <>
      <ul className="edit-list">
        {rows.map((g, i) => {
          const patch = patchAt(i);
          const setQty = (qty: number | null) => patch({ qty, unit: qty !== null ? (g.unit === 'qb' ? 'g' : g.unit) : 'qb' } as Partial<T>);
          return (
            <li key={i} className="edit-row">
              <input aria-label="Ingrediente" className="input edit-row__name" value={g.name} onChange={(e) => patch({ name: e.target.value } as Partial<T>)} placeholder="es. pecorino romano" maxLength={80} />
              {fractions ? (
                <QtyText value={g.qty} onChange={setQty} />
              ) : (
                <input aria-label="Quantità" className="input input--short" type="number" min={0} step="any" value={g.qty ?? ''} onChange={(e) => setQty(e.target.value ? Number(e.target.value) : null)} />
              )}
              <select aria-label="Unità" className="input input--short" value={g.unit} onChange={(e) => patch({ unit: e.target.value as Unit, ...(e.target.value === 'qb' ? { qty: null } : {}) } as Partial<T>)}>
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u === 'qb' ? 'q.b.' : u}
                  </option>
                ))}
              </select>
              <select aria-label="Gruppo" className="input input--short" value={g.group} onChange={(e) => patch({ group: e.target.value as IngredientRow['group'] } as Partial<T>)}>
                <option value="pasta">pasta</option>
                <option value="condimento">condimento</option>
                <option value="guarnizione">per finire</option>
                <option value="dispensa">dispensa</option>
              </select>
              {extra?.(g, patch, i)}
              <RowTools what="ingrediente" onUp={() => onChange(move(rows, i, -1))} onDown={() => onChange(move(rows, i, 1))} onDelete={() => onChange(rows.filter((_, k) => k !== i))} />
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn btn--ghost" onClick={() => onChange([...rows, blank()])} disabled={rows.length >= max}>
        <Plus size={16} aria-hidden="true" /> Ingrediente
      </button>
    </>
  );
}

/** Quantità come testo libero: si legge quando si esce dal campo, così «1/» a metà scrittura non viene cancellato. */
function QtyText({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <input
      key={value ?? 'vuoto'}
      aria-label="Quantità"
      className="input input--short"
      inputMode="decimal"
      autoComplete="off"
      defaultValue={formatQty(value)}
      placeholder="q.b."
      onBlur={(e) => {
        const v = parseQty(e.target.value);
        if (v !== value) onChange(v);
        else e.target.value = formatQty(value);
      }}
    />
  );
}

interface StepRow {
  text: string;
  minutes: number | null;
  timerMin: number | null;
  technique: Technique | null;
}

export function StepRows<T extends StepRow>({ rows, onChange, blank, max }: { rows: T[]; onChange: (rows: T[]) => void; blank: () => T; max: number }) {
  const patchAt = (i: number, p: Partial<StepRow>) => onChange(rows.map((g, k) => (k === i ? { ...g, ...p } : g)));
  return (
    <>
      <ol className="edit-list">
        {rows.map((s, i) => (
          <li key={i} className="edit-step">
            <div className="edit-step__head">
              <span className="t-data">{String(i + 1).padStart(2, '0')}</span>
              <select aria-label="Tecnica" className="input" value={s.technique ?? 'other'} onChange={(e) => patchAt(i, { technique: e.target.value as Technique })}>
                {TECHNIQUES.map((t) => (
                  <option key={t} value={t}>
                    {TECHNIQUE_LABEL[t]}
                  </option>
                ))}
              </select>
              <input aria-label="Minuti" className="input input--short" type="number" min={0} max={120} placeholder="min" value={s.minutes ?? ''} onChange={(e) => patchAt(i, { minutes: e.target.value ? Number(e.target.value) : null })} />
              <input aria-label="Timer in minuti" className="input input--short" type="number" min={0.5} max={120} step={0.5} placeholder="timer" value={s.timerMin ?? ''} onChange={(e) => patchAt(i, { timerMin: e.target.value ? Number(e.target.value) : null })} />
              <RowTools what="passaggio" onUp={() => onChange(move(rows, i, -1))} onDown={() => onChange(move(rows, i, 1))} onDelete={() => onChange(rows.filter((_, k) => k !== i))} />
            </div>
            <textarea aria-label={`Passaggio ${i + 1}`} className="input" rows={3} maxLength={700} value={s.text} onChange={(e) => patchAt(i, { text: e.target.value })} />
          </li>
        ))}
      </ol>
      <button type="button" className="btn btn--ghost" onClick={() => onChange([...rows, blank()])} disabled={rows.length >= max}>
        <Plus size={16} aria-hidden="true" /> Passaggio
      </button>
    </>
  );
}

/** Scelta di un voto da 1 a 5, con la sua etichetta. */
export function RatingChoice({ kind, value, onChange, legend }: { kind: 'cost' | 'complexity' | 'speed'; value: number | null; onChange: (n: number) => void; legend?: string }) {
  return (
    <fieldset className="field">
      <legend>{legend ?? { cost: 'Costo', complexity: 'Complessità', speed: 'Velocità' }[kind]}</legend>
      <div className="seg-row seg-row--wrap" role="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} className={`seg ${value === n ? 'is-on' : ''}`} onClick={() => onChange(n)}>
            <span className="t-data">{n}</span> {RATING_LABELS[kind][n]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const HERO_LABELS = Object.fromEntries(HERO_GLYPHS.map((h) => [h, h.replace(/-/g, ' ')])) as Record<HeroGlyph, string>;

/** Illustrazione della ricetta: colore del condimento e fino a quattro ingredienti disegnati. */
export function IllustrationFields({
  sauce,
  hero,
  onChange,
  allowEmpty = false,
  heroLabels = HERO_LABELS,
  sauceLabels,
}: {
  sauce: Sauce;
  hero: HeroGlyph[];
  onChange: (v: { sauce: Sauce; hero: HeroGlyph[] }) => void;
  allowEmpty?: boolean;
  heroLabels?: Record<HeroGlyph, string>;
  sauceLabels?: Record<Sauce, string>;
}) {
  return (
    <>
      <div className="field-grid">
        <div className="field">
          <label htmlFor="e-sauce">Colore del condimento (illustrazione)</label>
          <select id="e-sauce" className="input" value={sauce} onChange={(e) => onChange({ sauce: e.target.value as Sauce, hero })}>
            {SAUCES.map((s) => (
              <option key={s} value={s}>
                {sauceLabels?.[s] ?? s}
              </option>
            ))}
          </select>
        </div>
      </div>
      <ChipToggle legend="Ingredienti disegnati (fino a 4)" options={HERO_GLYPHS} labels={heroLabels} selected={hero} onChange={(next) => (next.length || allowEmpty) && onChange({ sauce, hero: next.slice(-4) })} />
    </>
  );
}
