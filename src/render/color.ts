/**
 * Small colour helpers for the renderer and SVG export. Colours are CSS
 * strings: #rgb, #rrggbb, #rrggbbaa, rgb() or rgba(). Anything else (a
 * named colour) is passed through unchanged.
 */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(c: string): Rgba | null {
  const s = c.trim();
  if (s[0] === '#') {
    const h = s.slice(1);
    const full = h.length === 3 || h.length === 4 ? [...h].map((x) => x + x).join('') : h;
    if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(full)) return null;
    const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? n(6) / 255 : 1 };
  }
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(s);
  if (!m) return null;
  const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return { r: +m[1]!, g: +m[2]!, b: +m[3]!, a: alpha };
}

const hex2 = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');

/** #rrggbb for the colour part, ignoring alpha. */
export function toHex(c: Rgba): string {
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
}

const mixes = new Map<string, string>();

/** `color` moved `amount` (0 to 1) of the way toward `toward`. Remembered, since rooms ask for the same few colours every frame. */
export function mixColor(color: string, toward: string, amount: number): string {
  if (amount <= 0) return color;
  const key = `${color}|${toward}|${amount}`;
  let out = mixes.get(key);
  if (out === undefined) {
    const a = parseColor(color);
    const b = parseColor(toward);
    out = a && b ? toHex({ r: a.r + (b.r - a.r) * amount, g: a.g + (b.g - a.g) * amount, b: a.b + (b.b - a.b) * amount, a: 1 }) : color;
    if (mixes.size > 2000) mixes.clear();
    mixes.set(key, out);
  }
  return out;
}
