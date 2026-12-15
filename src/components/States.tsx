import type { ReactNode } from 'react';
import { Mascot, type MascotName } from './Brand';

/** Stato vuoto con la posa adatta al contesto (default: la scimmietta davanti alla padella vuota). */
export function EmptyState({ title, children, action, pose = 'vuoto' }: { title: string; children?: ReactNode; action?: ReactNode; pose?: MascotName }) {
  return (
    <div className="state">
      <Mascot name={pose} size={150} animated className="state__mascot" />
      <h2 className="t-h3">{title}</h2>
      {children ? <div className="state__text t-muted prose">{children}</div> : null}
      {action ? <div className="state__action">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="state state--error" role="alert">
      <h2 className="t-h3">{title}</h2>
      {children ? <div className="state__text t-muted prose">{children}</div> : null}
      {action ? <div className="state__action">{action}</div> : null}
    </div>
  );
}

export function Loading({ label = 'Caricamento' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <Mascot name="seppia" size={72} className="loading__mascot" />
      <span className="t-small t-faint">{label}…</span>
    </div>
  );
}

export function SkeletonCards({ n = 6 }: { n?: number }) {
  return (
    <div className="grid-cards" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="card card--skeleton">
          <div className="sk sk--visual" />
          <div className="sk sk--line" />
          <div className="sk sk--line sk--short" />
        </div>
      ))}
    </div>
  );
}
