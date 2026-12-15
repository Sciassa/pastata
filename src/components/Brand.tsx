import { memo } from 'react';
import wordmarkSvg from '@/assets/brand/wordmark.svg?raw';
import MASCOT_INDEX from '@/assets/mascots/index.json';

const WM_VIEWBOX = /viewBox="([^"]+)"/.exec(wordmarkSvg)![1]!;
const WM_PATH = /<path d="([^"]+)"/.exec(wordmarkSvg)![1]!;
const [, , WM_W, WM_H] = WM_VIEWBOX.split(' ').map(Number) as [number, number, number, number];

/** Wordmark PASTATA?!: Archivo corsivo nero, ridisegnato in un solo tracciato. Colore da `currentColor` (rosso per default). */
export const Wordmark = memo(function Wordmark({
  height = 20,
  className,
  label = true,
}: {
  height?: number;
  className?: string;
  label?: boolean;
}) {
  return (
    <svg
      className={`wordmark ${className ?? ''}`}
      viewBox={WM_VIEWBOX}
      height={height}
      width={Math.round((height * WM_W) / WM_H)}
      role={label ? 'img' : undefined}
      aria-label={label ? 'PASTATA?!' : undefined}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <path d={WM_PATH} fill="currentColor" />
    </svg>
  );
});

export function pad3(n: number) {
  return String(n).padStart(3, '0');
}

/** Numero editoriale in corsivo pesante ("N°047"). Il testo accessibile è "Numero 47". */
export function RecipeNumber({ n, className }: { n: number; height?: number; className?: string }) {
  return (
    <span className={`recipe-number ${className ?? ''}`}>
      <span className="sr-only">Numero {n}</span>
      <span aria-hidden="true">
        N°<b>{pad3(n)}</b>
      </span>
    </span>
  );
}

/** Numero o sigla in evidenza (contatori, #001). Sostituisce il vecchio dot-matrix: testo vero, corsivo pesante. */
export function BigNumber({ text, className, size = 'md' }: { text: string; className?: string; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  return <span className={`big-number big-number--${size} ${className ?? ''}`}>{text}</span>;
}

/** Le pose della libreria (src/assets/mascots, generate da scripts/generate-mascots.mts). Vedi docs/DESIGN_SYSTEM.md. */
export type MascotName =
  | 'cucinano'
  | 'cucinano-hero'
  | 'seppia'
  | 'scimmia'
  | 'estrai'
  | 'chef'
  | 'affamata'
  | 'ricordo'
  | 'diario'
  | 'spesa'
  | 'riuscita'
  | 'preferiti'
  | 'vuoto'
  | 'seppia-testa'
  | 'prima-pastata'
  | 'ingrediente-peperone'
  | 'ingrediente-speck'
  | 'ingrediente-burrata';

const FILES = import.meta.glob<string>('../assets/mascots/*.svg', { eager: true, query: '?url', import: 'default' });
type Entry = { src: string; w: number; h: number; label: string };
const MASCOTS = {} as Record<MascotName, Entry>;
for (const e of MASCOT_INDEX as Array<{ file: string; width: number; height: number; label: string }>) {
  const name = e.file.replace(/\.svg$/, '').replace(/^\d+-/, '') as MascotName;
  MASCOTS[name] = { src: FILES[`../assets/mascots/${e.file}`]!, w: e.width, h: e.height, label: e.label };
}
export const mascotLabel = (name: MascotName) => MASCOTS[name].label;

/**
 * Una posa delle mascotte: la seppia (Seppia) e la scimmietta (Pietro), ricostruite dalle illustrazioni approvate.
 * `size` è la larghezza in px; l'altezza segue le proporzioni del disegno (niente spostamenti del layout).
 * `alt` vuoto = decorativa. `animated` = piccola entrata una tantum (spenta con movimento ridotto).
 */
export function Mascot({
  name,
  size = 96,
  animated = false,
  className,
  alt,
  priority = false,
}: {
  name: MascotName;
  size?: number;
  animated?: boolean;
  className?: string;
  alt?: string;
  priority?: boolean;
}) {
  const m = MASCOTS[name];
  return (
    <img
      className={`mascot ${animated ? 'mascot--enter' : ''} ${className ?? ''}`}
      src={m.src}
      width={size}
      height={Math.round((size * m.h) / m.w)}
      alt={alt ?? ''}
      aria-hidden={alt ? undefined : true}
      draggable={false}
      decoding={priority ? 'sync' : 'async'}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      data-mascot={name}
    />
  );
}
