import { useState } from 'preact/hooks';
import { setSheetProps } from '../commands/settings';
import { addSheet, deleteSheet, duplicateSheet, moveSheet } from '../commands/sheets';
import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import { InlineName } from './InlineName';
import { Menu } from './Menu';
import { useSubscribe } from './useSubscribe';

/**
 * Map sheets as tabs along the bottom of the map. Click to show a sheet,
 * double-click to rename, drag to reorder, right-click for Duplicate and
 * Delete. Every change is undoable. The Presets button opens the drawer.
 */
export function SheetTabs(props: { editor: Editor; prefs: PrefsStore }) {
  const { editor, prefs } = props;
  useSubscribe(editor);
  useSubscribe(prefs);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const doc = editor.displayDoc;
  const presetsOpen = prefs.get().presetsOpen;

  const rename = (id: string, name: string | null) => {
    setRenaming(null);
    if (name) editor.dispatch(setSheetProps(editor.doc, id, { name }));
  };
  const add = () => {
    const before = new Set(editor.doc.sheets.map((s) => s.id));
    if (editor.dispatch(addSheet(editor.doc, undefined, editor.activeSheetId))) {
      const created = editor.doc.sheets.find((s) => !before.has(s.id));
      if (created) editor.setActiveSheet(created.id);
    }
  };
  const duplicate = (id: string) => {
    const result = duplicateSheet(editor.doc, id);
    if (result && editor.dispatch(result.command)) editor.setActiveSheet(result.sheetId);
  };
  const remove = (id: string) => editor.dispatch(deleteSheet(editor.doc, id));

  return (
    <div class="sheet-tabs" role="tablist" aria-label="Map sheets" data-testid="sheet-tabs">
      {doc.sheets.map((sheet, i) => {
        const active = sheet.id === editor.activeSheetId;
        return (
          <div
            key={sheet.id}
            role="tab"
            aria-selected={active}
            class={`sheet-tab ${active ? 'on' : ''} ${dropAt === i ? 'drop-before' : ''} ${dropAt === i + 1 && i === doc.sheets.length - 1 ? 'drop-after' : ''}`}
            data-testid="sheet-tab"
            data-name={sheet.name}
            draggable={renaming !== sheet.id}
            title={`${sheet.name}: double-click to rename, drag to reorder, right-click for more`}
            onClick={() => editor.setActiveSheet(sheet.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ id: sheet.id, x: e.clientX, y: e.clientY });
            }}
            onDragStart={(e) => {
              e.dataTransfer!.setData('application/x-omnia-sheet', sheet.id);
              e.dataTransfer!.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (!e.dataTransfer?.types.includes('application/x-omnia-sheet')) return;
              e.preventDefault();
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setDropAt(e.clientX < r.left + r.width / 2 ? i : i + 1);
            }}
            onDragLeave={() => setDropAt(null)}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer?.getData('application/x-omnia-sheet');
              const to = dropAt;
              setDropAt(null);
              if (!id || to === null) return;
              const from = editor.doc.sheets.findIndex((s) => s.id === id);
              editor.dispatch(moveSheet(editor.doc, id, to > from ? to - 1 : to));
            }}
            onDragEnd={() => setDropAt(null)}
          >
            <InlineName
              name={sheet.name}
              editing={renaming === sheet.id}
              testId="sheet-name"
              onStart={() => setRenaming(sheet.id)}
              onDone={(name) => rename(sheet.id, name)}
            />
          </div>
        );
      })}
      <button type="button" class="sheet-add" data-testid="sheet-add" title="New sheet" aria-label="New sheet" onClick={add}>
        +
      </button>
      <div class="grow" />
      <button
        type="button"
        class={`presets-toggle ${presetsOpen ? 'on' : ''}`}
        data-testid="presets-toggle"
        aria-pressed={presetsOpen}
        title={presetsOpen ? 'Hide presets' : 'Show presets'}
        onClick={() => prefs.set({ presetsOpen: !presetsOpen })}
      >
        Presets{doc.presets.length ? ` (${doc.presets.length})` : ''}
      </button>
      {menu && (
        <Menu
          x={menu.x}
          y={menu.y}
          above
          testId="sheet-menu"
          onClose={() => setMenu(null)}
          items={[
            { label: 'Rename', testId: 'sheet-rename', onClick: () => setRenaming(menu.id) },
            { label: 'Duplicate', testId: 'sheet-duplicate', onClick: () => duplicate(menu.id) },
            'separator',
            { label: 'Delete sheet', testId: 'sheet-delete', danger: true, disabled: doc.sheets.length <= 1, onClick: () => remove(menu.id) },
          ]}
        />
      )}
    </div>
  );
}
