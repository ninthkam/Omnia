import { useState } from 'preact/hooks';
import { addRegion, createRegion, deleteRegion, updateRegion } from '../commands/regions';
import { setRoomProps } from '../commands/rooms';
import type { Editor } from '../editor/editor';
import { descendantIds, nextPaletteColor, nextRegionName, regionColor, regionMap, regionTree } from '../model/regions';
import { getTheme } from '../themes';
import { PaletteColorField, Row, TextField } from './fields';
import { RegionSelect } from './RegionSelect';
import { useSubscribe } from './useSubscribe';

/**
 * Left-hand panel listing regions as a tree. Click a region to edit it below
 * the list. This becomes part of the outliner in step 4.
 */
export function RegionsPanel(props: { editor: Editor }) {
  const { editor } = props;
  useSubscribe(editor);
  const [activeId, setActiveId] = useState<string | null>(null);

  const doc = editor.displayDoc;
  const sheet = editor.activeSheet;
  const sheetId = editor.activeSheetId;
  const theme = getTheme(doc.settings.themeId);
  const map = regionMap(sheet.regions);
  const tree = regionTree(sheet.regions);
  const active = activeId ? map.get(activeId) : undefined;
  const counts = new Map<string, number>();
  for (const r of sheet.rooms) if (r.regionId) counts.set(r.regionId, (counts.get(r.regionId) ?? 0) + 1);

  const add = (parentId: string | null) => {
    const region = createRegion(nextRegionName(sheet.regions), parentId ? null : nextPaletteColor(sheet.regions, theme.regionPalette), parentId);
    if (editor.dispatch(addRegion(editor.doc, sheetId, region))) setActiveId(region.id);
  };

  return (
    <aside class="regions-panel" aria-label="Regions">
      <header class="panel-head">
        <h2>Regions</h2>
        <button type="button" class="icon-btn" data-testid="region-add" title="New region" onClick={() => add(null)}>
          +
        </button>
      </header>
      {tree.length === 0 && <p class="hint pad">No regions yet. Press + or use "New region from selection" in the inspector.</p>}
      <ul class="region-tree" data-testid="region-tree">
        {tree.map(({ region, depth }) => (
          <li
            class={`region-row ${region.id === activeId ? 'on' : ''}`}
            style={{ paddingLeft: `${10 + depth * 14}px` }}
            data-testid="region-row"
            onClick={() => setActiveId(region.id === activeId ? null : region.id)}
          >
            <span class="dot" style={{ background: regionColor(map, region.id) ?? theme.room.color }} />
            <span class="region-name">{region.name}</span>
            <span class="muted count">{counts.get(region.id) ?? ''}</span>
          </li>
        ))}
      </ul>

      {active && (
        <section class="region-editor" data-testid="region-editor">
          <Row label="Name">
            <TextField
              testId="region-name"
              value={active.name}
              onCommit={(v) => v && editor.dispatch(updateRegion(editor.doc, sheetId, active.id, { name: v }))}
            />
          </Row>
          <Row label="Inside">
            <RegionSelect
              testId="region-parent"
              regions={sheet.regions}
              value={active.parentId}
              noneLabel="(top level)"
              exclude={descendantIds(sheet.regions, active.id)}
              onChange={(id) => editor.dispatch(updateRegion(editor.doc, sheetId, active.id, { parentId: id }))}
            />
          </Row>
          <div class="row-block">
            <span class="row-label">Colour</span>
            <PaletteColorField
              testId="region-color"
              value={active.color}
              shown={regionColor(map, active.id) ?? theme.room.color}
              palette={theme.regionPalette}
              inheritedLabel={active.parentId ? 'parent colour' : 'theme colour'}
              onPreview={(v) => editor.setPreview(updateRegion(editor.doc, sheetId, active.id, { color: v }))}
              onCommitPreview={() => editor.commitPreview()}
              onCommit={(v) => editor.dispatch(updateRegion(editor.doc, sheetId, active.id, { color: v }))}
            />
          </div>
          <div class="button-row">
            <button type="button" class="btn" data-testid="region-add-child" onClick={() => add(active.id)}>
              Add subregion
            </button>
            <button
              type="button"
              class="btn"
              disabled={editor.selection.size === 0}
              title="Put the selected rooms in this region"
              data-testid="region-assign"
              onClick={() => editor.dispatch(setRoomProps(editor.doc, sheetId, editor.selection, { regionId: active.id }, 'Set region'))}
            >
              Add selected rooms
            </button>
            <button
              type="button"
              class="btn"
              onClick={() => {
                const inside = descendantIds(sheet.regions, active.id);
                editor.resetContext();
                editor.setSelection(sheet.rooms.filter((r) => r.regionId && inside.has(r.regionId)).map((r) => r.id));
              }}
            >
              Select its rooms
            </button>
            <button
              type="button"
              class="btn danger"
              data-testid="region-delete"
              onClick={() => {
                if (editor.dispatch(deleteRegion(editor.doc, sheetId, active.id))) setActiveId(null);
              }}
            >
              Delete
            </button>
          </div>
          <p class="hint">Deleting a region keeps its rooms; its subregions move up a level.</p>
        </section>
      )}
    </aside>
  );
}
