import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Check } from 'lucide-react';
import { useAuth } from '@/state/auth';
import type { Backend, DiaryEntry, MemoryPerson, Person } from '@/lib/backend';
import { Avatar } from './Avatar';

const STATUS_NOTE: Record<MemoryPerson['status'], string> = {
  invited: 'invito in attesa',
  accepted: 'ha accettato',
  declined: 'ha rifiutato',
};

/** I miei amici, letti una volta quando serve sceglierli. null: sto caricando. */
export function useFriends(enabled = true): Person[] | null {
  const { backend, status } = useAuth();
  const [friends, setFriends] = useState<Person[] | null>(null);
  useEffect(() => {
    if (!enabled || !backend || status !== 'user') return;
    let alive = true;
    backend
      .friends()
      .then((f) => alive && setFriends(f.friends))
      .catch(() => alive && setFriends([]));
    return () => {
      alive = false;
    };
  }, [enabled, backend, status]);
  return friends;
}

/**
 * Scelta degli amici da collegare a un ricordo. Si invitano solo gli amici; chi è già collegato resta visibile
 * (con il suo stato) anche se nel frattempo l'amicizia è finita, così lo si può togliere.
 */
export function FriendPicker({ friends, linked = [], selected, onChange }: { friends: Person[] | null; linked?: MemoryPerson[]; selected: string[]; onChange: (usernames: string[]) => void }) {
  if (friends === null) return <p className="t-small t-muted">Cerco i tuoi amici…</p>;
  const all: Person[] = [...friends];
  for (const p of linked) if (!all.some((f) => f.username === p.username)) all.push(p);
  if (all.length === 0)
    return (
      <p className="friend-picker__empty t-small">
        Non hai ancora amici su PASTATA?!. <Link to="/amici">Trovali dalla pagina Amici</Link>: basta il loro username. Poi potrai invitarli ai tuoi ricordi.
      </p>
    );
  const toggle = (u: string) => onChange(selected.includes(u) ? selected.filter((x) => x !== u) : [...selected, u]);
  return (
    <ul className="friend-picker" role="list">
      {all.map((p) => {
        const on = selected.includes(p.username);
        const status = linked.find((l) => l.username === p.username)?.status;
        return (
          <li key={p.username}>
            <button type="button" className={`friend-chip ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => toggle(p.username)}>
              <Avatar name={p.avatar} size={32} />
              <span className="friend-chip__text">
                <span className="friend-chip__name">{p.displayName}</span>
                <span className="friend-chip__note">{status && (on || status === 'declined') ? STATUS_NOTE[status] : `@${p.username}`}</span>
              </span>
              <span className="friend-chip__check" aria-hidden="true">
                {on && <Check size={16} strokeWidth={3} />}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Chi è collegato al ricordo adesso (in attesa o accettato): è l'elenco da cui parte la scelta. */
export const linkedUsernames = (people: MemoryPerson[]) => people.filter((p) => p.status !== 'declined').map((p) => p.username);
export const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Salva l'elenco delle persone collegate a un ricordo. Chi aveva rifiutato e viene scelto di nuovo va prima tolto e
 * poi invitato da capo (un invito rifiutato non torna «in attesa» da solo): due richieste, solo in quel caso raro.
 */
export async function saveMemoryPeople(backend: Backend, entry: Pick<DiaryEntry, 'id' | 'people'>, selected: string[]): Promise<DiaryEntry> {
  const again = entry.people.filter((p) => p.status === 'declined' && selected.includes(p.username)).map((p) => p.username);
  if (again.length) await backend.setMemoryPeople(entry.id, selected.filter((u) => !again.includes(u)));
  return backend.setMemoryPeople(entry.id, selected);
}
