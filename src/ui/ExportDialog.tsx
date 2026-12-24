import { useEffect, useRef, useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import { exportToFile, planFor } from '../export/exportFile';
import { MAX_SIDE, type ExportArea, type ExportFormat, type ExportOptions, type ExportScale, type LevelShows } from '../export/exportMap';
import { DEFAULT_KEYMAP, shortcutLabel } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import type { CanvasView } from '../view/canvasView';
import { Row, Segmented, Toggle } from './fields';
import { ThemePicker } from './ThemePicker';
import { useSubscribe } from './useSubscribe';

/** Whether the Export dialog is open (session state; the shortcut and the project menu open it). */
class DialogState {
  private value = false;
  private listeners = new Set<() => void>();
  get open(): boolean {
    return this.value;
  }
  set(open: boolean): void {
    if (open === this.value) return;
    this.value = open;
    for (const l of this.listeners) l();
  }
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}
export const exportDialog = new DialogState();

/** The choices made last time, kept for the session. The theme starts as the project's own each time. */
let last: Omit<ExportOptions, 'themeId' | 'grid'> = { format: 'png', area: 'map', scale: 2, transparent: false };

const LEVEL_AREAS: { value: ExportArea; label: string; hint: string }[] = [
  { value: 'map', label: 'Whole level', hint: 'The room this level is in, with its doors' },
  { value: 'selection', label: 'Selection', hint: 'Only the selected pieces' },
  { value: 'view', label: 'Current view', hint: 'The part of the level on screen now' },
];

const n = (v: number) => v.toLocaleString();

/**
 * Export the sheet being shown, or the open level, as a PNG or SVG image: all
 * of it, the selection or the current view, in any theme, with or without the
 * grid.
 */
export function ExportDialog(props: { editor: Editor; view: CanvasView | null }) {
  useSubscribe(exportDialog);
  if (!exportDialog.open) return null;
  return <ExportDialogBody {...props} />;
}

function ExportDialogBody(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const inLevel = editor.levelRoomId !== null;
  const [opts, setOpts] = useState<ExportOptions>(() => ({
    ...last,
    area: last.area === 'selection' && (inLevel ? editor.elementSelection : editor.selection).size === 0 ? 'map' : last.area,
    themeId: editor.doc.settings.themeId,
    grid: editor.doc.settings.grid.visible,
    // A level starts with what is shown on screen.
    ...(inLevel && view && { level: { markup: view.prefs.get().showMarkup, zones: view.prefs.get().showMarkup, neighbours: view.prefs.get().showNeighbours } }),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => exportDialog.set(false);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const set = (patch: Partial<ExportOptions>) => {
    const next = { ...opts, ...patch };
    setOpts(next);
    setError(null);
    last = { format: next.format, area: next.area, scale: next.scale, transparent: next.transparent };
  };

  const { level } = opts;
  const setLevel = (patch: Partial<LevelShows>) => level && set({ level: { ...level, ...patch } });

  const planned = planFor(editor, view, opts);
  const png = opts.format === 'png';
  let size = '';
  if (planned.ok) {
    const p = planned.plan;
    size = png ? `${n(p.pixelWidth)} × ${n(p.pixelHeight)} px` : `${n(p.width)} × ${n(p.height)}`;
  }

  const run = async () => {
    setBusy(true);
    // Let the dialog show "Exporting…" before a large map is drawn.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const message = await exportToFile(editor, view, opts);
      if (message === null) {
        setBusy(false);
        return;
      }
      editor.say(message);
      editor.dispatch(null);
      close();
    } catch (e) {
      setBusy(false);
      setError(`Could not export: ${(e as Error).message}`);
    }
  };

  return (
    <dialog
      ref={ref}
      class="export"
      data-testid="export"
      aria-labelledby="export-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close();
      }}
    >
      <header>
        <h2 id="export-title">Export image</h2>
        <button type="button" class="icon-btn" aria-label="Close" data-testid="export-close" disabled={busy} onClick={close}>
          ×
        </button>
      </header>
      <div class="export-body">
        <Row label="Format">
          <Segmented<ExportFormat>
            testId="export-format"
            value={opts.format}
            options={[
              { value: 'png', label: 'PNG', hint: 'An image for slides, documents and sharing' },
              { value: 'svg', label: 'SVG', hint: 'Sharp at any size, and editable in design tools' },
            ]}
            onChange={(v) => set({ format: v })}
          />
        </Row>
        <Row label="Area">
          <Segmented<ExportArea>
            testId="export-area"
            value={opts.area}
            options={inLevel ? LEVEL_AREAS : [
              { value: 'map', label: 'Whole map', hint: 'The map size if one is set, else everything on this sheet' },
              { value: 'selection', label: 'Selection', hint: 'The selected rooms with their doors, icons and notes' },
              { value: 'view', label: 'Current view', hint: 'Exactly what is on screen now' },
            ]}
            onChange={(v) => set({ area: v })}
          />
        </Row>
        <div class="row-block">
          <span class="row-label">Theme</span>
          <ThemePicker testId="export-theme" value={opts.themeId} onChange={(id) => set({ themeId: id })} />
        </div>
        <Row label="Grid">
          <Toggle testId="export-grid" checked={opts.grid} onChange={(v) => set({ grid: v })} />
        </Row>
        {level && (
          <>
            <Row label="Markup and wires" hint="Jump arcs, routes, callouts, wires and trigger areas">
              <Toggle testId="export-markup" checked={level.markup} onChange={(v) => setLevel({ markup: v })} />
            </Row>
            <Row label="Camera zones">
              <Toggle testId="export-zones" checked={level.zones} onChange={(v) => setLevel({ zones: v })} />
            </Row>
            {opts.area !== 'selection' && (
              <Row label="Neighbours" hint="The rooms around it, with the levels its doors lead to">
                <Toggle testId="export-neighbours" checked={level.neighbours} onChange={(v) => setLevel({ neighbours: v })} />
              </Row>
            )}
          </>
        )}
        {png && (
          <>
            <Row label="Scale" hint="Pixels per screen pixel: 2× and 4× are sharper for print and high-resolution screens">
              <Segmented<ExportScale>
                testId="export-scale"
                value={opts.scale}
                options={[
                  { value: 1, label: '1×' },
                  { value: 2, label: '2×' },
                  { value: 4, label: '4×' },
                ]}
                onChange={(v) => set({ scale: v })}
              />
            </Row>
            <Row label="Transparent background">
              <Toggle testId="export-transparent" checked={opts.transparent} onChange={(v) => set({ transparent: v })} />
            </Row>
          </>
        )}
        <p class="export-size" data-testid="export-size">
          {planned.ok ? size : planned.error}
        </p>
        {planned.ok && planned.plan.reduced && (
          <p class="export-note" data-testid="export-reduced">
            Lowered to {+planned.plan.scale.toFixed(2)}× to fit: Chrome cannot make an image more than {n(MAX_SIDE)} pixels a side (or about {n(134)} million pixels in all).
          </p>
        )}
        {error && (
          <p class="export-note error" data-testid="export-error">
            {error}
          </p>
        )}
      </div>
      <footer>
        <span class="muted">{shortcutLabel(DEFAULT_KEYMAP, 'file.export', IS_MAC)}</span>
        <button type="button" class="btn" data-testid="export-cancel" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button type="button" class="btn primary" data-testid="export-go" disabled={busy || !planned.ok} onClick={() => void run()}>
          {busy ? 'Exporting…' : 'Export'}
        </button>
      </footer>
    </dialog>
  );
}
