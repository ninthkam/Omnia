import { addElements, moveElements, replaceElement } from '../../commands/levels';
import { HANDLE_CURSORS, handleAnchor, hitHandle, resizeRect, type HandleId } from '../../geometry/handles';
import { newId } from '../../model/ids';
import { elementBounds, isTerrain, resizeElement, translateElement } from '../../model/terrain';
import type { LevelElement, Rect, TerrainElement, Vec } from '../../model/types';
import type { LevelFrame, Tool, ToolHost, ToolPointer } from '../tool';
import { snapCorner, toLocal, toWorldRect } from './tiles';

/** Pointer travel (screen px) before a press becomes a drag. */
const DRAG_THRESHOLD = 3;
/** How close (screen px) a click must be to a platform. */
export const PLATFORM_REACH_PX = 6;

type State =
  | { kind: 'idle' }
  | { kind: 'press'; id: string; screen: Vec; world: Vec; alt: boolean; wasSelected: boolean }
  | { kind: 'blank'; screen: Vec; world: Vec; shift: boolean }
  | { kind: 'marquee'; from: Vec; base: ReadonlySet<string> }
  | { kind: 'move'; from: Vec; anchor: Vec; ids: ReadonlySet<string>; copies: LevelElement[] | null }
  | { kind: 'resize'; element: TerrainElement; handle: HandleId; start: Rect; grab: Vec };

/**
 * Select tool inside a level: click a piece of terrain (Shift+click for more),
 * drag to move, Alt+drag to move a copy, drag on empty space to select with a
 * box, and handles to resize. Everything lands on tile lines.
 */
export class LevelSelectTool implements Tool {
  readonly id = 'select' as const;
  private state: State = { kind: 'idle' };

  get active(): boolean {
    return this.state.kind !== 'idle';
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const f = host.levelFrame();
    if (!f) return false;
    const grabbed = this.handleAt(p, host);
    if (grabbed) {
      const element = editor.levelIndex.element(grabbed.id);
      if (!element || !isTerrain(element)) return false;
      const start = elementBounds(element)!;
      const anchor = handleAnchor(start, grabbed.handle);
      const at = toLocal(f, p.world);
      this.state = { kind: 'resize', element, handle: grabbed.handle, start, grab: { x: anchor.x - at.x, y: anchor.y - at.y } };
      return true;
    }
    const hit = elementUnder(p, f, host);
    if (!hit) {
      this.state = { kind: 'blank', screen: p.screen, world: p.world, shift: p.shift };
      return true;
    }
    const selected = editor.elementSelection;
    const wasSelected = selected.has(hit.id);
    if (p.shift) {
      const next = new Set(selected);
      if (!next.delete(hit.id)) next.add(hit.id);
      editor.setElementSelection(next);
      return false;
    }
    if (!wasSelected) editor.setElementSelection([hit.id]);
    this.state = { kind: 'press', id: hit.id, screen: p.screen, world: p.world, alt: p.alt, wasSelected };
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    const f = host.levelFrame();
    if (!f) return;
    if (this.state.kind === 'press' || this.state.kind === 'blank') {
      const { screen } = this.state;
      if (Math.hypot(p.screen.x - screen.x, p.screen.y - screen.y) < DRAG_THRESHOLD) return;
      this.state = this.beginDrag(this.state, f, host);
    }
    const s = this.state;
    const sheetId = editor.activeSheetId;
    const roomId = f.room.id;
    if (s.kind === 'marquee') {
      const box = { x: Math.min(s.from.x, p.world.x), y: Math.min(s.from.y, p.world.y), width: Math.abs(p.world.x - s.from.x), height: Math.abs(p.world.y - s.from.y) };
      host.setMarquee(box);
      const local = { ...box, ...toLocal(f, box) };
      editor.setElementSelection([...s.base, ...editor.levelIndex.elementsTouching(local).map((e) => e.id)]);
    } else if (s.kind === 'move') {
      // The grabbed piece's corner lands on a tile line; the rest of the selection keeps its distance.
      const near = (v: number) => Math.round(v / f.tile) * f.tile;
      const dx = near(s.anchor.x + p.world.x - s.from.x) - s.anchor.x;
      const dy = near(s.anchor.y + p.world.y - s.from.y) - s.anchor.y;
      editor.setPreview(
        s.copies
          ? addElements(editor.doc, sheetId, roomId, s.copies.map((e) => translateElement(e, dx, dy)), 'Duplicate')
          : moveElements(editor.doc, sheetId, roomId, s.ids, dx, dy),
      );
    } else if (s.kind === 'resize') {
      const to = snapCorner(f, { x: p.world.x + s.grab.x, y: p.world.y + s.grab.y });
      const r = resizeRect(s.start, s.handle, to, f.tile);
      editor.setPreview(replaceElement(editor.doc, sheetId, roomId, resizeElement(s.element, r), 'Resize'));
      const rect = toWorldRect(f, r);
      host.setMeasure({ rect, text: host.sizeLabel(rect) });
    }
  }

  up(_p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    const s = this.state;
    this.clear(host);
    if (s.kind === 'blank' && !s.shift) editor.setElementSelection([]);
    // A plain click inside a larger selection narrows it to what was clicked.
    if (s.kind === 'press' && s.wasSelected) editor.setElementSelection([s.id]);
    if ((s.kind === 'move' || s.kind === 'resize') && editor.hasPreview) {
      const done = editor.commitPreview();
      if (done && s.kind === 'move' && s.copies) editor.setElementSelection(s.copies.map((e) => e.id));
    }
  }

  cancel(host: ToolHost): void {
    if (!this.active) return;
    this.clear(host);
    host.editor.cancelPreview();
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const f = host.levelFrame();
    if (!f) return 'default';
    const h = this.handleAt(p, host);
    if (h) return HANDLE_CURSORS[h.handle];
    return elementUnder(p, f, host) ? 'pointer' : 'default';
  }

  private clear(host: ToolHost): void {
    this.state = { kind: 'idle' };
    host.setMeasure(null);
    host.setMarquee(null);
  }

  private handleAt(p: ToolPointer, host: ToolHost): { id: string; handle: HandleId } | null {
    const t = host.handleTarget();
    if (t?.kind !== 'element') return null;
    const handle = hitHandle(host.toScreenRect(t.bounds), p.screen, false, t.only);
    return handle && { id: t.id, handle };
  }

  private beginDrag(s: Extract<State, { kind: 'press' | 'blank' }>, f: LevelFrame, host: ToolHost): State {
    const { editor } = host;
    if (s.kind === 'blank') {
      const base = s.shift ? editor.elementSelection : new Set<string>();
      return { kind: 'marquee', from: s.world, base };
    }
    const ids = editor.elementSelection;
    const b = editor.levelIndex.boundsOf(s.id)!;
    const copies = s.alt ? (f.room.level?.elements ?? []).filter((e) => ids.has(e.id)).map((e) => ({ ...e, id: newId() })) : null;
    return { kind: 'move', from: s.world, anchor: { x: b.x, y: b.y }, ids, copies };
  }
}

function elementUnder(p: ToolPointer, f: LevelFrame, host: ToolHost): LevelElement | null {
  return host.editor.levelIndex.elementAt(toLocal(f, p.world), PLATFORM_REACH_PX * host.worldPerPixel());
}
