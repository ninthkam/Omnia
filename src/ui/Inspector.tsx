import { setDoorResize, setGrid, setOverlapPolicy, setScale, setScreenFrame, setSheetProps, setShowRoomNames, setTheme } from '../commands/settings';
import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import { snapPoint } from '../geometry/snap';
import { IS_MAC } from '../input/platform';
import type { GridSettings, GridStyle, SnapDivision } from '../model/types';
import { getTheme } from '../themes';
import type { CanvasView } from '../view/canvasView';
import { ColorField, NumberField, Row, Section, Segmented, SliderField, Toggle } from './fields';
import { DoorInspector } from './DoorInspector';
import { IconInspector, MixedInspector, NoteInspector } from './ItemInspectors';
import { RegionInspector } from './RegionInspector';
import { RequirementsSection } from './RequirementsSection';
import { LevelInspector } from './LevelInspector';
import { RoomInspector } from './RoomInspector';
import { PlayerHeightField, TilesPerCellField } from './TilesPerCellField';
import { CameraSizeField } from './ZoneSection';
import { ThemePicker } from './ThemePicker';
import { TrailsSection } from './TrailsSection';
import { useSubscribe } from './useSubscribe';

const DEFAULT_MAP_CELLS = { width: 128, height: 72 };

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Right-hand inspector. With nothing selected (always, in step 1) it shows the
 * grid, scale, map and screen-frame settings. Every change is a command.
 */
