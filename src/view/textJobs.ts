import { addNotes, removeItems, updateNotes } from '../commands/items';
import { addElements, removeElements, updateMarkup } from '../commands/levels';
import type { Editor } from '../editor/editor';
import { NOTE_LINE_HEIGHT, STICKY_PAD, type MeasureText } from '../model/items';
import { levelOrigin } from '../model/levels';
import { calloutBox, calloutTextAt } from '../model/markup';
import type { CalloutElement, Note } from '../model/types';
import { fontAt } from '../render/items';
import { CALLOUT_FONT_PX } from '../render/markup';
import { getTheme } from '../themes';
import { worldToScreen, type Camera } from './camera';
import type { TextJob } from './textOverlay';

/** A new note is added only if it has text; an existing one emptied of text is deleted. */
export function noteJob(editor: Editor, note: Note, isNew: boolean, measure: () => MeasureText): TextJob {
  // The shown sheet may change before the text is committed.
  const sheetId = editor.activeSheetId;
  return {
    id: note.id,
    text: note.text,
    className: note.kind,
    enterEnds: note.kind === 'label',
    layout: (el, camera) => layoutNote(el, camera, editor, note, measure()),
    done: (text) => {
      if (!editor.doc.sheets.some((s) => s.id === sheetId)) return;
      if (isNew) {
        if (text.trim()) editor.dispatch(addNotes(editor.doc, sheetId, [{ ...note, text }], note.kind === 'sticky' ? 'Add sticky note' : 'Add label'), { select: [note.id] });
        else editor.dispatch(null);
      } else if (!text.trim()) editor.dispatch(removeItems(editor.doc, sheetId, [note.id], 'Delete note'));
      else editor.dispatch(updateNotes(editor.doc, sheetId, [note.id], { text }, 'Edit text'));
    },
  };
}

function layoutNote(el: HTMLTextAreaElement, cam: Camera, editor: Editor, note: Note, measure: MeasureText): void {
  const theme = getTheme(editor.displayDoc.settings.themeId);
  const px = note.size * cam.zoom;
  const at = worldToScreen(cam, note);
  el.style.font = fontAt(theme.note.font, px);
  el.style.lineHeight = `${px * NOTE_LINE_HEIGHT}px`;
  el.style.left = `${at.x}px`;
  el.style.top = `${at.y}px`;
  if (note.kind === 'sticky') {
    el.style.width = `${note.width * cam.zoom}px`;
    el.style.height = `${note.height * cam.zoom}px`;
    el.style.padding = `${note.size * STICKY_PAD * cam.zoom}px`;
    el.style.background = note.color ?? theme.note.stickyColor;
    el.style.color = theme.note.stickyText;
    return;
  }
  const lines = el.value.split('\n');
  const w = Math.max(note.size * 4, ...lines.map((l) => measure(l, note.size))) * cam.zoom;
  el.style.width = `${w + px}px`;
  el.style.height = `${lines.length * px * NOTE_LINE_HEIGHT + 2}px`;
  el.style.padding = '0';
  el.style.color = note.color ?? theme.note.labelColor;
}

/** The same for a callout. `onTyped` gets it as typed so far, so the canvas can draw its box and leader. */
export function calloutJob(editor: Editor, roomId: string, callout: CalloutElement, isNew: boolean, measure: () => MeasureText, onTyped: (e: CalloutElement) => void): TextJob {
  const sheetId = editor.activeSheetId;
  let shown = callout;
  return {
    id: callout.id,
    text: callout.text,
    className: 'callout',
    enterEnds: true,
    layout: (el, cam) => {
      const room = editor.index.room(roomId);
      if (!room) return;
      if (shown.text !== el.value) shown = { ...callout, text: el.value };
      onTyped(shown);
      const theme = getTheme(editor.displayDoc.settings.themeId);
      const box = calloutBox(shown, measure());
      const at = calloutTextAt(shown, box);
      const o = levelOrigin(room);
      const p = worldToScreen(cam, { x: at.x + o.x, y: at.y + o.y });
      // Laid out large and scaled, as on the canvas.
      const k = (callout.size * cam.zoom) / CALLOUT_FONT_PX;
      el.style.font = fontAt(theme.note.font, CALLOUT_FONT_PX);
      el.style.lineHeight = `${CALLOUT_FONT_PX * NOTE_LINE_HEIGHT}px`;
      el.style.transform = `scale(${k})`;
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      // A little spare width, so the browser breaks lines where the canvas does.
      el.style.width = `${((box.width - (at.x - box.x) * 2) / callout.size) * CALLOUT_FONT_PX + 4}px`;
      el.style.height = `${box.lines.length * CALLOUT_FONT_PX * NOTE_LINE_HEIGHT + 4}px`;
      el.style.color = theme.level.markup.callout.text;
    },
    done: (text) => {
      if (!editor.doc.sheets.some((s) => s.id === sheetId)) return;
      const ids = new Set([callout.id]);
      if (isNew) {
        const added = text.trim() !== '' && editor.dispatch(addElements(editor.doc, sheetId, roomId, [{ ...callout, text } as CalloutElement], 'Add callout'));
        if (!added) editor.dispatch(null);
        else if (editor.levelRoomId === roomId) editor.setElementSelection(ids);
      } else if (!text.trim()) editor.dispatch(removeElements(editor.doc, sheetId, roomId, ids, 'Delete callout'));
      else editor.dispatch(updateMarkup(editor.doc, sheetId, roomId, ids, (e) => (e.type === 'callout' && e.text !== text ? { ...e, text } : e), 'Edit callout'));
    },
  };
}
