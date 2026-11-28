import { describe, expect, it } from 'vitest';
import { setGrid, setScreenFrame } from '../../src/commands/settings';
import { Editor } from '../../src/editor/editor';
import { createProject } from '../../src/model/project';

function setup() {
  const editor = new Editor(createProject());
  return { editor, sheetId: editor.activeSheetId };
}

describe('undo and redo', () => {
  it('undoes and redoes a single edit', () => {
    const { editor } = setup();
    const before = editor.doc;
    editor.dispatch(setGrid(editor.doc, { cellSize: 16 }));
    expect(editor.doc.settings.grid.cellSize).toBe(16);
    editor.undo();
    expect(editor.doc).toEqual(before);
    editor.redo();
    expect(editor.doc.settings.grid.cellSize).toBe(16);
  });

  it('a new edit clears the redo stack', () => {
    const { editor } = setup();
    editor.dispatch(setGrid(editor.doc, { cellSize: 16 }));
    editor.undo();
    expect(editor.canRedo).toBe(true);
    editor.dispatch(setGrid(editor.doc, { majorEvery: 8 }));
    expect(editor.canRedo).toBe(false);
    editor.redo();
    expect(editor.doc.settings.grid.cellSize).toBe(32);
  });

  it('undo and redo with empty stacks do nothing', () => {
    const { editor } = setup();
    const before = editor.doc;
    editor.undo();
    editor.redo();
    expect(editor.doc).toBe(before);
  });

  it('no-op edits are not recorded', () => {
    const { editor } = setup();
    expect(setGrid(editor.doc, { cellSize: 32 })).toBeNull();
    editor.dispatch(setGrid(editor.doc, { cellSize: 32 }));
    expect(editor.canUndo).toBe(false);
  });

  it('labels describe the edit', () => {
    const { editor, sheetId } = setup();
    editor.dispatch(setScreenFrame(editor.doc, sheetId, { x: 64, y: 32 }));
    expect(editor.undoLabel).toBe('Move screen frame');
    editor.dispatch(setGrid(editor.doc, { mode: 'guide' }));
    expect(editor.undoLabel).toBe('Toggle snap to grid');
  });
});

describe('gestures: one gesture is one undo step', () => {
  it('previews are shown but not recorded; commit records exactly one step', () => {
    const { editor, sheetId } = setup();
    // Simulate a drag: many intermediate positions, each previewed from the committed doc.
    for (let i = 1; i <= 20; i++) editor.setPreview(setScreenFrame(editor.doc, sheetId, { x: i * 32 }));
    expect(editor.displayDoc.sheets[0]!.screenFrame.x).toBe(640);
    expect(editor.doc.sheets[0]!.screenFrame.x).toBe(0);
    expect(editor.canUndo).toBe(false);
    editor.commitPreview();
    expect(editor.undoDepth).toBe(1);
    expect(editor.doc.sheets[0]!.screenFrame.x).toBe(640);
    editor.undo();
    expect(editor.doc.sheets[0]!.screenFrame.x).toBe(0);
  });

  it('cancelling a gesture leaves no trace', () => {
    const { editor, sheetId } = setup();
    const before = editor.doc;
    editor.setPreview(setScreenFrame(editor.doc, sheetId, { x: 96 }));
    editor.cancelPreview();
    expect(editor.displayDoc).toBe(before);
    expect(editor.canUndo).toBe(false);
  });

  it('a slider drag (preview, preview, commit) is one step', () => {
    const { editor } = setup();
    for (const v of [0.1, 0.2, 0.35]) editor.setPreview(setGrid(editor.doc, { opacity: v }));
    editor.commitPreview();
    expect(editor.undoDepth).toBe(1);
    editor.undo();
    expect(editor.doc.settings.grid.opacity).toBeNull();
  });
});

describe('the model is read-only outside commands', () => {
  it('direct mutation throws', () => {
    const { editor } = setup();
    const grid = editor.doc.settings.grid as { cellSize: number };
    expect(() => {
      grid.cellSize = 99;
    }).toThrow(TypeError);
    expect(() => {
      (editor.doc.sheets as unknown[]).push({});
    }).toThrow(TypeError);
  });

  it('commands never change their input document', () => {
    const { editor, sheetId } = setup();
    const before = JSON.stringify(editor.doc);
    const cmd = setScreenFrame(editor.doc, sheetId, { x: 128, widthCells: 20 })!;
    const after = cmd.apply(editor.doc);
    expect(JSON.stringify(editor.doc)).toBe(before);
    cmd.revert(after);
    expect(after.sheets[0]!.screenFrame.x).toBe(128);
  });

  it('unchanged parts of the document are shared, not copied', () => {
    const { editor } = setup();
    const sheet = editor.doc.sheets[0];
    editor.dispatch(setGrid(editor.doc, { cellSize: 8 }));
    expect(editor.doc.sheets[0]).toBe(sheet);
  });
});
