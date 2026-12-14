/**
 * Raster a punti: una griglia di celle colorate che viene poi resa come display dot-matrix.
 * Primitive geometriche valutate al centro di ogni cella.
 */
export type Color = string;

export class DotGrid {
  readonly cells: (Color | null)[];
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.cells = new Array(w * h).fill(null);
  }
  get(x: number, y: number): Color | null {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.cells[y * this.w + x] ?? null;
  }
  set(x: number, y: number, c: Color | null) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.cells[y * this.w + x] = c;
  }
  /** Applica `paint` a ogni cella il cui centro soddisfa `inside`. */
  fill(bbox: [number, number, number, number], inside: (px: number, py: number) => boolean, paint: (x: number, y: number, px: number, py: number) => Color | null) {
    const [x0, y0, x1, y1] = bbox;
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.h - 1, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(this.w - 1, Math.ceil(x1)); x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        if (inside(px, py)) {
          const c = paint(x, y, px, py);
          if (c) this.set(x, y, c);
        }
      }
    }
  }
  circle(cx: number, cy: number, r: number, paint: Color | ((x: number, y: number, px: number, py: number) => Color | null)) {
    const p = typeof paint === 'string' ? () => paint : paint;
    this.fill([cx - r, cy - r, cx + r, cy + r], (px, py) => (px - cx) ** 2 + (py - cy) ** 2 <= r * r, p);
  }
  ring(cx: number, cy: number, r0: number, r1: number, paint: Color | ((x: number, y: number, px: number, py: number) => Color | null)) {
    const p = typeof paint === 'string' ? () => paint : paint;
    this.fill([cx - r1, cy - r1, cx + r1, cy + r1], (px, py) => {
      const d = (px - cx) ** 2 + (py - cy) ** 2;
      return d <= r1 * r1 && d >= r0 * r0;
    }, p);
  }
  /** Segmento spesso (capsula) da (x1,y1) a (x2,y2) con raggio r. `paint` riceve t∈[0,1] lungo l'asse e s (distanza signed). */
  capsule(x1: number, y1: number, x2: number, y2: number, r: number, paint: (t: number, s: number) => Color | null) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    const len = Math.sqrt(len2);
    this.fill(
      [Math.min(x1, x2) - r, Math.min(y1, y2) - r, Math.max(x1, x2) + r, Math.max(y1, y2) + r],
      (px, py) => {
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
        const qx = x1 + t * dx;
        const qy = y1 + t * dy;
        return (px - qx) ** 2 + (py - qy) ** 2 <= r * r;
      },
      (_x, _y, px, py) => {
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
        const s = ((px - x1) * -dy + (py - y1) * dx) / len;
        return paint(t, s);
      },
    );
  }
  polygon(pts: Array<[number, number]>, paint: Color | ((x: number, y: number, px: number, py: number) => Color | null)) {
    const p = typeof paint === 'string' ? () => paint : paint;
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    this.fill([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], (px, py) => {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i]!;
        const [xj, yj] = pts[j]!;
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }, p);
  }
  /** Timbra una bitmap pixel-art: righe di caratteri, palette carattere → colore, '.' trasparente. */
  stamp(x0: number, y0: number, rows: string[], palette: Record<string, Color>) {
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        const c = palette[ch];
        if (c) this.set(Math.round(x0) + x, Math.round(y0) + y, c);
      }),
    );
  }
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`;
}

export function shade(hex: string, amount: number): string {
  return amount >= 0 ? mix(hex, '#ffffff', amount) : mix(hex, '#000000', -amount);
}