export function Inspector(props: { editor: Editor; prefs: PrefsStore; view: CanvasView | null }) {
  const { editor, prefs, view } = props;
  useSubscribe(editor);
  useSubscribe(prefs);

  const doc = editor.displayDoc;
  const grid = doc.settings.grid;
  const theme = getTheme(doc.settings.themeId);
  const sheet = editor.activeSheet;
  const frame = sheet.screenFrame;
  const sheetId = editor.activeSheetId;
  const cell = grid.cellSize;

  const commitGrid = (patch: Partial<GridSettings>) => editor.dispatch(setGrid(editor.doc, patch));
  const previewGrid = (patch: Partial<GridSettings>) => editor.setPreview(setGrid(editor.doc, patch));
  const mod = IS_MAC ? '⌘' : 'Ctrl';

  if (editor.levelRoomId !== null) {
    return (
      <aside class="inspector" aria-label="Inspector">
        <LevelInspector editor={editor} roomId={editor.levelRoomId} prefs={prefs} view={view} />
      </aside>
    );
  }

  const sel = [...editor.selection];
  const hasRooms = sel.some((id) => editor.index.room(id));
  if (sel.length > 0 && !hasRooms && editor.context.kind !== 'parts') {
    const every = (f: (id: string) => boolean) => sel.every(f);
    const body = every((id) => editor.index.isDoor(id)) ? (
      <DoorInspector editor={editor} />
    ) : every((id) => editor.index.isIcon(id)) ? (
      <IconInspector editor={editor} />
    ) : every((id) => editor.index.isNote(id)) ? (
      <NoteInspector editor={editor} view={view} />
    ) : (
      <MixedInspector editor={editor} />
    );
    return (
      <aside class="inspector" aria-label="Inspector">
        {body}
      </aside>
    );
  }
  if (editor.selection.size > 0 || editor.context.kind === 'parts') {
    return (
      <aside class="inspector" aria-label="Inspector">
        <RoomInspector editor={editor} />
        <TrailsSection view={view} />
      </aside>
    );
  }
  if (editor.selectedRegionId) {
    return (
      <aside class="inspector" aria-label="Inspector">
        <RegionInspector editor={editor} view={view} />
      </aside>
    );
  }

  return (
    <aside class="inspector" aria-label="Inspector">
      <header class="inspector-head">
        <h2>Map settings</h2>
        <span class="muted">Nothing selected</span>
      </header>

      <TrailsSection view={view} />

      <Section title="Theme">
        <ThemePicker testId="theme-picker" value={theme.id} onChange={(id) => editor.dispatch(setTheme(editor.doc, id))} />
        <p class="hint">The look of the whole map. Your rooms, colours and regions stay the same.</p>
      </Section>

      <Section title="Grid">
        <Row label="Show grid" hint="G">
          <Toggle testId="grid-visible" checked={grid.visible} onChange={(v) => commitGrid({ visible: v })} />
        </Row>
        <Row label="Style">
          <Segmented<GridStyle>
            testId="grid-style"
            value={grid.style}
            options={[
              { value: 'lines', label: 'Lines' },
              { value: 'dots', label: 'Dots' },
            ]}
            onChange={(v) => commitGrid({ style: v })}
          />
        </Row>
        <Row label="Cell size" hint="Size of one grid cell in map units. Changing it re-grids the map; nothing drawn moves.">
          <NumberField testId="grid-cell" value={cell} min={1} max={4096} suffix="units" onCommit={(v) => commitGrid({ cellSize: v! })} />
        </Row>
        <Row label="Major line every">
          <NumberField
            testId="grid-major"
            value={grid.majorEvery}
            min={1}
            max={64}
            step={1}
            suffix="cells"
            onCommit={(v) => commitGrid({ majorEvery: Math.round(v!) })}
          />
        </Row>
        <Row label="Colour">
          <ColorField
            value={grid.color ?? theme.grid.color}
            isDefault={grid.color === null}
            onPreview={(v) => previewGrid({ color: v })}
            onCommit={() => editor.commitPreview()}
            onReset={() => commitGrid({ color: null })}
          />
        </Row>
        <Row label="Opacity">
          <SliderField
            testId="grid-opacity"
            value={grid.opacity ?? theme.grid.opacity}
            min={0}
            max={1}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            onPreview={(v) => previewGrid({ opacity: v })}
            onCommit={() => editor.commitPreview()}
          />
          {grid.opacity !== null && (
            <button type="button" class="link" onClick={() => commitGrid({ opacity: null })} title="Use the theme's opacity">
              reset
            </button>
          )}
        </Row>
      </Section>

      <Section title="Snapping">
        <Row label="Mode" hint={`Shift+G toggles. Hold ${mod} while dragging to flip it temporarily.`}>
          <Segmented
            testId="grid-mode"
            value={grid.mode}
            options={[
              { value: 'guide', label: 'Guide only' },
              { value: 'snap', label: 'Snap' },
            ]}
            onChange={(v) => commitGrid({ mode: v })}
          />
        </Row>
        <Row label="Increment">
          <Segmented<SnapDivision>
            testId="grid-division"
            value={grid.snapDivision}
            options={[
              { value: 1, label: 'Full' },
              { value: 2, label: '½' },
              { value: 4, label: '¼' },
            ]}
            onChange={(v) => commitGrid({ snapDivision: v })}
          />
        </Row>
        <p class="hint">Hold {mod} while dragging to flip snapping.</p>
      </Section>

      <Section title="Rooms">
        <Row label="Overlaps" hint="Flag: overlapping rooms are marked on the map. Block: edits that would make rooms overlap are refused.">
          <Segmented
            testId="overlap-policy"
            value={doc.settings.overlapPolicy}
            options={[
              { value: 'flag', label: 'Flag' },
              { value: 'block', label: 'Block' },
            ]}
            onChange={(v) => editor.dispatch(setOverlapPolicy(editor.doc, v))}
          />
        </Row>
        <Row label="Show room names">
          <Toggle
            testId="show-room-names"
            checked={doc.settings.showRoomNames}
            onChange={(v) => editor.dispatch(setShowRoomNames(editor.doc, v))}
          />
        </Row>
      </Section>

      <Section title="Doors">
        <Row label="On resize" hint="Where a door goes when its room is resized">
          <Segmented
            testId="door-resize"
            value={doc.settings.doorResize}
            options={[
              { value: 'stay', label: 'Stay put', hint: 'Doors stay where they are on the map, moving only when the wall end reaches them' },
              { value: 'scale', label: 'Keep proportion', hint: 'Doors keep the same place as a fraction of the wall' },
            ]}
            onChange={(v) => editor.dispatch(setDoorResize(editor.doc, v))}
          />
        </Row>
      </Section>

      <RequirementsSection editor={editor} />

      <Section title="Scale">
        <Row label="1 cell =" hint="Optional: how many game pixels one cell stands for. Leave empty for an abstract grid.">
          <NumberField
            testId="scale-px"
            value={doc.settings.scale.gamePixelsPerCell}
            min={1}
            max={100000}
            allowEmpty
            placeholder="not set"
            suffix="game px"
            onCommit={(v) => editor.dispatch(setScale(editor.doc, { gamePixelsPerCell: v }))}
          />
        </Row>
        <TilesPerCellField editor={editor} testId="scale-tiles" />
        <PlayerHeightField editor={editor} testId="scale-player" />
        <CameraSizeField editor={editor} testId="scale-camera" />
      </Section>

      <Section title="Screen frame">
        <Row label="Show">
          <Toggle
            testId="frame-visible"
            checked={frame.visible}
            onChange={(v) => editor.dispatch(setScreenFrame(editor.doc, sheetId, { visible: v }))}
          />
        </Row>
        <Row label="Size">
          <NumberField
            testId="frame-w"
            value={frame.widthCells}
            min={1}
            max={1000}
            onCommit={(v) => editor.dispatch(setScreenFrame(editor.doc, sheetId, { widthCells: v! }))}
          />
          <span class="times">×</span>
          <NumberField
            testId="frame-h"
            value={frame.heightCells}
            min={1}
            max={1000}
            suffix="cells"
            onCommit={(v) => editor.dispatch(setScreenFrame(editor.doc, sheetId, { heightCells: v! }))}
          />
        </Row>
        <Row label="" hint="Moves the frame to the middle of the current view">
          <button
            type="button"
            class="btn"
            disabled={!view}
            onClick={() => {
              if (!view) return;
              const c = view.info.camera;
              const canvas = view.canvas.getBoundingClientRect();
              const centre = { x: c.x + canvas.width / 2 / c.zoom, y: c.y + canvas.height / 2 / c.zoom };
              const pos = snapPoint(
                { x: centre.x - (frame.widthCells * cell) / 2, y: centre.y - (frame.heightCells * cell) / 2 },
                grid,
                false,
              );
              editor.dispatch(setScreenFrame(editor.doc, sheetId, pos));
            }}
          >
            Bring into view
          </button>
        </Row>
        <p class="hint">Drag the frame by its border or label.</p>
      </Section>

      <Section title="Map size">
        <Row label="Fixed size" hint="Off: the canvas is unbounded.">
          <Toggle
            testId="bounds-on"
            checked={sheet.mapBounds !== null}
            onChange={(on) =>
              editor.dispatch(
                setSheetProps(editor.doc, sheetId, {
                  mapBounds: on
                    ? { x: 0, y: 0, width: DEFAULT_MAP_CELLS.width * cell, height: DEFAULT_MAP_CELLS.height * cell }
                    : null,
                }),
              )
            }
          />
        </Row>
        {sheet.mapBounds && (
          <Row label="Size">
            <NumberField
              testId="bounds-w"
              value={round2(sheet.mapBounds.width / cell)}
              min={1}
              max={100000}
              onCommit={(v) =>
                editor.dispatch(setSheetProps(editor.doc, sheetId, { mapBounds: { ...sheet.mapBounds!, width: v! * cell } }))
              }
            />
            <span class="times">×</span>
            <NumberField
              testId="bounds-h"
              value={round2(sheet.mapBounds.height / cell)}
              min={1}
              max={100000}
              suffix="cells"
              onCommit={(v) =>
                editor.dispatch(setSheetProps(editor.doc, sheetId, { mapBounds: { ...sheet.mapBounds!, height: v! * cell } }))
              }
            />
          </Row>
        )}
      </Section>

    </aside>
  );
}
