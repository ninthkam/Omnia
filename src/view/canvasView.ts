import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import { inflateRect, rectContains } from '../geometry/rect';
import { isSnapActive, snapPoint } from '../geometry/snap';
import { IS_MAC, isModKey, isTypingTarget } from '../input/platform';
import { classifyWheel, wheelPixels, zoomFactor, type WheelAction } from '../input/wheel';
import type { Rect, Vec } from '../model/types';
import { frameTabRect, renderScene, screenFrameLabel, screenFrameRect } from '../render/renderer';
import { getTheme } from '../themes';
import { SelectTool } from '../tools/selectTool';
import type { Tool, ToolHost, ToolPointer } from '../tools/tool';
import { centreOn, fitRect, panBy, screenToWorld, worldToScreen, zoomAt, type Camera } from './camera';

const FRAME_GRAB_PX = 6;
const WHEEL_GESTURE_MS = 220;
const STATS_SIZE = 600;

export interface ViewInfo {
  camera: Camera;
  /** Pointer position in map units (snapped when snapping is active), or null when off-canvas. */
  pointer: Vec | null;
  snapActive: boolean;
}

/**
 * Connects the canvas element to the editor: owns the camera (view state),
 * turns mouse, trackpad and keyboard input into camera moves or tool
 * gestures, and redraws on the next animation frame when anything changes.
 */
export class CanvasView implements ToolHost {
  camera: Camera = { x: 0, y: 0, zoom: 1 };
  tool: Tool = new SelectTool();

  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frameRequested = false;
  private pointerScreen: Vec | null = null;
  private modHeld = false;
  private spaceHeld = false;
  private frameHot = false;
  private pan: { pointerId: number; last: Vec } | null = null;
  private toolPointerId: number | null = null;
  private lastWheel: { time: number; action: WheelAction } | null = null;
  private initialised = false;
  private listeners = new Set<() => void>();
  private cleanup: (() => void)[] = [];

