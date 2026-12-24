import { parseColor, toHex } from '../render/color';

/**
 * A stand-in for a canvas 2D context that writes SVG instead of pixels.
 *
 * The map renderer draws to it exactly as it draws to the screen, so an SVG
 * export always matches what Omnia shows, in every theme. It covers the
 * part of the canvas API the renderer uses: paths (including arcs, curves and
 * rounded corners), fills and strokes, rectangles, text, save/restore,
 * translate/scale and rectangular clips. Paths it makes come from
 * `createPath` (the renderer asks for paths through src/render/paths.ts).
 *
 * Output is plain SVG 1.1 that design tools can edit: colours are written
 * as #rrggbb with separate opacity, text stays text, and the renderer's
 * named groups (rooms, doors, icons... each split by layer) become <g>
 * elements with Inkscape layer labels.
 */

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

const num = (v: number): string => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
};

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Path data built with the canvas path calls. */
export class SvgPath {
  d = '';
  private cx = 0;
  private cy = 0;
  private sx = 0;
  private sy = 0;
  private has = false;

  constructor(d?: string) {
    if (d) this.d = d;
  }

  moveTo(x: number, y: number): void {
    this.d += `M${num(x)} ${num(y)}`;
    this.cx = this.sx = x;
    this.cy = this.sy = y;
    this.has = true;
  }

  lineTo(x: number, y: number): void {
    if (!this.has) return this.moveTo(x, y);
    this.d += `L${num(x)} ${num(y)}`;
    this.cx = x;
    this.cy = y;
  }

  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void {
    if (!this.has) this.moveTo(x1, y1);
    this.d += `C${num(x1)} ${num(y1)} ${num(x2)} ${num(y2)} ${num(x)} ${num(y)}`;
    this.cx = x;
    this.cy = y;
  }

  quadraticCurveTo(x1: number, y1: number, x: number, y: number): void {
    if (!this.has) this.moveTo(x1, y1);
    this.d += `Q${num(x1)} ${num(y1)} ${num(x)} ${num(y)}`;
    this.cx = x;
    this.cy = y;
  }

  /** Adds another path, as it is, to this one. */
  addPath(p: SvgPath): void {
    if (!p.d) return;
    this.d += p.d;
    [this.cx, this.cy, this.sx, this.sy, this.has] = [p.cx, p.cy, p.sx, p.sy, true];
  }

  closePath(): void {
    if (!this.has) return;
    this.d += 'Z';
    this.cx = this.sx;
    this.cy = this.sy;
  }

  rect(x: number, y: number, w: number, h: number): void {
    this.d += `M${num(x)} ${num(y)}h${num(w)}v${num(h)}h${num(-w)}Z`;
    this.cx = this.sx = x;
    this.cy = this.sy = y;
    this.has = true;
  }

  roundRect(x: number, y: number, w: number, h: number, radii: number | number[] = 0): void {
    const r = Math.max(0, Math.min(Array.isArray(radii) ? (radii[0] ?? 0) : radii, Math.abs(w) / 2, Math.abs(h) / 2));
    if (r === 0) return this.rect(x, y, w, h);
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  }

