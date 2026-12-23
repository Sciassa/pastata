import { useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { QUERY_MAX } from '@/domain/filters';

/**
 * Barra di ricerca il cui valore vive nell'indirizzo della pagina. Il testo digitato resta qui com'è, spazi compresi;
 * nell'indirizzo va la ricerca ripulita. Se la casella rileggesse il testo dall'indirizzo, lo spazio appena digitato
 * sparirebbe prima della parola successiva.
 */
export function SearchField({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (q: string) => void; autoFocus?: boolean }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  /** Ricerche mandate da qui e non ancora tornate dall'indirizzo: digitando in fretta possono arrivare in ritardo. */
  const [sent, setSent] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  if (value !== seen) {
    setSeen(value);
    const i = sent.indexOf(value);
    setSent(i < 0 || value === sent.at(-1) ? [] : sent.slice(i + 1));
    // Non l'ho mandata io: azzeramento dei filtri, collegamento, tasto indietro.
    if (i < 0) setText(value);
  }

  const type = (next: string) => {
    setText(next);
    const q = next.trim().slice(0, QUERY_MAX);
    if (q === (sent.at(-1) ?? seen)) return;
    setSent([...sent, q]);
    onChange(q);
  };

  return (
    <label className="search">
      <Search size={18} strokeWidth={1.75} aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input ref={input} type="search" value={text} maxLength={QUERY_MAX} placeholder="Ricetta o ingrediente" autoFocus={autoFocus} enterKeyHint="search" onChange={(e) => type(e.target.value)} />
      {text && (
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          aria-label="Cancella ricerca"
          onClick={() => {
            type('');
            input.current?.focus();
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </label>
  );
}
