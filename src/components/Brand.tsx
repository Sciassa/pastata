import { memo, useEffect, useState } from 'react';
import { layoutDots } from '@/brand/dotfont';
import { mascotPixels, type MascotPose } from '@/brand/mascot';

/** Wordmark PASTATA?! in dot-matrix proprietario. Il "?!" usa il colore d'accento. */
export const Wordmark = memo(function Wordmark({
  height = 20,
  shape = 'dot',
  accent = true,
  className,
  label = true,
}: {
  height?: number;
  shape?: 'dot' | 'square';
  accent?: boolean;
  className?: string;
  label?: boolean;
}) {
  const { cells, width, height: h } = layoutDots('PASTATA?!');
  const lig = width - 7;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${h}`}
      height={height}
      width={(height * width) / h}
      role={label ? 'img' : undefined}
      aria-label={label ? 'PASTATA?!' : undefined}
      aria-hidden={label ? undefined : true}
    >
      {cells.map((c) => {
        const fill = accent && c.x >= lig ? 'var(--c-red)' : 'currentColor';
        return shape === 'dot' ? (
          <circle key={`${c.x}-${c.y}`} cx={c.x + 0.5} cy={c.y + 0.5} r={0.42} fill={fill} />
        ) : (
          <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width={1.02} height={1.02} fill={fill} />
        );
      })}
    </svg>
  );
});

/** Testo breve in dot-matrix (numeri, sigle). Mai per frasi. */
export const DotText = memo(function DotText({
  text,
  height = 18,
  className,
  off = false,
}: {
  text: string;
  height?: number;
  className?: string;
  off?: boolean;
}) {
  const { cells, width, height: h } = layoutDots(text, { includeOff: off });
  return (
    <svg className={className} viewBox={`0 0 ${width} ${h}`} height={height} width={(height * width) / h} aria-hidden="true">
      {cells.map((c) => (
        <circle
          key={`${c.x}-${c.y}`}
          cx={c.x + 0.5}
          cy={c.y + 0.5}
          r={0.4}
          fill={c.on ? 'currentColor' : 'var(--c-steel)'}
          opacity={c.on ? 1 : 0.35}
        />
      ))}
    </svg>
  );
});

export function pad3(n: number) {
  return String(n).padStart(3, '0');
}

/** "N°047" con numero in dot-matrix; il testo accessibile è "Ricetta numero 47". */
export function RecipeNumber({ n, height = 16, className }: { n: number; height?: number; className?: string }) {
  return (
    <span className={`recipe-number ${className ?? ''}`}>
      <span className="sr-only">Numero {n}</span>
      <DotText text={pad3(n)} height={height} />
    </span>
  );
}

const COLORS = {
  body: 'currentColor',
  fin: 'var(--c-ink-3)',
  pupil: 'currentColor',
  pasta: 'var(--c-grain)',
} as const;

/** La seppia. `animated` fa sbattere le palpebre ogni tanto (disattivato con movimento ridotto). */
export function Mascot({
  pose = 'idle',
  size = 96,
  animated = false,
  className,
  title,
}: {
  pose?: MascotPose;
  size?: number;
  animated?: boolean;
  className?: string;
  title?: string;
}) {
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    if (!animated || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let t: number;
    const loop = () => {
      t = window.setTimeout(() => {
        setBlink(true);
        window.setTimeout(() => setBlink(false), 140);
        loop();
      }, 2600 + Math.random() * 2400);
    };
    loop();
    return () => window.clearTimeout(t);
  }, [animated]);
  const actual: MascotPose = blink && pose === 'idle' ? 'blink' : pose;
  const { pixels, w, h } = mascotPixels(actual);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${w} ${h}`}
      width={size}
      height={(size * h) / w}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {pixels.map((p) =>
        p.kind === 'eye' ? null : (
          <circle key={`${p.x}-${p.y}`} cx={p.x + 0.5} cy={p.y + 0.5} r={0.45} fill={COLORS[p.kind]} />
        ),
      )}
    </svg>
  );
}
