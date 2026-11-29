import { addRegion, createRegion, deleteRegion, updateRegion } from '../commands/regions';
import type { Editor } from '../editor/editor';
import { descendantIds, nextRegionName, regionColor, regionMap } from '../model/regions';
import { getTheme } from '../themes';
import type { CanvasView } from '../view/canvasView';
import { PaletteColorField, Row, Section, TextField } from './fields';
import { RegionSelect } from './RegionSelect';

/** Inspector for the region picked in the outliner. */
export function RegionInspector(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  const sheet = editor.activeSheet;
  const sheetId = editor.activeSheetId;
  const map = regionMap(sheet.regions);
  const region = editor.selectedRegionId ? map.get(editor.selectedRegionId) : undefined;
  if (!region) return null;
  const theme = getTheme(editor.displayDoc.settings.themeId);
  const inside = descendantIds(sheet.regions, region.id);
  const roomIds = sheet.rooms.filter((r) => r.regionId && inside.has(r.regionId) && editor.index.isPickable(r.id)).map((r) => r.id);

  return (
    <>
      <header class="inspector-head">
        <h2>Region</h2>
        <span class="muted" data-testid="inspector-count">
          {roomIds.length} room{roomIds.length === 1 ? '' : 's'}
        </span>
      </header>
      <Section title="Region">
        <div data-testid="region-editor">
          <Row label="Name">
            <TextField
              testId="region-name"
              value={region.name}
              onCommit={(v) => v && editor.dispatch(updateRegion(editor.doc, sheetId, region.id, { name: v }))}
            />
          </Row>
          <Row label="Inside">
            <RegionSelect
              testId="region-parent"
              regions={sheet.regions}
              value={region.parentId}
              noneLabel="(top level)"
              exclude={inside}
              onChange={(id) => editor.dispatch(updateRegion(editor.doc, sheetId, region.id, { parentId: id }))}
            />
          </Row>
          <div class="row-block">
            <span class="row-label">Colour</span>
            <PaletteColorField
              testId="region-color"
              value={region.color}
              shown={regionColor(map, region.id) ?? theme.room.color}
              palette={theme.regionPalette}
              inheritedLabel={region.parentId ? 'parent colour' : 'theme colour'}
              onPreview={(v) => editor.setPreview(updateRegion(editor.doc, sheetId, region.id, { color: v }))}
              onCommitPreview={() => editor.commitPreview()}
              onCommit={(v) => editor.dispatch(updateRegion(editor.doc, sheetId, region.id, { color: v }))}
            />
          </div>
        </div>
      </Section>
      <Section title="Actions">
        <div class="button-row">
          <button
            type="button"
            class="btn"
            data-testid="region-add-child"
            onClick={() => {
              const child = createRegion(nextRegionName(sheet.regions), null, region.id);
              if (editor.dispatch(addRegion(editor.doc, sheetId, child))) editor.selectRegion(child.id);
            }}
          >
            Add subregion
          </button>
          <button
            type="button"
            class="btn"
            data-testid="region-select-rooms"
            disabled={roomIds.length === 0}
            onClick={() => {
              editor.resetContext();
              editor.setSelection(roomIds);
            }}
          >
            Select its rooms
          </button>
          <button type="button" class="btn" disabled={roomIds.length === 0} onClick={() => view?.fitToSelection()}>
            Zoom to region
          </button>
          <button
            type="button"
            class="btn danger"
            data-testid="region-delete"
            onClick={() => {
              if (editor.dispatch(deleteRegion(editor.doc, sheetId, region.id))) editor.selectRegion(null);
            }}
          >
            Delete
          </button>
        </div>
        <p class="hint">
          Drag rooms onto a region in the outliner to move them into it. Deleting a region keeps its rooms; its subregions move up a
          level.
        </p>
      </Section>
    </>
  );
}
