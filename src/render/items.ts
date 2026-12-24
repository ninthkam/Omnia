import type { ItemEntry, SheetIndex, Tether } from '../editor/sheetIndex';
import { glyphPath } from '../icons/glyphs';
import { NOTE_LINE_HEIGHT, noteLines, STICKY_PAD, type MeasureText } from '../model/items';
import type { Icon, IconKind, Note, Rect, Requirement, Vec } from '../model/types';
import type { Theme } from '../themes/theme';
import type { Camera } from '../view/camera';
import { isRecording, layerGroups, newPath } from './paths';

/** Icons, notes and requirement tethers. Only reads the map. */

export interface ItemLayer {
  index: SheetIndex;
  view: Rect;
  camera: Camera;
  theme: Theme;
  requirements: ReadonlyMap<string, Requirement>;
  selection: ReadonlySet<string>;
  /** A note being edited in place is not drawn (the text box shows it). */
  hidden: string | null;
  measure: MeasureText;
}

const paths = new Map<string, Path2D>();
function glyph(ctx: CanvasRenderingContext2D, kind: string): Path2D {
  if (isRecording(ctx)) return newPath(ctx, glyphPath(kind));
  let p = paths.get(kind);
  if (!p) paths.set(kind, (p = new Path2D(glyphPath(kind))));
  return p;
}

/** The colour an icon is drawn in: its own, else its kind's in the theme, else the theme's icon colour. */
export function iconColor(icon: Pick<Icon, 'color' | 'kind'>, theme: Theme): string {
  return icon.color ?? theme.icon.kindColors?.[icon.kind] ?? theme.icon.color;
}

function toScreen(cam: Camera, p: Vec): Vec {
  return { x: (p.x - cam.x) * cam.zoom, y: (p.y - cam.y) * cam.zoom };
}

export function fontAt(template: string, px: number): string {
  return template.replace('{size}', String(Math.round(px * 100) / 100));
}

/**
 * Measures text with a canvas in the theme's note font. Widths are measured
 * once at a large size and scaled (fonts scale evenly), and remembered.
 */
export function createTextMeasure(template: string): MeasureText {
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const ctx = canvas?.getContext('2d') ?? null;
  const cache = new Map<string, number>();
  if (ctx) ctx.font = fontAt(template, 100);
  return (line, size) => {
    let w = cache.get(line);
    if (w === undefined) {
      w = ctx ? ctx.measureText(line).width / 100 : line.length * 0.56;
      if (cache.size > 5000) cache.clear();
      cache.set(line, w);
    }
    return w * size;
  };
}

/** Items in view with a margin, so icon labels and halos at the edge are not cut off. */
function itemsInView(L: ItemLayer): ItemEntry[] {
  const m = 40 / L.camera.zoom;
  return L.index.itemsIn({ x: L.view.x - m, y: L.view.y - m, width: L.view.width + m * 2, height: L.view.height + m * 2 });
}

// ----------------------------------------------------------------- icons --

export function drawIcons(ctx: CanvasRenderingContext2D, L: ItemLayer, entries = itemsInView(L)): number {
  const { camera, theme } = L;
  const t = theme.icon;
  const dots = new Map<string, Path2D>();
  const groups = layerGroups(ctx, 'icons', L.index);
  let drawn = 0;
  for (const e of entries) {
    if (e.kind !== 'icon') continue;
    const icon = e.icon;
    const px = icon.size * camera.zoom * t.scale;
    const c = toScreen(camera, icon);
    const color = iconColor(icon, theme);
    const alpha = L.index.layer(icon.layerId)?.opacity ?? 1;
    if (alpha <= 0) continue;
    drawn++;
    if (px < t.minPx) {
      // Far out: a dot per icon, all dots of one colour in one path.
      let p = dots.get(color);
      if (!p) dots.set(color, (p = newPath(ctx)));
      const r = Math.max(1.2, px / 2.5);
      p.moveTo(c.x + r, c.y);
      p.arc(c.x, c.y, r, 0, Math.PI * 2);
      continue;
    }
    groups.enter(icon.layerId);
    ctx.globalAlpha = alpha;
    drawGlyph(ctx, icon.kind, c, px, color, theme);
    if (icon.label && px >= 14) drawIconLabel(ctx, icon.label, c, px, theme);
  }
  groups.close();
  ctx.globalAlpha = 1;
  for (const [color, p] of dots) {
    ctx.fillStyle = color;
    ctx.fill(p);
  }
  return drawn;
}

