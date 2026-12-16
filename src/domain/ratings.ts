export type RatingKind = 'cost' | 'speed' | 'complexity';

export const RATING_LABELS: Record<RatingKind, Record<number, string>> = {
  cost: {
    1: 'Estremamente economica',
    2: 'Economica',
    3: 'Costo medio',
    4: 'Ingredienti relativamente costosi',
    5: 'Pastata impegnativa',
  },
  speed: { 5: 'Lampo', 4: 'Rapida', 3: 'Svelta', 2: 'Con calma', 1: 'Da domenica' },
  complexity: {
    1: 'Elementare',
    2: 'Semplice',
    3: 'Richiede attenzione',
    4: 'Tecnica delicata',
    5: 'Elaborata',
  },
};

export const RATING_NAMES: Record<RatingKind, string> = {
  cost: 'Costo',
  speed: 'Velocità',
  complexity: 'Complessità',
};

/** Il senso della scala: per il costo e la complessità "meno è meglio", per la velocità "più è meglio". */
export const RATING_HINT: Record<RatingKind, string> = {
  cost: '1 = più economica',
  speed: '5 = più rapida',
  complexity: '1 = più semplice',
};

/**
 * Velocità calcolata dal tempo totale reale (minuti), scala M04: un catalogo di ricette rapide
 * distingue bene tra 15, 25 e 35 minuti, non tra 8 e 12.
 */
export function speedFromMinutes(total: number): 1 | 2 | 3 | 4 | 5 {
  if (total <= 20) return 5;
  if (total <= 25) return 4;
  if (total <= 30) return 3;
  if (total <= 40) return 2;
  return 1;
}

export function ratingLabel(kind: RatingKind, value: number): string {
  return RATING_LABELS[kind][value] ?? '';
}

export function ratingSentence(kind: RatingKind, value: number): string {
  return `${RATING_NAMES[kind]}: ${value} su 5, ${ratingLabel(kind, value).toLowerCase()}`;
}
