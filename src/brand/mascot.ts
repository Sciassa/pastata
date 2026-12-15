/**
 * La mascotte: una seppia vista di lato, disegnata su griglia (pixel art dot-matrix).
 * Dettagli autentici: pupilla a "W" (tipica delle seppie), pinna continua che corre lungo il mantello,
 * braccia corte in avanti e un filo di spaghetto tenuto da un tentacolo. Il mantello è ovale, la pinna è la frangia sul bordo.
 *
 * Legenda: '#' corpo · 'o' pinna (tono secondario) · 'w' bianco dell'occhio · 'p' pupilla
 *          'y' spaghetto (grano) · '.' vuoto
 */
export type MascotPose = 'idle' | 'blink' | 'empty' | 'sleep' | 'mark';

const IDLE = [
  '....................................',
  '.........o.o.o.o.o..................',
  '......o.##########o.o...............',
  '...o.################o.#######......',
  '..o#####################wwwww##.....',
  '.o#####################wpwwwpw####..',
  'o######################wpwpwpw####.#',
  '.######################wwpwpww###...',
  'o#######################wwwww#####.#',
  '.o################################..',
  '..o#############################....',
  '...o.################o.#######..#...',
  '......o.##########o.o............#..',
  '.........o.o.o.o.o................y.',
  '.................................yy.',
];

// Occhio: righe 4–8, colonne 23–29. Le varianti lo ridisegnano (palpebra chiusa = fessura).
const EYE_ROW = 4;
const EYE_COL = 23;
function withEye(rows: string[], eye: string[]): string[] {
  return rows.map((row, y) => {
    const e = eye[y - EYE_ROW];
    return e ? row.slice(0, EYE_COL) + e + row.slice(EYE_COL + e.length) : row;
  });
}
const CLOSED = ['#######', '#######', 'wwwwwww', '#######', '#######'];

const BLINK = withEye(IDLE, CLOSED);
const SLEEP = withEye(
  IDLE.map((r) => r.replace(/y/g, '.')),
  CLOSED,
);
const EMPTY = IDLE.map((r) => r.replace(/y/g, '.'));

/** Marchio compatto (favicon / 16 px): solo mantello, occhio, braccia. */
const MARK = [
  '..o.o.o.o........',
  '.###############.',
  'o#########wwwww##',
  '.#########wpwpw#.',
  'o#########wwpww##',
  '.#########wwwww#.',
  'o###############.',
  '.#########.####..',
  '..o.o.o.o........',
];

export const MASCOT: Record<MascotPose, string[]> = {
  idle: IDLE,
  blink: BLINK,
  empty: EMPTY,
  sleep: SLEEP,
  mark: MARK,
};

export interface MascotPixel {
  x: number;
  y: number;
  kind: 'body' | 'fin' | 'eye' | 'pupil' | 'pasta';
}

const KIND: Record<string, MascotPixel['kind']> = {
  '#': 'body',
  o: 'fin',
  w: 'eye',
  p: 'pupil',
  y: 'pasta',
};

export function mascotPixels(pose: MascotPose): { pixels: MascotPixel[]; w: number; h: number } {
  const rows = MASCOT[pose];
  const pixels: MascotPixel[] = [];
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      const kind = KIND[c];
      if (kind) pixels.push({ x, y, kind });
    }),
  );
  return { pixels, w: rows[0]!.length, h: rows.length };
}