/** One glyph centred on `c`, `px` wide, with its halo. */
export function drawGlyph(ctx: CanvasRenderingContext2D, kind: IconKind | string, c: Vec, px: number, color: string, theme: Theme): void {
  const k = px / 24;
  const p = glyph(ctx, kind);
  ctx.save();
  ctx.translate(c.x - px / 2, c.y - px / 2);
  ctx.scale(k, k);
  ctx.lineJoin = 'round';
  ctx.lineWidth = (theme.icon.haloWidth * 2) / k;
  ctx.strokeStyle = theme.icon.halo;
  ctx.stroke(p);
  ctx.fillStyle = color;
  ctx.fill(p);
  ctx.restore();
}

export function drawIconLabel(ctx: CanvasRenderingContext2D, text: string, c: Vec, px: number, theme: Theme): void {
  const t = theme.icon;
  ctx.font = fontAt(t.labelFont, t.labelSize);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const y = c.y + px / 2 + 2;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = t.halo;
  ctx.strokeText(text, c.x, y);
  ctx.fillStyle = t.labelColor;
  ctx.fillText(text, c.x, y);
  ctx.textAlign = 'start';
}

// ----------------------------------------------------------------- notes --

export function drawNotes(ctx: CanvasRenderingContext2D, L: ItemLayer, entries = itemsInView(L)): number {
  const groups = layerGroups(ctx, 'notes', L.index);
  let drawn = 0;
  for (const e of entries) {
    if (e.kind !== 'note' || e.note.id === L.hidden) continue;
    const alpha = L.index.layer(e.note.layerId)?.opacity ?? 1;
    if (alpha <= 0) continue;
    groups.enter(e.note.layerId);
    ctx.globalAlpha = alpha;
    if (e.note.kind === 'sticky') drawSticky(ctx, L, e.note, alpha);
    else drawLabel(ctx, L, e.note);
    drawn++;
  }
  groups.close();
  ctx.globalAlpha = 1;
  return drawn;
}

function drawLabel(ctx: CanvasRenderingContext2D, L: ItemLayer, note: Note): void {
  const { camera, theme } = L;
  const px = note.size * camera.zoom;
  const p = toScreen(camera, note);
  const lines = noteLines(note);
  const lh = px * NOTE_LINE_HEIGHT;
  const color = note.color ?? theme.note.labelColor;
  if (px < theme.note.minTextPx) {
    // Too small to read: a faint bar per line.
    ctx.fillStyle = color;
    const saved = ctx.globalAlpha;
    ctx.globalAlpha = saved * 0.45;
    lines.forEach((line, i) => {
      const w = L.measure(line, note.size) * camera.zoom;
      if (w > 0.5) ctx.fillRect(p.x, p.y + i * lh + lh * 0.2, w, Math.max(1, px * 0.6));
    });
    ctx.globalAlpha = saved;
    return;
  }
  ctx.font = fontAt(theme.note.font, px);
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, px / 5);
  ctx.strokeStyle = theme.note.labelHalo;
  ctx.fillStyle = color;
  lines.forEach((line, i) => {
    const y = p.y + i * lh + (lh - px) / 2;
    ctx.strokeText(line, p.x, y);
    ctx.fillText(line, p.x, y);
  });
}

const wrapCache = new WeakMap<Note, { width: number; lines: string[] }>();

