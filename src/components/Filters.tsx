import { useState } from 'react';
import { X } from 'lucide-react';
import { CATEGORIES, CATEGORY_LABELS, DIETS, type Category, type Diet } from '@/domain/constants';
import { DIET_LABEL } from '@/domain/labels';
import { RATING_LABELS } from '@/domain/ratings';
import type { Filters } from '@/domain/filters';

export function ScalePicker({
  legend,
  hint,
  value,
  onChange,
  labels,
  mode,
}: {
  legend: string;
  hint: string;
  value: number | null;
  onChange: (v: number | null) => void;
  labels: Record<number, string>;
  mode: 'max' | 'min';
}) {
  return (
    <fieldset className="scale">
      <legend className="scale__legend">
        {legend} <span className="t-small t-faint">{hint}</span>
      </legend>
      <div className="scale__opts">
        {[1, 2, 3, 4, 5].map((n) => {
          const on = value === n;
          const inRange = value !== null && (mode === 'max' ? n < value : n > value);
          return (
            <button
              key={n}
              type="button"
              className={`scale__opt ${on ? 'is-on' : ''} ${inRange ? 'is-range' : ''}`}
              aria-pressed={on}
              aria-label={`${mode === 'max' ? 'Fino a' : 'Almeno'} ${n} su 5: ${labels[n]}`}
              onClick={() => onChange(on ? null : n)}
              title={labels[n]}
            >
              <span className="scale__num" aria-hidden="true">
                {n}
              </span>
              <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" className="scale__star">
                <path d="M6 .8l1.55 3.3 3.6.45-2.65 2.5.68 3.57L6 8.85 2.82 10.6l.68-3.57L.85 4.55l3.6-.45z" />
              </svg>
            </button>
          );
        })}
      </div>
      <p className="scale__current t-small t-muted" aria-live="polite">
        {value ? `${mode === 'max' ? 'Fino a' : 'Almeno'}: ${labels[value]!.toLowerCase()}` : 'Qualsiasi'}
      </p>
    </fieldset>
  );
}