  private renderTimes = new Float64Array(STATS_SIZE);
  private renderCount = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly editor: Editor,
    private prefs: PrefsStore,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.attach();
  }

  // ------------------------------------------------------------ ToolHost --

  snap(world: Vec, mod: boolean): Vec {
    return snapPoint(world, this.editor.displayDoc.settings.grid, mod);
  }

  hitScreenFrame(screen: Vec): boolean {
    const sheet = this.editor.activeSheet;
    if (!sheet.screenFrame.visible) return false;
    const { cellSize } = this.editor.displayDoc.settings.grid;
    const r = this.toScreenRect(screenFrameRect(sheet, cellSize));
    const label = screenFrameLabel(sheet, this.editor.displayDoc.settings.scale.gamePixelsPerCell);
    if (rectContains(frameTabRect(this.ctx, r, label), screen)) return true;
    const outer = inflateRect(r, FRAME_GRAB_PX);
    const inner = inflateRect(r, -FRAME_GRAB_PX);
    return rectContains(outer, screen) && !(inner.width > 0 && inner.height > 0 && rectContains(inner, screen));
  }

  setFrameHot(hot: boolean): void {
    if (hot !== this.frameHot) {
      this.frameHot = hot;
      this.requestRender();
    }
  }

  // --------------------------------------------------------- public API --

  get info(): ViewInfo {
    const grid = this.editor.displayDoc.settings.grid;
    const snapActive = isSnapActive(grid, this.modHeld);
    let pointer: Vec | null = null;
    if (this.pointerScreen) pointer = this.snap(screenToWorld(this.camera, this.pointerScreen), this.modHeld);
    return { camera: this.camera, pointer, snapActive };
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  setCamera(cam: Camera): void {
    this.camera = cam;
    this.requestRender();
  }

  /** Fits the map to the window: the fixed map size if set, otherwise the screen frame. */
  fitToContent(): void {
    const doc = this.editor.displayDoc;
    const sheet = this.editor.activeSheet;
    const target: Rect = sheet.mapBounds ?? screenFrameRect(sheet, doc.settings.grid.cellSize);
    this.setCamera(fitRect(target, { width: this.width, height: this.height }));
  }

  zoomAtCentre(factor: number): void {
    this.setCamera(zoomAt(this.camera, { x: this.width / 2, y: this.height / 2 }, factor));
  }

  /** Esc: abandon the current gesture without recording anything. */
  cancelGesture(): void {
    if (this.tool.active) this.tool.cancel(this);
    this.toolPointerId = null;
    this.pan = null;
    this.updateCursor();
  }

  /** Render timings in ms for the last frames (used by performance tests). */
  renderStats(): { frames: number; p50: number; p95: number; max: number } {
    const n = Math.min(this.renderCount, STATS_SIZE);
    const times = Array.from(this.renderTimes.subarray(0, n)).sort((a, b) => a - b);
    const at = (q: number) => (n ? times[Math.min(n - 1, Math.floor(q * n))]! : 0);
    return { frames: this.renderCount, p50: at(0.5), p95: at(0.95), max: n ? times[n - 1]! : 0 };
  }

  resetRenderStats(): void {
    this.renderCount = 0;
  }

  requestRender(): void {
    if (this.frameRequested) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.render();
    });
  }

  destroy(): void {
    for (const c of this.cleanup) c();
    this.cleanup = [];
  }

  // ------------------------------------------------------------ render --

  private render(): void {
    if (this.width === 0 || this.height === 0) return;
    const t0 = performance.now();
    const doc = this.editor.displayDoc;
    const grid = doc.settings.grid;
    const showMarker =
      this.pointerScreen !== null && isSnapActive(grid, this.modHeld) && !this.pan && !this.spaceHeld;
    renderScene(this.ctx, {
      sheet: this.editor.activeSheet,
      grid,
      gamePixelsPerCell: doc.settings.scale.gamePixelsPerCell,
      theme: getTheme(doc.settings.themeId),
      camera: this.camera,
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      snapMarker: showMarker ? this.snap(screenToWorld(this.camera, this.pointerScreen!), this.modHeld) : null,
      frameHot: this.frameHot,
    });
    this.renderTimes[this.renderCount % STATS_SIZE] = performance.now() - t0;
    this.renderCount++;
    for (const l of this.listeners) l();
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    if (!this.initialised && this.width > 0) {
      this.initialised = true;
      const doc = this.editor.displayDoc;
      const frame = screenFrameRect(this.editor.activeSheet, doc.settings.grid.cellSize);
      this.camera = centreOn({ x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 }, { width: this.width, height: this.height }, 1);
    }
    this.render();
  }

  // ------------------------------------------------------------- input --

  private attach(): void {
    const c = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement | Window,
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      el.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(c);
    this.cleanup.push(() => ro.disconnect());
    const unsubEditor = this.editor.subscribe(() => this.requestRender());
    this.cleanup.push(unsubEditor);

    on(c, 'pointerdown', (e) => this.onPointerDown(e));
    on(c, 'pointermove', (e) => this.onPointerMove(e));
    on(c, 'pointerup', (e) => this.onPointerUp(e));
    on(c, 'pointercancel', () => this.cancelGesture());
    on(c, 'pointerleave', () => {
      if (!this.pan && !this.tool.active) {
        this.pointerScreen = null;
        this.setFrameHot(false);
        this.requestRender();
      }
    });
    on(c, 'wheel', (e) => this.onWheel(e), { passive: false });
    on(c, 'contextmenu', (e) => e.preventDefault());
    // Stop middle-click autoscroll.
    on(c, 'mousedown', (e) => {
      if (e.button === 1) e.preventDefault();
    });

    on(window, 'keydown', (e) => this.onKey(e, true));
    on(window, 'keyup', (e) => this.onKey(e, false));
    on(window, 'blur', () => {
      this.spaceHeld = false;
      this.modHeld = false;
      this.cancelGesture();
    });
  }

  private toolPointer(e: PointerEvent | MouseEvent): ToolPointer {
    const screen = this.localPoint(e);
    return {
      screen,
      world: screenToWorld(this.camera, screen),
      mod: isModKey(e),
      shift: e.shiftKey,
      alt: e.altKey,
    };
  }

  private localPoint(e: MouseEvent): Vec {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onPointerDown(e: PointerEvent): void {
    this.canvas.focus({ preventScroll: true });
    this.modHeld = isModKey(e);
    const screen = this.localPoint(e);
    this.pointerScreen = screen;
    if (e.button === 1 || (e.button === 0 && this.spaceHeld)) {
      e.preventDefault();
      this.pan = { pointerId: e.pointerId, last: screen };
      this.canvas.setPointerCapture(e.pointerId);
      this.updateCursor();
      return;
    }
    if (e.button !== 0) return;
    if (this.tool.down(this.toolPointer(e), this)) {
      this.toolPointerId = e.pointerId;
      this.canvas.setPointerCapture(e.pointerId);
    }
    this.requestRender();
  }

  private onPointerMove(e: PointerEvent): void {
    const screen = this.localPoint(e);
    this.pointerScreen = screen;
    this.modHeld = isModKey(e);
    if (this.pan && e.pointerId === this.pan.pointerId) {
      this.camera = panBy(this.camera, screen.x - this.pan.last.x, screen.y - this.pan.last.y);
      this.pan.last = screen;
    } else if (this.toolPointerId === e.pointerId) {
      this.tool.move(this.toolPointer(e), this);
    } else {
      this.updateCursor();
    }
    this.requestRender();
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.pan && e.pointerId === this.pan.pointerId) {
      this.pan = null;
    } else if (this.toolPointerId === e.pointerId) {
      this.toolPointerId = null;
      this.tool.up(this.toolPointer(e), this);
    }
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    this.updateCursor();
    this.requestRender();
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault(); // stops browser page zoom on pinch
    const now = performance.now();
    let action: WheelAction;
    if (e.ctrlKey) {
      action = 'zoom'; // pinch
    } else if (this.lastWheel && now - this.lastWheel.time < WHEEL_GESTURE_MS) {
      action = this.lastWheel.action; // one gesture keeps one meaning
    } else {
      const legacy = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
      action = classifyWheel(
        { deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, ctrlKey: false, metaKey: e.metaKey, wheelDeltaY: legacy },
        this.prefs.get().wheelMode,
        IS_MAC,
      );
    }
    if (!e.ctrlKey) this.lastWheel = { time: now, action };

    const { dx, dy } = wheelPixels(e, this.height);
    const at = this.localPoint(e);
    if (action === 'zoom') {
      this.camera = zoomAt(this.camera, at, zoomFactor(dy, e.ctrlKey));
    } else {
      this.camera = panBy(this.camera, -dx, -dy);
    }
    this.pointerScreen = at;
    this.requestRender();
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    // Modifier state after this event (pressing Cmd sets metaKey; releasing clears it).
    const mod = isModKey(e);
    if (mod !== this.modHeld) {
      this.modHeld = mod;
      this.requestRender();
    }
    if (e.code === 'Space' && !isTypingTarget(e.target)) {
      e.preventDefault(); // no page scroll, no button activation
      if (this.spaceHeld !== down) {
        this.spaceHeld = down;
        this.updateCursor();
        this.requestRender();
      }
    }
  }

  private updateCursor(): void {
    let cursor = 'default';
    if (this.pan) cursor = 'grabbing';
    else if (this.spaceHeld) cursor = 'grab';
    else if (this.tool.active) cursor = 'move';
    else if (this.pointerScreen) {
      const screen = this.pointerScreen;
      cursor = this.tool.hoverCursor(
        { screen, world: screenToWorld(this.camera, screen), mod: this.modHeld, shift: false, alt: false },
        this,
      );
    }
    this.canvas.style.cursor = cursor;
  }

  private toScreenRect(r: Rect): Rect {
    const p = worldToScreen(this.camera, r);
    return { x: p.x, y: p.y, width: r.width * this.camera.zoom, height: r.height * this.camera.zoom };
  }
}
