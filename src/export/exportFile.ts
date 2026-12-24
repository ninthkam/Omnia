import type { Editor } from '../editor/editor';
import { fileNameFor, PNG_FILE, saveFile, SVG_FILE } from '../storage/files';
import type { CanvasView } from '../view/canvasView';
import { drawLevelPicture, planLevel, type LevelPlanResult } from './exportLevel';
import { exportName, planExport, pngOf, renderPng, renderSvg, selectionSheet, svgOf, type ExportOptions, type ImagePlan, type MapShows, type PlanResult } from './exportMap';

const viewState = (view: CanvasView | null) => (view ? { camera: view.camera, ...view.size } : null);

/** Plans an export of the open level, or else of the sheet being shown, from the editor and view as they are now. */
export function planFor(editor: Editor, view: CanvasView | null, opts: ExportOptions): PlanResult | LevelPlanResult {
  return editor.levelRoomId !== null ? planLevel(editor, opts, { view: viewState(view), measure: view?.measureText() }) : planMap(editor, view, opts);
}

function planMap(editor: Editor, view: CanvasView | null, opts: ExportOptions): PlanResult {
  return planExport(editor.doc, editor.activeSheet, opts, {
    selectionSheet: opts.area === 'selection' ? selectionSheet(editor) : null,
    view: viewState(view),
    measure: view?.measureText(),
  });
}

/** The image of an export: its size, its name and how to make it. */
function pictureOf(editor: Editor, view: CanvasView | null, opts: ExportOptions): { plan: ImagePlan; name: string; make(): Promise<Blob | string> } | string {
  const { doc } = editor;
  const png = opts.format === 'png';
  if (editor.levelRoomId !== null) {
    const planned = planLevel(editor, opts, { view: viewState(view), measure: view?.measureText() });
    if (!planned.ok) return planned.error;
    const { plan } = planned;
    const name = `${doc.name} – ${plan.room.name || 'Unnamed room'}`;
    const draw = (ctx: CanvasRenderingContext2D) => drawLevelPicture(ctx, editor, plan, opts);
    return { plan, name, make: async () => (png ? pngOf(plan, opts, draw) : svgOf(plan, name, draw)) };
  }
  const planned = planMap(editor, view, opts);
  if (!planned.ok) return planned.error;
  const { plan } = planned;
  const prefs = view?.prefs.get();
  const show: MapShows = { tethers: prefs?.showTethers ? 'all' : 'selected', levels: prefs?.showLevels ?? true };
  const name = exportName(doc, editor.activeSheet);
  return { plan, name, make: async () => (png ? renderPng(doc, plan, opts, show) : renderSvg(doc, plan, opts, show, name)) };
}

/**
 * Exports the open level or the sheet being shown, and saves the image.
 * Returns what happened, in words for the status bar, or null if the person
 * cancelled the save.
 */
export async function exportToFile(editor: Editor, view: CanvasView | null, opts: ExportOptions): Promise<string | null> {
  const picture = pictureOf(editor, view, opts);
  if (typeof picture === 'string') return picture;
  const { plan, name } = picture;
  const kind = opts.format === 'png' ? PNG_FILE : SVG_FILE;
  const written = await saveFile(await picture.make(), kind, fileNameFor(name, kind), null);
  if (written === undefined) return null;
  const size = opts.format === 'png' ? `${plan.pixelWidth.toLocaleString()} × ${plan.pixelHeight.toLocaleString()} px` : `${plan.width.toLocaleString()} × ${plan.height.toLocaleString()}`;
  return `Exported ${written?.name ?? fileNameFor(name, kind)} (${size})`;
}