export function ChipToggle<T extends string>({
  options,
  labels,
  selected,
  onChange,
  legend,
}: {
  options: readonly T[];
  labels: Record<T, string>;
  selected: T[];
  onChange: (next: T[]) => void;
  legend: string;
}) {
  return (
    <fieldset className="chips-field">
      <legend className="scale__legend">{legend}</legend>
      <div className="chip-row">
        {options.map((o) => {
          const on = selected.includes(o);
          return (
            <button
              key={o}
              type="button"
              className={`chip ${on ? 'is-on' : ''}`}
              aria-pressed={on}
              onClick={() => onChange(on ? selected.filter((x) => x !== o) : [...selected, o])}
            >
              {labels[o]}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function TagInput({
  label,
  values,
  onChange,
  suggestions,
  placeholder,
  id,
  lowercase = true,
}: {
  lowercase?: boolean;
  label: string;
  values: string[];
  onChange: (v: string[]) => void;
  suggestions: string[];
  placeholder?: string;
  id: string;
}) {
  const [text, setText] = useState('');
  const add = (v: string) => {
    const t = (lowercase ? v.trim().toLowerCase() : v.trim()).slice(0, 40);
    if (t && !values.includes(t)) onChange([...values, t].slice(0, 12));
    setText('');
  };
  const matches = text.length >= 2 ? suggestions.filter((s) => s.includes(text.toLowerCase()) && !values.includes(s)).slice(0, 6) : [];
  return (
    <div className="taginput">
      <label htmlFor={id} className="scale__legend">
        {label}
      </label>
      <div className="taginput__box">
        {values.map((v) => (
          <span key={v} className="chip is-on chip--removable">
            {v}
            <button type="button" aria-label={`Rimuovi ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
              <X size={14} aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          className="taginput__input"
          value={text}
          placeholder={values.length ? '' : placeholder}
          enterKeyHint="done"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add(text);
            } else if (e.key === 'Backspace' && !text && values.length) {
              onChange(values.slice(0, -1));
            }
          }}
        />
      </div>
      {matches.length > 0 && (
        <ul className="suggest" role="list">
          {matches.map((m) => (
            <li key={m}>
              <button type="button" className="suggest__item" onClick={() => add(m)}>
                {m}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Allineati alla scala della velocità: 20 = cinque stelle, 25, 30, 40.
const TIMES = [15, 20, 25, 30, 40];

export function FilterFields({
  f,
  set,
  vocabulary,
  showCollections,
  showProvenance = false,
}: {
  f: Filters;
  set: (patch: Partial<Filters>) => void;
  vocabulary: string[];
  showCollections: boolean;
  /** Mostra la scelta della provenienza (non serve nella pagina che è già solo di Seppia). */
  showProvenance?: boolean;
}) {
  return (
    <div className="filter-fields">
      {showProvenance && (
        <fieldset className="chips-field">
          <legend className="scale__legend">Provenienza</legend>
          <div className="chip-row">
            {(
              [
                [null, 'Tutte'],
                ['originale', 'Ricettario originale'],
                ['seppia', 'Le ricette di Seppia'],
              ] as const
            ).map(([k, l]) => (
              <button key={l} type="button" className={`chip ${(f.from ?? null) === k ? 'is-on' : ''}`} aria-pressed={(f.from ?? null) === k} onClick={() => set({ from: k })}>
                {l}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <TagInput
        id="f-ing"
        label="Con questi ingredienti"
        values={f.ingredients}
        onChange={(ingredients) => set({ ingredients })}
        suggestions={vocabulary}
        placeholder="es. limone, tonno…"
      />
      <fieldset className="chips-field">
        <legend className="scale__legend">Tempo totale massimo</legend>
        <div className="chip-row">
          {TIMES.map((t) => (
            <button key={t} type="button" className={`chip ${f.timeMax === t ? 'is-on' : ''}`} aria-pressed={f.timeMax === t} onClick={() => set({ timeMax: f.timeMax === t ? null : t })}>
              {t} min
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="chips-field">
        <legend className="scale__legend">Spesa</legend>
        <div className="chip-row">
          {(
            [
              ['A', 'Solo spesa semplice'],
              ['B', 'Niente sperimentali'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" className={`chip ${f.availMax === k ? 'is-on' : ''}`} aria-pressed={f.availMax === k} onClick={() => set({ availMax: f.availMax === k ? null : k })}>
              {l}
            </button>
          ))}
        </div>
      </fieldset>
      <ScalePicker legend="Costo" hint="massimo" value={f.costMax} onChange={(costMax) => set({ costMax })} labels={RATING_LABELS.cost} mode="max" />
      <ScalePicker legend="Velocità" hint="minima" value={f.speedMin} onChange={(speedMin) => set({ speedMin })} labels={RATING_LABELS.speed} mode="min" />
      <ScalePicker legend="Complessità" hint="massima" value={f.complexityMax} onChange={(complexityMax) => set({ complexityMax })} labels={RATING_LABELS.complexity} mode="max" />
      <ChipToggle<Diet> legend="Preferenze" options={DIETS} labels={DIET_LABEL} selected={f.diets} onChange={(diets) => set({ diets })} />
      <ChipToggle<Category> legend="Tipo" options={CATEGORIES} labels={CATEGORY_LABELS} selected={f.categories} onChange={(categories) => set({ categories })} />
      {showCollections && (
        <fieldset className="chips-field">
          <legend className="scale__legend">Le tue raccolte</legend>
          <div className="chip-row">
            {(
              [
                ['favorite', 'Preferite'],
                ['to_try', 'Da provare'],
                ['not_cooked', 'Mai cucinate'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" className={`chip ${f.collection === k ? 'is-on' : ''}`} aria-pressed={f.collection === k} onClick={() => set({ collection: f.collection === k ? null : k })}>
                {l}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
