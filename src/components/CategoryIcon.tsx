import type { Category } from '@/domain/constants';

/** Icone delle categorie: tratto unico arrotondato, stessa famiglia delle mascotte. Originali. */
const PATHS: Record<Category, string> = {
  cremose: 'M3 12h18a9 6 0 0 1-18 0Z M8 9c-1-1.5 1-2.5 0-4 M12 9c-1-1.5 1-2.5 0-4 M16 9c-1-1.5 1-2.5 0-4 M6 18l-1 2h14l-1-2',
  croccanti: 'M4 15c2-5 14-5 16 0 M4 15h16 M7 12l1-1 M11 10.5l.5-1 M15 11l1-1 M6 19h12 M5 15l1 4 M19 15l-1 4',
  pomodoro: 'M12 7a7.5 7 0 1 0 .1 0Z M12 7c-1-2-3-2.5-4-2 M12 7c1-2 3-2.5 4-2 M12 7V4 M9 13a3 3 0 0 0 2 3',
  formaggi: 'M3 15l9-9 9 5v6H3Z M3 15h18 M8 18.5a1 1 0 1 0 .1 0 M14 13a1.3 1.3 0 1 0 .1 0 M17.5 17a1 1 0 1 0 .1 0',
  'pesto-salse-verdi': 'M12 20c-5-2-7-7-5-13 6 1 9 6 5 13Z M12 20C11 15 10 11 7 7 M16 6c2 0 4 1 4 3-1 2-3 2-4 2',
  'carne-salumi': 'M5 13a7 5 0 1 0 14 0 7 5 0 1 0-14 0Z M9 12a2 1.5 0 1 0 4 0 2 1.5 0 1 0-4 0 M15 15l1 .5 M8 16l1 .5',
  mare: 'M3 12c3-5 10-6 15 0-5 6-12 5-15 0Z M18 12l3-3v6Z M8 11a.8.8 0 1 0 .1 0 M11 9c1 1.5 1 4.5 0 6',
  verdure: 'M12 21V11 M12 11c-4 0-7-3-7-7 4 0 7 3 7 7Z M12 13c3 0 6-2 6-6-3 0-6 2-6 6Z M8 21h8',
  'fusion-asiatiche': 'M4 12h16a8 6 0 0 1-16 0Z M7 9l12-6 M9 9l11-4 M8 19h8',
  speziate: 'M7 17c2-1 3-4 4-7s3-5 6-5c1 0 2 1 2 2 0 4-6 11-12 10Z M17 5c0-1 1-2 2-2 M10 13l2 1',
  salvacena: 'M13 3L5 13h6l-1 8 8-10h-6l1-8Z',
  'gourmet-accessibili': 'M7 11a5 5 0 1 1 10 0v2H7Z M6 13h12v3H6Z M9 16v4h6v-4 M12 6V4',
  'regionali-rivisitate': 'M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11Z M12 7.5a2.5 2.5 0 1 0 .1 0',
};

export function CategoryIcon({ category, size = 32, className }: { category: Category; size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[category]} />
    </svg>
  );
}