  /** Same rules as the canvas: a full turn draws a circle; otherwise the sweep is taken modulo a full turn. */
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false): void {
    const TAU = Math.PI * 2;
    let sweep = ccw ? a0 - a1 : a1 - a0;
    const full = sweep >= TAU - 1e-9;
    if (!full) sweep = ((sweep % TAU) + TAU) % TAU;
    const x0 = x + r * Math.cos(a0);
    const y0 = y + r * Math.sin(a0);
    if (!this.has) this.moveTo(x0, y0);
    else if (Math.abs(x0 - this.cx) > 1e-6 || Math.abs(y0 - this.cy) > 1e-6) this.lineTo(x0, y0);
    const sf = ccw ? 0 : 1;
    if (r <= 0) return;
    if (full) {
      const am = a0 + (ccw ? -Math.PI : Math.PI);
      this.d += `A${num(r)} ${num(r)} 0 0 ${sf} ${num(x + r * Math.cos(am))} ${num(y + r * Math.sin(am))}`;
      this.d += `A${num(r)} ${num(r)} 0 0 ${sf} ${num(x0)} ${num(y0)}`;
      this.cx = x0;
      this.cy = y0;
      return;
    }
    if (sweep === 0) return;
    const x1 = x + r * Math.cos(a1);
    const y1 = y + r * Math.sin(a1);
    this.d += `A${num(r)} ${num(r)} 0 ${sweep > Math.PI ? 1 : 0} ${sf} ${num(x1)} ${num(y1)}`;
    this.cx = x1;
    this.cy = y1;
  }

  /** A rounded corner at (x1, y1) between the current point and (x2, y2), as the canvas draws it. */
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void {
    if (!this.has) return this.moveTo(x1, y1);
    const ux = this.cx - x1;
    const uy = this.cy - y1;
    const vx = x2 - x1;
    const vy = y2 - y1;
    const lu = Math.hypot(ux, uy);
    const lv = Math.hypot(vx, vy);
    const cross = ux * vy - uy * vx;
    if (r <= 0 || lu === 0 || lv === 0 || Math.abs(cross) < 1e-9) return this.lineTo(x1, y1);
    const cos = (ux * vx + uy * vy) / (lu * lv);
    const theta = Math.acos(Math.max(-1, Math.min(1, cos)));
    const dist = r / Math.tan(theta / 2);
    const t1x = x1 + (ux / lu) * dist;
    const t1y = y1 + (uy / lu) * dist;
    const t2x = x1 + (vx / lv) * dist;
    const t2y = y1 + (vy / lv) * dist;
    this.lineTo(t1x, t1y);
    // Turning clockwise on screen (y down) is sweep 1.
    const sf = -cross > 0 ? 1 : 0;
    this.d += `A${num(r)} ${num(r)} 0 0 ${sf} ${num(t2x)} ${num(t2y)}`;
    this.cx = t2x;
    this.cy = t2y;
  }
}

interface State {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineJoin: CanvasLineJoin;
  lineCap: CanvasLineCap;
  globalAlpha: number;
  dash: number[];
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  letterSpacing: string;
  matrix: Matrix;
  /** <g clip-path> elements opened since this state was saved. */
  clips: number;
}

/** What was last stroked, kept back in case the same thing is filled next (one element with paint-order). */
interface Pending {
  key: string;
  open: string;
  strokeAttrs: string;
  close: string;
}

const BASELINE: Partial<Record<CanvasTextBaseline, string>> = {
  top: 'text-before-edge',
  hanging: 'hanging',
  middle: 'central',
  bottom: 'text-after-edge',
  ideographic: 'ideographic',
};
const ANCHOR: Partial<Record<CanvasTextAlign, string>> = { center: 'middle', right: 'end', end: 'end' };

