import type { ReactNode } from 'react';
import { DEFAULT_AVATAR, isAvatar, type Avatar as AvatarKey } from '@/domain/social';
import type { Person } from '@/lib/backend';
import { Mascot, type MascotName } from './Brand';

/**
 * Gli avatar sono le illustrazioni di PASTATA?!: nessun caricamento, nessuna foto del profilo Google mostrata ad altri.
 * `art`: la posa; `fill`: quanta parte del cerchio occupa la larghezza del disegno; `tone`: il fondo, dalla palette.
 */
const AVATAR_ART: Record<AvatarKey, { art: MascotName; fill: number; tone: 'pasta' | 'red' | 'well' | 'white'; label: string }> = {
  seppia: { art: 'seppia-testa', fill: 0.8, tone: 'red', label: 'La seppia' },
  scimmia: { art: 'scimmia', fill: 0.74, tone: 'pasta', label: 'La scimmietta' },
  chef: { art: 'chef', fill: 0.84, tone: 'well', label: 'La seppia chef' },
  affamata: { art: 'affamata', fill: 0.78, tone: 'red', label: 'La scimmietta affamata' },
  peperone: { art: 'ingrediente-peperone', fill: 0.62, tone: 'pasta', label: 'Il peperone' },
  robiola: { art: 'ingrediente-robiola', fill: 0.62, tone: 'red', label: 'La robiola' },
  speck: { art: 'ingrediente-speck', fill: 0.62, tone: 'well', label: 'Lo speck' },
  pastata: { art: 'prima-pastata', fill: 0.86, tone: 'pasta', label: 'La pastata' },
};
export const avatarLabel = (name: AvatarKey) => AVATAR_ART[name].label;

/** Cerchio con l'illustrazione scelta. Decorativo: il nome della persona sta sempre scritto accanto. */
export function Avatar({ name, size = 40, className }: { name: AvatarKey | null | undefined; size?: number; className?: string }) {
  const a = AVATAR_ART[isAvatar(name) ? name : DEFAULT_AVATAR];
  return (
    <span className={`avatar avatar--${a.tone} ${className ?? ''}`} style={{ width: size, height: size }} aria-hidden="true">
      <Mascot name={a.art} size={Math.round(size * a.fill)} />
    </span>
  );
}

/** Una persona come la vedono gli altri: avatar, nome, @username. Mai email né identificativi. */
export function PersonLine({ person, note, children, size = 44 }: { person: Person; note?: ReactNode; children?: ReactNode; size?: number }) {
  return (
    <div className="person">
      <Avatar name={person.avatar} size={size} />
      <div className="person__text">
        <span className="person__name">{person.displayName}</span>
        <span className="person__handle">
          @{person.username}
          {note ? <span className="person__note"> · {note}</span> : null}
        </span>
      </div>
      {children ? <div className="person__actions">{children}</div> : null}
    </div>
  );
}

/** Piccola fila di avatar sovrapposti (chi c'era, chi partecipa). */
export function AvatarStack({ people, size = 28, max = 4 }: { people: Array<Pick<Person, 'username' | 'avatar'>>; size?: number; max?: number }) {
  if (!people.length) return null;
  const shown = people.slice(0, max);
  return (
    <span className="avatar-stack" aria-hidden="true">
      {shown.map((p) => (
        <Avatar key={p.username} name={p.avatar} size={size} />
      ))}
      {people.length > shown.length && <span className="avatar-stack__more" style={{ height: size, minWidth: size }}>+{people.length - shown.length}</span>}
    </span>
  );
}
