import { addNotes, removeItems, updateNotes } from '../commands/items';
import type { Editor } from '../editor/editor';
import { NOTE_LINE_HEIGHT, STICKY_PAD, type MeasureText } from '../model/items';
import type { Note } from '../model/types';
import { fontAt } from '../render/items';
import { getTheme } from '../themes';
import type { Camera } from './camera';

/**
 * The text box for typing a note in place, laid over the canvas where the
 * note is. Finishing (Enter for a label, Mod+Enter for a sticky note, Esc,
 * or clicking elsewhere) records one command: a new note is added only if
 * it has text; an existing note emptied of text is deleted.
 */
export class TextOverlay {
  private el: HTMLTextAreaElement | null = null;
  private note: Note | null = null;
  private isNew = false;
  /** The sheet the note is on (the shown sheet may change before the text is committed). */
  private sheetId = '';

  constructor(
    private host: HTMLElement,
    private editor: Editor,
    private camera: () => Camera,
    private measure: () => MeasureText,
    /** Called after the text is committed or dropped. */
    private onDone: (wasNew: boolean) => void,
  ) {}

  /** The note being edited, if any (the renderer leaves it out). */
  get editingId(): string | null {
    return this.note?.id ?? null;
  }

  open(note: Note, isNew: boolean): void {
    if (this.el) this.commit();
    this.note = note;
    this.isNew = isNew;
    this.sheetId = this.editor.activeSheetId;
    const el = document.createElement('textarea');
    el.className = `text-overlay ${note.kind}`;
    el.dataset.testid = 'text-overlay';
    el.spellcheck = false;
    el.value = note.text;
    el.addEventListener('input', () => this.layout());
    el.addEventListener('keydown', (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape' || (e.key === 'Enter' && ((note.kind === 'label' && !e.shiftKey) || mod))) {
        e.preventDefault();
        this.commit();
      }
      e.stopPropagation();
    });
    // Keep pointer presses inside the box from reaching the canvas.
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el = el;
    this.host.appendChild(el);
    this.layout();
    // Focus once the click that opened the box is over (the canvas takes focus on press).
    setTimeout(() => {
      if (this.el !== el) return;
      el.focus();
      el.select();
      el.addEventListener('blur', () => this.commit());
    }, 0);
  }

  /** Keeps the box over its note as the view pans and zooms. */
  layout(): void {
    const el = this.el;
    const note = this.note;
    if (!el || !note) return;
    const cam = this.camera();
    const theme = getTheme(this.editor.displayDoc.settings.themeId);
    const px = note.size * cam.zoom;
    const left = (note.x - cam.x) * cam.zoom;
    const top = (note.y - cam.y) * cam.zoom;
    el.style.font = fontAt(theme.note.font, px);
    el.style.lineHeight = `${px * NOTE_LINE_HEIGHT}px`;
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    if (note.kind === 'sticky') {
      const pad = note.size * STICKY_PAD * cam.zoom;
      el.style.width = `${note.width * cam.zoom}px`;
      el.style.height = `${note.height * cam.zoom}px`;
      el.style.padding = `${pad}px`;
      el.style.background = note.color ?? theme.note.stickyColor;
      el.style.color = theme.note.stickyText;
    } else {
      const lines = el.value.split('\n');
      const measure = this.measure();
      const w = Math.max(note.size * 4, ...lines.map((l) => measure(l, note.size))) * cam.zoom;
      el.style.width = `${w + px}px`;
      el.style.height = `${lines.length * px * NOTE_LINE_HEIGHT + 2}px`;
      el.style.padding = '0';
      el.style.color = note.color ?? theme.note.labelColor;
    }
  }

  /** Records the typed text (if it changed) and closes the box. */
  commit(): void {
    const el = this.el;
    const note = this.note;
    if (!el || !note) return;
    this.el = null;
    this.note = null;
    const text = el.value.replace(/\s+$/, '');
    el.remove();
    const { editor } = this;
    const sheetId = this.sheetId;
    if (!editor.doc.sheets.some((s) => s.id === sheetId)) {
      this.onDone(this.isNew);
      return;
    }
    if (this.isNew) {
      if (text.trim()) editor.dispatch(addNotes(editor.doc, sheetId, [{ ...note, text }], note.kind === 'sticky' ? 'Add sticky note' : 'Add label'), { select: [note.id] });
      else editor.dispatch(null);
    } else if (!text.trim()) {
      editor.dispatch(removeItems(editor.doc, sheetId, [note.id], 'Delete note'));
    } else {
      editor.dispatch(updateNotes(editor.doc, sheetId, [note.id], { text }, 'Edit text'));
    }
    this.onDone(this.isNew);
  }

  destroy(): void {
    this.el?.remove();
    this.el = null;
    this.note = null;
  }
}