/** A sticky note's text broken into lines that fit its card (in map units). */
export function wrapSticky(note: Note, measure: MeasureText): string[] {
  const inner = note.width - note.size * STICKY_PAD * 2;
  const hit = wrapCache.get(note);
  if (hit && hit.width === inner) return hit.lines;
  const out: string[] = [];
  for (const para of noteLines(note)) {
    const words = para.split(/(\s+)/);
    let line = '';
    for (const w of words) {
      const next = line + w;
      if (line && measure(next.trimEnd(), note.size) > inner) {
        out.push(line.trimEnd());
        line = w.trimStart();
      } else line = next;
    }
    out.push(line.trimEnd());
  }
  wrapCache.set(note, { width: inner, lines: out });
  return out;
}

function drawSticky(ctx: CanvasRenderingContext2D, L: ItemLayer, note: Note, alpha: number): void {
  const { camera, theme } = L;
  const t = theme.note;
  const p = toScreen(camera, note);
  const w = note.width * camera.zoom;
  const h = note.height * camera.zoom;
  const fill = note.color ?? t.stickyColor;
  if (Math.min(w, h) < t.pinPx) {
    // Far out: a small pin in the middle of where the note is.
    const cx = p.x + w / 2;
    const cy = p.y + h / 2;
    ctx.fillStyle = theme.icon.halo;
    ctx.fillRect(cx - 6.5, cy - 6.5, 13, 13);
    ctx.fillStyle = fill;
    ctx.fillRect(cx - 5, cy - 5, 10, 10);
    ctx.fillStyle = t.stickyText;
    ctx.fillRect(cx - 3, cy - 2, 6, 1.2);
    ctx.fillRect(cx - 3, cy + 0.8, 4, 1.2);
    return;
  }
  const fold = Math.min(w, h) * 0.18;
  ctx.globalAlpha = alpha * t.stickyOpacity;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(p.x + w, p.y);
  ctx.lineTo(p.x + w, p.y + h - fold);
  ctx.lineTo(p.x + w - fold, p.y + h);
  ctx.lineTo(p.x, p.y + h);
  ctx.closePath();
  ctx.fill();
  // The folded corner.
  ctx.globalAlpha = alpha * 0.25;
  ctx.fillStyle = t.stickyText;
  ctx.beginPath();
  ctx.moveTo(p.x + w, p.y + h - fold);
  ctx.lineTo(p.x + w - fold, p.y + h - fold);
  ctx.lineTo(p.x + w - fold, p.y + h);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = alpha;

  const px = note.size * camera.zoom;
  if (px < t.minTextPx || !note.text) return;
  const pad = note.size * STICKY_PAD * camera.zoom;
  const lh = px * NOTE_LINE_HEIGHT;
  const lines = wrapSticky(note, L.measure);
  const fit = Math.max(1, Math.floor((h - pad * 2) / lh));
  ctx.save();
  ctx.beginPath();
  ctx.rect(p.x, p.y, w - fold * 0.5, h);
  ctx.clip();
  ctx.font = fontAt(t.font, px);
  ctx.textBaseline = 'top';
  ctx.fillStyle = t.stickyText;
  for (let i = 0; i < Math.min(lines.length, fit); i++) {
    let text = lines[i]!;
    if (i === fit - 1 && lines.length > fit) text = `${text.replace(/\s*\S{0,3}$/, '')}…`;
    ctx.fillText(text, p.x + pad, p.y + pad + i * lh + (lh - px) / 2);
  }
  ctx.restore();
}

// --------------------------------------------------------------- tethers --

/**
 * Requirement tethers in view. With `mode` 'all' every tether is drawn; with
 * 'selected' only those of selected doors and icons. Tethers of selected
 * doors and icons are drawn stronger.
 */
