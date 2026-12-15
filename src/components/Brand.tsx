import { memo } from 'react';
import wordmarkSvg from '@/assets/brand/wordmark.svg?raw';
import seppiaUrl from '@/assets/brand/seppia.svg';
import seppiaCheerUrl from '@/assets/brand/seppia-cheer.svg';
import scimmiaUrl from '@/assets/brand/scimmia.svg';
import scimmiaCheerUrl from '@/assets/brand/scimmia-cheer.svg';
import duoUrl from '@/assets/brand/cucinano.svg';
import headUrl from '@/assets/brand/head.svg';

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

export type MascotPose = 'idle' | 'blink' | 'empty' | 'sleep' | 'mark' | 'cheer';
export type MascotWho = 'seppia' | 'scimmia' | 'duo';

const SOURCES: Record<MascotWho, Partial<Record<MascotPose, string>> & { default: string }> = {
  seppia: { default: seppiaUrl, cheer: seppiaCheerUrl, mark: headUrl },
  scimmia: { default: scimmiaUrl, cheer: scimmiaCheerUrl },
  duo: { default: duoUrl },
};
const RATIO: Record<string, number> = {
  [seppiaUrl]: 330 / 288,
  [seppiaCheerUrl]: 330 / 288,
  [scimmiaUrl]: 290 / 240,
  [scimmiaCheerUrl]: 290 / 240,
  [duoUrl]: 470 / 640,
  [headUrl]: 1,
};
const NAMES: Record<MascotWho, string> = {
  seppia: 'La seppia con la bandana',
  scimmia: 'La scimmietta',
  duo: 'La seppia e la scimmietta che cucinano insieme',
};

/**
 * Le mascotte: la seppia (Seppia) e la scimmietta (Pietro). Illustrazioni SVG originali, generate da scripts/generate-mascots.mts.
 * `animated` aggiunge un piccolo movimento una tantum all'ingresso (niente loop continui; spento con movimento ridotto).
 */
export function Mascot({
  pose = 'idle',
  who = 'seppia',
  size = 96,
  animated = false,
  className,
  title,
}: {
  pose?: MascotPose;
  who?: MascotWho;
  size?: number;
  animated?: boolean;
  className?: string;
  title?: string;
}) {
  const set = SOURCES[who];
  const src = set[pose] ?? set.default;
  const h = Math.round(size * (RATIO[src] ?? 1));
  return (
    <img
      className={`mascot ${animated ? 'mascot--enter' : ''} ${className ?? ''}`}
      src={src}
      width={size}
      height={h}
      alt={title ?? ''}
      aria-hidden={title ? undefined : true}
      draggable={false}
      decoding="async"
      data-who={who}
      data-pose={pose}
      title={undefined}
    />
  );
}

export const MASCOT_NAMES = NAMES;
