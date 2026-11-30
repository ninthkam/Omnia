import { findSheet } from '../model/project';
import { regionMap, roomDisplayColor } from '../model/regions';
import { partBounds, roomBounds, unionRects } from '../model/rooms';
import { iconBounds } from '../model/items';
import type { Rect, Sheet, Vec } from '../model/types';
import { themedRoomColors } from '../render/rooms';
import { getTheme } from '../themes';
import { centreOn, visibleWorldRect } from './camera';
import type { CanvasView } from './canvasView';

/**
 * The minimap: every room on the sheet, small, with a frame showing the part
 * on screen. The rooms are drawn once into an image that is reused until the
 * sheet, the theme or the minimap's size changes; each frame only copies that
 * image and draws the frame, so it costs almost nothing while panning.
 * It reads the committed map (not drag previews), so dragging stays fast.
 */
export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private cache: HTMLCanvasElement = document.createElement('canvas');
  private cacheKey: unknown[] = [];
  /** Map rectangle shown, and how it is placed on the minimap. */
  private extent: Rect | null = null;
  private k = 1;
  private ox = 0;
  private oy = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private drag: { pointerId: number; grab: Vec } | null = null;
  /** How many times the room image was redrawn (performance tests). */
  cacheDraws = 0;
  private cleanup: (() => void)[] = [];

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly view: CanvasView,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.cleanup.push(view.subscribe(() => this.draw()));
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      canvas.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => canvas.removeEventListener(type, fn as EventListener, opts));
    };
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.up(e));
    on('wheel', (e) => this.wheel(e), { passive: false });
    const ro = new ResizeObserver(() => this.draw());
    ro.observe(canvas);
    this.cleanup.push(() => ro.disconnect());
    this.draw();
  }

  destroy(): void {
    for (const c of this.cleanup) c();
    this.cleanup = [];
  }

  /** The map point under a point on the minimap (in its own CSS pixels), or null when the sheet is empty. */
  toWorld(p: Vec): Vec | null {
    if (!this.extent) return null;
    return { x: (p.x - this.ox) / this.k, y: (p.y - this.oy) / this.k };
  }

  /** Where a map rectangle sits on the minimap, in its CSS pixels. */
  toMinimap(r: Rect): Rect {
    return { x: this.ox + r.x * this.k, y: this.oy + r.y * this.k, width: r.width * this.k, height: r.height * this.k };
  }

  draw(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    if (rect.width !== this.width || rect.height !== this.height || dpr !== this.dpr) {
      this.width = rect.width;
      this.height = rect.height;
      this.dpr = dpr;
      this.canvas.width = Math.round(rect.width * dpr);
      this.canvas.height = Math.round(rect.height * dpr);
    }
    const editor = this.view.editor;
    const doc = editor.doc;
    const sheet = doc.sheets.find((s) => s.id === editor.activeSheetId) ?? findSheet(doc, doc.sheets[0]!.id);
    const key = [sheet.rooms, sheet.icons, sheet.layers, sheet.regions, sheet.mapBounds, doc.settings.themeId, this.width, this.height, dpr];
    if (key.length !== this.cacheKey.length || key.some((v, i) => v !== this.cacheKey[i])) {
      this.cacheKey = key;
      this.drawCache(sheet, doc.settings.themeId);
    }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.cache, 0, 0);
    if (!this.extent) return;
    // The part of the map on screen.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = this.toMinimap(visibleWorldRect(this.view.camera, this.view.size));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.width, this.height);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(v.x, v.y, v.width, v.height);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    // At least a few pixels, so the frame is findable when zoomed far in.
    const w = Math.max(4, v.width);
    const h = Math.max(4, v.height);
    ctx.strokeRect(v.x + v.width / 2 - w / 2, v.y + v.height / 2 - h / 2, w, h);
    ctx.restore();
  }

  private drawCache(sheet: Sheet, themeId: string): void {
    this.cacheDraws++;
    const theme = getTheme(themeId);
    const c = this.cache;
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = theme.canvas.background;
    ctx.fillRect(0, 0, this.width, this.height);

    const shown = new Set(sheet.layers.filter((l) => l.visible).map((l) => l.id));
    const rooms = sheet.rooms.filter((r) => shown.has(r.layerId));
    const content = unionRects([...rooms.map(roomBounds), ...sheet.icons.filter((i) => shown.has(i.layerId)).map(iconBounds)].filter((b): b is Rect => b !== null));
    const extent = sheet.mapBounds ?? content;
    this.extent = extent;
    if (!extent) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Nothing on this sheet yet', this.width / 2, this.height / 2);
      return;
    }
    const pad = 6;
    this.k = Math.min((this.width - pad * 2) / extent.width, (this.height - pad * 2) / extent.height);
    this.ox = (this.width - extent.width * this.k) / 2 - extent.x * this.k;
    this.oy = (this.height - extent.height * this.k) / 2 - extent.y * this.k;
    if (sheet.mapBounds) {
      const b = this.toMinimap(sheet.mapBounds);
      ctx.strokeStyle = theme.mapBounds.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.width - 1, b.height - 1);
    }
    // One path per colour: rooms drawn as their parts.
    const regions = regionMap(sheet.regions);
    const byColor = new Map<string, Path2D>();
    for (const room of rooms) {
      const base = roomDisplayColor(room, regions, theme.room.color);
      let p = byColor.get(base);
      if (!p) byColor.set(base, (p = new Path2D()));
      for (const part of room.parts) {
        const b = partBounds(part);
        if (!b) continue;
        const m = this.toMinimap(b);
        p.rect(m.x, m.y, Math.max(m.width, 0.75), Math.max(m.height, 0.75));
      }
    }
    for (const [base, p] of byColor) {
      const { fill, stroke } = themedRoomColors(theme, base);
      ctx.fillStyle = theme.room.fillOpacity >= 0.5 ? fill : stroke;
      ctx.globalAlpha = theme.room.fillOpacity >= 0.5 ? 1 : 0.75;
      ctx.fill(p);
    }
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- input --

  private local(e: MouseEvent): Vec {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0 || !this.extent) return;
    e.preventDefault();
    const p = this.local(e);
    const world = this.toWorld(p)!;
    const v = visibleWorldRect(this.view.camera, this.view.size);
    const inside = world.x >= v.x && world.x <= v.x + v.width && world.y >= v.y && world.y <= v.y + v.height;
    // Grabbing the frame drags it from where it was grabbed; clicking elsewhere centres the view there.
    const centre = { x: v.x + v.width / 2, y: v.y + v.height / 2 };
    const grab = inside ? { x: world.x - centre.x, y: world.y - centre.y } : { x: 0, y: 0 };
    this.drag = { pointerId: e.pointerId, grab };
    this.canvas.setPointerCapture(e.pointerId);
    this.moveTo(world);
  }

  private move(e: PointerEvent): void {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const world = this.toWorld(this.local(e));
    if (world) this.moveTo(world);
  }

  private up(e: PointerEvent): void {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    this.drag = null;
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    this.view.canvas.focus({ preventScroll: true });
  }

  private moveTo(world: Vec): void {
    const g = this.drag?.grab ?? { x: 0, y: 0 };
    this.view.setCamera(centreOn({ x: world.x - g.x, y: world.y - g.y }, this.view.size, this.view.camera.zoom));
  }

  /** The wheel over the minimap zooms the map about the middle of the view. */
  private wheel(e: WheelEvent): void {
    e.preventDefault();
    this.view.zoomAtCentre(Math.exp(-e.deltaY * 0.0015));
  }
}
