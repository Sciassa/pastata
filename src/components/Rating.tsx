import { RATING_HINT, RATING_NAMES, ratingLabel, type RatingKind } from '@/domain/ratings';

function Star({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" className={on ? 'star star--on' : 'star'}>
      <path d="M6 .8l1.55 3.3 3.6.45-2.65 2.5.68 3.57L6 8.85 2.82 10.6l.68-3.57L.85 4.55l3.6-.45z" />
    </svg>
  );
}

export function Stars({ value, label }: { value: number; label: string }) {
  return (
    <span className="stars" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} on={i <= value} />
      ))}
    </span>
  );
}

/** Riga di specifica: nome, stelle, etichetta. Sempre con testo, mai solo stelle. */
export function RatingRow({ kind, value, compact = false, extra }: { kind: RatingKind; value: number; compact?: boolean; extra?: string }) {
  const label = ratingLabel(kind, value);
  const aria = `${RATING_NAMES[kind]}: ${value} su 5, ${label}. ${RATING_HINT[kind]}.`;
  if (compact) {
    return (
      <span className="rating rating--compact" title={aria}>
        <span className="rating__name">{RATING_NAMES[kind]}</span>
        <Stars value={value} label={aria} />
      </span>
    );
  }
  return (
    <div className="rating">
      <dt className="rating__name">{RATING_NAMES[kind]}</dt>
      <dd className="rating__value">
        <Stars value={value} label={aria} />
        <span className="rating__label">
          {label}
          {extra ? <span className="t-data t-faint"> · {extra}</span> : null}
        </span>
      </dd>
    </div>
  );
}
