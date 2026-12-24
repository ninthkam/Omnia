import type { Editor } from '../editor/editor';
import { fileNameFor, PNG_FILE, saveFile, SVG_FILE } from '../storage/files';
import type { CanvasView } from '../view/canvasView';
import { exportName, planExport, renderPng, renderSvg, selectionSheet, type ExportOptions, type MapShows, type PlanResult } from './exportMap';

/** Plans an export of the sheet being shown, from the editor and view as they are now. */
export function planFor(editor: Editor, view: CanvasView | null, opts: ExportOptions): PlanResult {
  return planExport(editor.doc, editor.activeSheet, opts, {
    selectionSheet: opts.area === 'selection' ? selectionSheet(editor) : null,
    view: view ? { camera: view.camera, ...view.size } : null,
    measure: view?.measureText(),
  });
}

/**
 * Exports the sheet being shown and saves the image. Returns what happened,
 * in words for the status bar, or null if the person cancelled the save.
 */
export async function exportToFile(editor: Editor, view: CanvasView | null, opts: ExportOptions): Promise<string | null> {
  const planned = planFor(editor, view, opts);
  if (!planned.ok) return planned.error;
  const { plan } = planned;
  const doc = editor.doc;
  const prefs = view?.prefs.get();
  const show: MapShows = { tethers: prefs?.showTethers ? 'all' : 'selected', levels: prefs?.showLevels ?? true };
  const name = exportName(doc, editor.activeSheet);
  const kind = opts.format === 'png' ? PNG_FILE : SVG_FILE;
  const data = opts.format === 'png' ? await renderPng(doc, plan, opts, show) : renderSvg(doc, plan, opts, show, name);
  const written = await saveFile(data, kind, fileNameFor(name, kind), null);
  if (written === undefined) return null;
  const size = opts.format === 'png' ? `${plan.pixelWidth.toLocaleString()} × ${plan.pixelHeight.toLocaleString()} px` : `${plan.width.toLocaleString()} × ${plan.height.toLocaleString()}`;
  return `Exported ${written?.name ?? fileNameFor(name, kind)} (${size})`;
}