export class SvgContext {
  private state: State = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    globalAlpha: 1,
    dash: [],
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    letterSpacing: '0px',
    matrix: [...IDENTITY],
    clips: 0,
  };
  private stack: State[] = [];
  private path = new SvgPath();
  private out: string[] = [];
  private defs: string[] = [];
  /** Index into `out` of each open group's start tag, and how many elements it had then. */
  private groups: { at: number; count: number }[] = [];
  private elements = 0;
  private ids = new Map<string, number>();
  private pending: Pending | null = null;
  private measurer: CanvasRenderingContext2D | null;

  constructor(
    readonly width: number,
    readonly height: number,
    private title = '',
  ) {
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    this.measurer = canvas?.getContext('2d') ?? null;
  }

  // ------------------------------------------------- drawing state --

  get fillStyle(): string {
    return this.state.fillStyle;
  }
  set fillStyle(v: string) {
    this.state.fillStyle = String(v);
  }
  get strokeStyle(): string {
    return this.state.strokeStyle;
  }
  set strokeStyle(v: string) {
    this.state.strokeStyle = String(v);
  }
  get lineWidth(): number {
    return this.state.lineWidth;
  }
  set lineWidth(v: number) {
    if (v > 0 && Number.isFinite(v)) this.state.lineWidth = v;
  }
  get lineJoin(): CanvasLineJoin {
    return this.state.lineJoin;
  }
  set lineJoin(v: CanvasLineJoin) {
    this.state.lineJoin = v;
  }
  get lineCap(): CanvasLineCap {
    return this.state.lineCap;
  }
  set lineCap(v: CanvasLineCap) {
    this.state.lineCap = v;
  }
  get globalAlpha(): number {
    return this.state.globalAlpha;
  }
  set globalAlpha(v: number) {
    if (v >= 0 && v <= 1) this.state.globalAlpha = v;
  }
  get font(): string {
    return this.state.font;
  }
  set font(v: string) {
    this.state.font = v;
  }
  get textAlign(): CanvasTextAlign {
    return this.state.textAlign;
  }
  set textAlign(v: CanvasTextAlign) {
    this.state.textAlign = v;
  }
  get textBaseline(): CanvasTextBaseline {
    return this.state.textBaseline;
  }
  set textBaseline(v: CanvasTextBaseline) {
    this.state.textBaseline = v;
  }
  get letterSpacing(): string {
    return this.state.letterSpacing;
  }
  set letterSpacing(v: string) {
    this.state.letterSpacing = v;
  }

  setLineDash(d: number[]): void {
    this.state.dash = [...d];
  }
  getLineDash(): number[] {
    return [...this.state.dash];
  }

  save(): void {
    this.stack.push(this.state);
    this.state = { ...this.state, dash: [...this.state.dash], matrix: [...this.state.matrix] as Matrix, clips: 0 };
  }

  restore(): void {
    const prev = this.stack.pop();
    if (!prev) return;
    this.flush();
    for (let i = 0; i < this.state.clips; i++) this.out.push('</g>');
    this.state = prev;
  }

  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.state.matrix = [a, b, c, d, e, f];
  }

  resetTransform(): void {
    this.state.matrix = [...IDENTITY];
  }

  translate(x: number, y: number): void {
    const [a, b, c, d, e, f] = this.state.matrix;
    this.state.matrix = [a, b, c, d, e + a * x + c * y, f + b * x + d * y];
  }

  scale(x: number, y: number): void {
    const [a, b, c, d, e, f] = this.state.matrix;
    this.state.matrix = [a * x, b * x, c * y, d * y, e, f];
  }

  // ------------------------------------------------- the current path --

  beginPath(): void {
    this.path = new SvgPath();
  }
  moveTo(x: number, y: number): void {
    const p = this.pt(x, y);
    this.path.moveTo(p.x, p.y);
  }
  lineTo(x: number, y: number): void {
    const p = this.pt(x, y);
    this.path.lineTo(p.x, p.y);
  }
  closePath(): void {
    this.path.closePath();
  }
  rect(x: number, y: number, w: number, h: number): void {
    const p = this.pt(x, y);
    const k = this.scaleOf();
    this.path.rect(p.x, p.y, w * k, h * k);
  }
  roundRect(x: number, y: number, w: number, h: number, r?: number | number[]): void {
    const p = this.pt(x, y);
    const k = this.scaleOf();
    this.path.roundRect(p.x, p.y, w * k, h * k, typeof r === 'number' ? r * k : r);
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean): void {
    const p = this.pt(x, y);
    this.path.arc(p.x, p.y, r * this.scaleOf(), a0, a1, ccw);
  }
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void {
    const a = this.pt(x1, y1);
    const b = this.pt(x2, y2);
    this.path.arcTo(a.x, a.y, b.x, b.y, r * this.scaleOf());
  }

  /** Paths for the renderer (src/render/paths.ts asks for these instead of Path2D). */
  createPath(d?: string): Path2D {
    return new SvgPath(d) as unknown as Path2D;
  }

  // ------------------------------------------------- painting --

  fill(a?: Path2D | CanvasFillRule, b?: CanvasFillRule): void {
    const own = a instanceof SvgPath;
    const path = own ? (a as SvgPath) : this.path;
    const rule = (own ? b : (a as CanvasFillRule | undefined)) ?? 'nonzero';
    if (!path.d) return;
    const tf = own ? this.transformAttr() : '';
    const fill = this.paint('fill', this.state.fillStyle) + (rule === 'evenodd' ? ' fill-rule="evenodd"' : '');
    const key = `p|${path.d}|${tf}`;
    if (this.pending?.key === key) {
      const p = this.pending;
      this.pending = null;
      this.emit(`${p.open} ${fill} ${p.strokeAttrs} paint-order="stroke"${p.close}`);
      return;
    }
    this.emit(`<path d="${path.d}"${tf} ${fill}/>`);
  }

  stroke(a?: Path2D): void {
    const own = a instanceof SvgPath;
    const path = own ? (a as SvgPath) : this.path;
    if (!path.d) return;
    const tf = own ? this.transformAttr() : '';
    const width = own ? this.state.lineWidth : this.state.lineWidth * this.scaleOf();
    this.flush();
    this.pending = { key: `p|${path.d}|${tf}`, open: `<path d="${path.d}"${tf}`, strokeAttrs: this.strokeAttrs(width), close: '/>' };
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    if (w === 0 || h === 0) return;
    this.emit(`<rect ${this.rectAttrs(x, y, w, h)} ${this.paint('fill', this.state.fillStyle)}/>`);
  }

  strokeRect(x: number, y: number, w: number, h: number): void {
    this.emit(`<rect ${this.rectAttrs(x, y, w, h)} fill="none" ${this.strokeAttrs(this.state.lineWidth * this.scaleOf())}/>`);
  }

  /** The SVG starts transparent; nothing to clear. */
  clearRect(): void {}

  /** Clips what follows (until restore) to a path, or the current one. */
  clip(a?: Path2D | CanvasFillRule, b?: CanvasFillRule): void {
    const own = a instanceof SvgPath;
    const path = own ? (a as SvgPath) : this.path;
    const rule = (own ? b : (a as CanvasFillRule | undefined)) ?? 'nonzero';
    if (!path.d) return;
    this.flush();
    const id = this.uniqueId('clip');
    this.defs.push(`<clipPath id="${id}"><path d="${path.d}"${own ? this.transformAttr() : ''}${rule === 'evenodd' ? ' clip-rule="evenodd"' : ''}/></clipPath>`);
    this.out.push(`<g clip-path="url(#${id})">`);
    this.state.clips++;
  }

  fillText(text: string, x: number, y: number): void {
    const attrs = this.textAttrs(x, y) + this.lengthAttr(text);
    const fill = this.paint('fill', this.state.fillStyle);
    const key = `t|${text}|${attrs}`;
    if (this.pending?.key === key) {
      const p = this.pending;
      this.pending = null;
      this.emit(`${p.open} ${fill} ${p.strokeAttrs} paint-order="stroke"${p.close}`);
      return;
    }
    this.emit(`<text ${attrs} ${fill}>${esc(text)}</text>`);
  }

  strokeText(text: string, x: number, y: number): void {
    const attrs = this.textAttrs(x, y) + this.lengthAttr(text);
    this.flush();
    this.pending = { key: `t|${text}|${attrs}`, open: `<text ${attrs}`, strokeAttrs: this.strokeAttrs(this.state.lineWidth * this.scaleOf()), close: `>${esc(text)}</text>` };
  }

  measureText(text: string): TextMetrics {
    const m = this.measurer;
    if (m) {
      m.font = this.state.font;
      m.letterSpacing = this.state.letterSpacing;
      return m.measureText(text);
    }
    const size = parseFont(this.state.font).size;
    return { width: text.length * size * 0.56 } as TextMetrics;
  }

  // ------------------------------------------------- groups --

  /** Opens a named group. Groups that end up empty are left out. */
  beginGroup(id: string, label: string): void {
    this.flush();
    this.groups.push({ at: this.out.length, count: this.elements });
    this.out.push(`<g id="${this.uniqueId(id)}" inkscape:groupmode="layer" inkscape:label="${esc(label)}">`);
  }

  endGroup(): void {
    this.flush();
    const g = this.groups.pop();
    if (!g) return;
    if (this.elements === g.count) this.out.length = g.at;
    else this.out.push('</g>');
  }

  /** The finished SVG document. */
  toString(): string {
    this.flush();
    while (this.groups.length) this.endGroup();
    const w = num(this.width);
    const h = num(this.height);
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
      this.title ? `<title>${esc(this.title)}</title>` : '',
      this.defs.length ? `<defs>${this.defs.join('')}</defs>` : '',
      ...this.out,
      '</svg>',
      '',
    ]
      .filter((l) => l !== '')
      .join('\n');
  }

  // ------------------------------------------------- helpers --

  private emit(el: string): void {
    this.flush();
    this.out.push(el);
    this.elements++;
  }

  /** Writes out a stroke kept back for merging. */
  private flush(): void {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    this.out.push(`${p.open} fill="none" ${p.strokeAttrs}${p.close}`);
    this.elements++;
  }

  private pt(x: number, y: number): { x: number; y: number } {
    const [a, b, c, d, e, f] = this.state.matrix;
    return { x: a * x + c * y + e, y: b * x + d * y + f };
  }

  private scaleOf(): number {
    const [a, b, c, d] = this.state.matrix;
    return Math.sqrt(Math.abs(a * d - b * c));
  }

  private transformAttr(): string {
    const m = this.state.matrix;
    if (m.every((v, i) => v === IDENTITY[i])) return '';
    if (m[1] === 0 && m[2] === 0) {
      const t = m[4] || m[5] ? `translate(${num(m[4])} ${num(m[5])})` : '';
      const s = m[0] !== 1 || m[3] !== 1 ? `scale(${+m[0].toFixed(5)}${m[0] === m[3] ? '' : ` ${+m[3].toFixed(5)}`})` : '';
      return ` transform="${[t, s].filter(Boolean).join(' ')}"`;
    }
    return ` transform="matrix(${m.map((v) => +v.toFixed(5)).join(' ')})"`;
  }

  private rectAttrs(x: number, y: number, w: number, h: number): string {
    const p = this.pt(Math.min(x, x + w), Math.min(y, y + h));
    const k = this.scaleOf();
    return `x="${num(p.x)}" y="${num(p.y)}" width="${num(Math.abs(w) * k)}" height="${num(Math.abs(h) * k)}"`;
  }

  private paint(kind: 'fill' | 'stroke', style: string): string {
    const c = parseColor(style);
    const color = c ? toHex(c) : style;
    const alpha = (c ? c.a : 1) * this.state.globalAlpha;
    return `${kind}="${esc(color)}"${alpha < 1 ? ` ${kind}-opacity="${+alpha.toFixed(3)}"` : ''}`;
  }

  private strokeAttrs(width: number): string {
    const s = this.state;
    let a = `${this.paint('stroke', s.strokeStyle)} stroke-width="${num(width)}"`;
    if (s.lineJoin !== 'miter') a += ` stroke-linejoin="${s.lineJoin}"`;
    else a += ' stroke-miterlimit="10"';
    if (s.lineCap !== 'butt') a += ` stroke-linecap="${s.lineCap}"`;
    if (s.dash.length) a += ` stroke-dasharray="${s.dash.map(num).join(' ')}"`;
    return a;
  }

  private textAttrs(x: number, y: number): string {
    const s = this.state;
    const p = this.pt(x, y);
    const f = parseFont(s.font);
    const k = this.scaleOf();
    let a = `x="${num(p.x)}" y="${num(p.y)}" font-family="${esc(f.family.replace(/"/g, "'"))}" font-size="${num(f.size * k)}"`;
    if (f.weight !== '400') a += ` font-weight="${f.weight}"`;
    if (f.style) a += ` font-style="${f.style}"`;
    const anchor = ANCHOR[s.textAlign];
    if (anchor) a += ` text-anchor="${anchor}"`;
    const base = BASELINE[s.textBaseline];
    if (base) a += ` dominant-baseline="${base}"`;
    if (s.letterSpacing && s.letterSpacing !== '0px') a += ` letter-spacing="${esc(s.letterSpacing)}"`;
    return a;
  }

  /** Scaled text is laid out at its own size first, and fonts are spaced differently at each size, so its length is written down. */
  private lengthAttr(text: string): string {
    const k = this.scaleOf();
    if (!this.measurer || Math.abs(k - 1) < 1e-6) return '';
    return ` textLength="${num(this.measureText(text).width * k)}" lengthAdjust="spacingAndGlyphs"`;
  }

  private uniqueId(base: string): string {
    let id = base.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'g';
    if (!/^[A-Za-z_]/.test(id)) id = `g-${id}`;
    const n = (this.ids.get(id) ?? 0) + 1;
    this.ids.set(id, n);
    return n === 1 ? id : `${id}-${n}`;
  }
}

/** Splits a CSS font shorthand ("italic 600 12px system-ui, sans-serif"). */
export function parseFont(font: string): { style: string; weight: string; size: number; family: string } {
  const m = /^\s*((?:(?:italic|oblique|normal|bold|bolder|lighter|\d{3})\s+)*)([\d.]+)px(?:\/[\d.]+\w*)?\s+(.+)$/.exec(font);
  if (!m) return { style: '', weight: '400', size: 10, family: 'sans-serif' };
  const words = m[1]!.trim().split(/\s+/).filter(Boolean);
  const style = words.find((w) => w === 'italic' || w === 'oblique') ?? '';
  const weightWord = words.find((w) => /^\d{3}$/.test(w) || w === 'bold' || w === 'bolder' || w === 'lighter');
  const weight = weightWord === 'bold' ? '700' : (weightWord ?? '400');
  return { style, weight, size: parseFloat(m[2]!), family: m[3]!.trim() };
}