export function drawTethers(ctx: CanvasRenderingContext2D, L: ItemLayer, mode: 'all' | 'selected'): number {
  const { index, camera, theme, view, selection } = L;
  const t = theme.tether;
  const list = index.tethers();
  if (list.length === 0 || (mode === 'selected' && selection.size === 0)) return 0;
  const groups = new Map<string, { lines: Path2D; dots: Path2D; strong: boolean }>();
  let drawn = 0;
  for (const th of list) {
    const strong = selection.has(th.doorId) || selection.has(th.iconId);
    if (mode === 'selected' && !strong) continue;
    if (!crossesView(th, view)) continue;
    if (!index.isVisible(th.doorId) || !index.isVisible(th.iconId)) continue;
    const color = L.requirements.get(th.requirementId)?.color ?? theme.door.color;
    const key = `${color}|${strong ? 1 : 0}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { lines: newPath(ctx), dots: newPath(ctx), strong }));
    // Only the part of the line on screen is drawn: dashing a line far longer than the view is slow.
    const m = 8 / camera.zoom;
    const seg = clipSegment(th.a, th.b, { x: view.x - m, y: view.y - m, width: view.width + m * 2, height: view.height + m * 2 });
    if (!seg) continue;
    const a = toScreen(camera, seg[0]);
    const b = toScreen(camera, seg[1]);
    g.lines.moveTo(a.x, a.y);
    g.lines.lineTo(b.x, b.y);
    const end = toScreen(camera, th.b);
    const r = t.dot * (strong ? 1.4 : 1);
    g.dots.moveTo(end.x + r, end.y);
    g.dots.arc(end.x, end.y, r, 0, Math.PI * 2);
    drawn++;
  }
  ctx.lineCap = 'round';
  for (const [key, g] of groups) {
    const color = key.slice(0, key.lastIndexOf('|'));
    ctx.globalAlpha = g.strong ? 1 : t.opacity;
    ctx.strokeStyle = color;
    ctx.lineWidth = g.strong ? t.width * 1.6 : t.width;
    ctx.setLineDash(t.dash);
    ctx.stroke(g.lines);
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.fill(g.dots);
  }
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  return drawn;
}

/** The part of segment a-b inside rectangle r (Liang-Barsky), or null. */
export function clipSegment(a: Vec, b: Vec, r: Rect): [Vec, Vec] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, a.x - r.x],
    [dx, r.x + r.width - a.x],
    [-dy, a.y - r.y],
    [dy, r.y + r.height - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }
  return [
    { x: a.x + dx * t0, y: a.y + dy * t0 },
    { x: a.x + dx * t1, y: a.y + dy * t1 },
  ];
}

function crossesView(th: Tether, v: Rect): boolean {
  const x0 = Math.min(th.a.x, th.b.x);
  const y0 = Math.min(th.a.y, th.b.y);
  const x1 = Math.max(th.a.x, th.b.x);
  const y1 = Math.max(th.a.y, th.b.y);
  return x0 <= v.x + v.width && x1 >= v.x && y0 <= v.y + v.height && y1 >= v.y;
}

// ------------------------------------------------------ selection, ghost --

export function drawItemSelection(ctx: CanvasRenderingContext2D, L: ItemLayer): void {
  const { index, camera, theme } = L;
  ctx.strokeStyle = theme.selection.color;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  for (const id of L.selection) {
    const e = index.item(id);
    if (!e || id === L.hidden) continue;
    const a = toScreen(camera, e.bounds);
    const w = e.bounds.width * camera.zoom;
    const h = e.bounds.height * camera.zoom;
    const pad = 3;
    ctx.strokeRect(Math.round(a.x - pad) + 0.5, Math.round(a.y - pad) + 0.5, Math.round(w + pad * 2), Math.round(h + pad * 2));
  }
}

/** The Icon tool's preview: the icon where a click would put it. */
export interface IconGhost {
  kind: IconKind;
  x: number;
  y: number;
  size: number;
}

export function drawIconGhost(ctx: CanvasRenderingContext2D, ghost: IconGhost, camera: Camera, theme: Theme): void {
  ctx.globalAlpha = 0.6;
  drawGlyph(ctx, ghost.kind, toScreen(camera, ghost), ghost.size * camera.zoom * theme.icon.scale, iconColor({ kind: ghost.kind, color: null }, theme), theme);
  ctx.globalAlpha = 1;
}

export type { Icon };
