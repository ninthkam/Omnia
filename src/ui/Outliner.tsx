import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { addRegion, createRegion, updateRegion } from '../commands/regions';
import { setRoomProps } from '../commands/rooms';
import type { Editor } from '../editor/editor';
import { buildOutliner, LOOSE, NO_REGION, OFF_WALL, OVERLAPS, UNSOURCED, type OutlinerRow } from '../editor/outliner';
import { IconGlyph } from './IconGlyph';
import { DEFAULT_KEYMAP, shortcutLabel } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import { nextPaletteColor, nextRegionName } from '../model/regions';
import { roomBounds, unionRects } from '../model/rooms';
import type { Rect } from '../model/types';
import { getTheme } from '../themes';
import type { CanvasView } from '../view/canvasView';
import { InlineName } from './InlineName';
import { useSubscribe } from './useSubscribe';

const ROW = 26;
const OVERSCAN = 8;
const DRAG_TYPE = 'application/x-omnia-rooms';

/**
 * The outliner: regions with their rooms, rooms with no region, and the
 * overlapping pairs, with search. Only the rows scrolled into view are built,
 * so it stays quick on maps with thousands of rooms.
 *
 * Click a room to select it (a grouped room is selected inside its group),
 * Shift-click for a run of rooms, Mod-click to add or remove one. Click a
 * region to show it in the inspector. Double-click a name to rename it. Drag
 * rooms onto a region (or "No region") to move them there.
 */
export function Outliner(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [openRooms, setOpenRooms] = useState<ReadonlySet<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(400);
  const listRef = useRef<HTMLDivElement>(null);

  const doc = editor.doc;
  const theme = getTheme(doc.settings.themeId);
  const sheetId = editor.activeSheetId;
  // Built from the committed document, so dragging on the map does not rebuild the list every frame.
  const { rows, matches } = useMemo(() => {
    const sheet = doc.sheets.find((s) => s.id === sheetId)!;
    return buildOutliner({
      sheet,
      overlaps: editor.index.overlapPairList(),
      closed,
      query,
      requirements: doc.requirements,
      openRooms,
      offWall: editor.index.offWallDoors().map((e) => e.door.id),
      unsourced: editor.index.unsourcedRequirements(),
    });
  }, [doc, sheetId, closed, openRooms, query]);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep a single selected room in view when it is picked on the map.
  const single = editor.selection.size === 1 ? (editor.selection.values().next().value as string) : null;
  useEffect(() => {
    const el = listRef.current;
    if (!el || !single) return;
    const i = rows.findIndex((r) => r.kind === 'room' && r.id === single);
    if (i < 0) return;
    if (i * ROW < el.scrollTop || (i + 1) * ROW > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, i * ROW - el.clientHeight / 2);
  }, [single, rows]);

  const toggleOpen = (id: string) => {
    const next = new Set(closed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setClosed(next);
  };

  const toggleRoomDoors = (id: string) => {
    const next = new Set(openRooms);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpenRooms(next);
  };

  const roomRows = rows.filter((r): r is Extract<OutlinerRow, { kind: 'room' }> => r.kind === 'room');

  const clickRoom = (id: string, e: MouseEvent) => {
    const index = editor.index;
    const room = index.room(id);
    if (!room) return;
    if (!index.isPickable(id)) {
      const layer = index.layer(room.layerId);
      editor.say(`"${room.name}" is on ${layer?.locked ? 'a locked' : 'a hidden'} layer`);
      editor.dispatch(null);
      return;
    }
    const mod = IS_MAC ? e.metaKey : e.ctrlKey;
    if (e.shiftKey && anchor) {
      const a = roomRows.findIndex((r) => r.id === anchor);
      const b = roomRows.findIndex((r) => r.id === id);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        editor.resetContext();
        editor.setSelection(roomRows.slice(lo, hi + 1).map((r) => r.id).filter((x) => index.isPickable(x)));
        return;
      }
    }
    setAnchor(id);
    if (mod) {
      editor.resetContext();
      const next = new Set(editor.selection);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      editor.setSelection(next);
      return;
    }
    // A grouped room is picked on its own, inside its group (as double-clicking it on the map does).
    if (room.groupId) editor.enterGroup(room.groupId, [id]);
    else {
      editor.resetContext();
      editor.setSelection([id]);
    }
  };

  const clickItem = (id: string, e: MouseEvent) => {
    if (!editor.index.isPickable(id)) {
      editor.say('That is on a hidden or locked layer');
      editor.dispatch(null);
      return;
    }
    const mod = IS_MAC ? e.metaKey : e.ctrlKey;
    editor.resetContext();
    if (mod || e.shiftKey) {
      const next = new Set(editor.selection);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      editor.setSelection(next);
    } else editor.setSelection([id]);
  };

  const zoomTo = (boxes: (Rect | null)[]) => {
    const r = unionRects(boxes.filter((b): b is Rect => b !== null));
    if (r) view?.fitToRect(r);
  };

  const dropRooms = (e: DragEvent, regionId: string | null) => {
    e.preventDefault();
    setDropOn(null);
    const ids = (e.dataTransfer?.getData(DRAG_TYPE) ?? '').split(',').filter(Boolean);
    if (ids.length) editor.dispatch(setRoomProps(editor.doc, sheetId, ids, { regionId }, 'Set region'));
  };
  const dropTarget = (key: string, regionId: string | null) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      setDropOn(key);
    },
    onDragLeave: () => setDropOn((k) => (k === key ? null : k)),
    onDrop: (e: DragEvent) => dropRooms(e, regionId),
  });

  const first = Math.max(0, Math.floor(scrollTop / ROW) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((scrollTop + height) / ROW) + OVERSCAN);
  const pad = (depth: number) => ({ paddingLeft: `${8 + depth * 14}px` });

  const renderRow = (row: OutlinerRow, i: number) => {
    const top = { top: `${i * ROW}px` };
    switch (row.kind) {
      case 'region': {
        const selected = editor.selectedRegionId === row.id;
        return (
          <div
            key={`g:${row.id}`}
            class={`ol-row ol-region ${selected ? 'on' : ''} ${dropOn === row.id ? 'drop' : ''}`}
            style={{ ...top, ...pad(row.depth) }}
            data-testid="region-row"
            data-name={row.name}
            onClick={() => editor.selectRegion(row.id)}
            {...dropTarget(row.id, row.id)}
          >
            <Chevron open={row.open} onClick={() => toggleOpen(row.id)} />
            <span class="dot" style={{ background: editor.index.regionColor(row.id, theme.room.color) }} />
            <InlineName
              name={row.name}
              editing={renaming === row.id}
              testId="region-row-name"
              onStart={() => setRenaming(row.id)}
              onDone={(name) => {
                setRenaming(null);
                if (name) editor.dispatch(updateRegion(editor.doc, sheetId, row.id, { name }));
              }}
            />
            <span class="muted count">{row.count || ''}</span>
            <ZoomButton
              title={`Zoom to ${row.name}`}
              onClick={() => zoomTo([editor.index.regionLayout().get(row.id)?.bounds ?? null])}
            />
          </div>
        );
      }
      case 'room': {
        const room = editor.index.room(row.id);
        const pickable = editor.index.isPickable(row.id);
        const layer = room ? editor.index.layer(room.layerId) : undefined;
        const selected = editor.selection.has(row.id);
        return (
          <div
            key={`r:${row.id}`}
            class={`ol-row ol-room ${selected ? 'on' : ''} ${pickable ? '' : 'dim'}`}
            style={{ ...top, ...pad(row.depth) }}
            data-testid="room-row"
            data-name={row.name}
            draggable={pickable && renaming !== row.id}
            onClick={(e) => clickRoom(row.id, e)}
            onDragStart={(e) => {
              const ids = selected ? [...editor.selection] : [row.id];
              e.dataTransfer?.setData(DRAG_TYPE, ids.join(','));
              if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
            }}
          >
            {row.doors + row.items > 0 && !query.trim() ? (
              <Chevron open={row.doorsOpen} onClick={() => toggleRoomDoors(row.id)} />
            ) : (
              <span class="chev-space" />
            )}
            <span class="swatch-sm" style={{ background: room ? editor.index.roomColor(room, theme.room.color) : theme.room.color }} />
            <InlineName
              name={row.name}
              editing={renaming === row.id}
              testId="room-row-name"
              onStart={() => setRenaming(row.id)}
              onDone={(name) => {
                setRenaming(null);
                if (name) editor.dispatch(setRoomProps(editor.doc, sheetId, [row.id], { name }, 'Rename room'));
              }}
            />
            {row.doors > 0 && (
              <span class="ol-flag ol-doors" title={`${row.doors} door${row.doors === 1 ? '' : 's'}`} data-testid="room-door-count">
                <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                  <path d="M2.5 11V1.5h7V11M1 11h10M7.5 6.5v.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
                </svg>
                {row.doors}
              </span>
            )}
            {row.items > 0 && (
              <span class="ol-flag ol-doors" title={`${row.items} icon${row.items === 1 ? '' : 's'} and note${row.items === 1 ? '' : 's'}`} data-testid="room-item-count">
                <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                  <path d="M6 1l1.4 3 3.3.4-2.4 2.3.6 3.3L6 8.4 3.1 10l.6-3.3L1.3 4.4l3.3-.4z" fill="currentColor" />
                </svg>
                {row.items}
              </span>
            )}
            {row.grouped && (
              <span class="ol-flag" title="In a group">
                ⧉
              </span>
            )}
            {!pickable && <span class="ol-flag" title={layer?.locked ? 'Locked layer' : 'Hidden layer'}>{layer?.locked ? '🔒' : '◌'}</span>}
            <span class="ol-tags">
              {row.tags.slice(0, 3).map((t) => (
                <button
                  type="button"
                  class="ol-tag"
                  title={`Show rooms tagged "${t}"`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setQuery(`#${t}`);
                  }}
                >
                  {t}
                </button>
              ))}
              {row.tags.length > 3 && <span class="muted">+{row.tags.length - 3}</span>}
            </span>
            <ZoomButton title={`Zoom to ${row.name}`} onClick={() => zoomTo([room ? roomBounds(room) : null])} />
          </div>
        );
      }
      case 'none':
        return (
          <div
            key="none"
            class={`ol-row ol-region ${dropOn === NO_REGION ? 'drop' : ''}`}
            style={{ ...top, ...pad(0) }}
            data-testid="no-region-row"
            onClick={() => toggleOpen(NO_REGION)}
            {...dropTarget(NO_REGION, null)}
          >
            <Chevron open={row.open} onClick={() => toggleOpen(NO_REGION)} />
            <span class="muted ol-italic">No region</span>
            <span class="muted count">{row.count || ''}</span>
          </div>
        );
      case 'door': {
        const selected = editor.selection.has(row.id);
        return (
          <div
            key={`d:${row.id}`}
            class={`ol-row ol-room ${selected ? 'on' : ''}`}
            style={{ ...top, ...pad(row.depth) }}
            data-testid="door-row"
            onClick={() => {
              if (!editor.index.isPickable(row.id)) {
                editor.say('That door is on a hidden or locked layer');
                editor.dispatch(null);
                return;
              }
              editor.resetContext();
              editor.setSelection([row.id]);
            }}
          >
            <span class="chev-space" />
            <span class="ol-door-mark" style={{ background: row.color ?? theme.door.color }} />
            <span class="inline-name">{row.label}</span>
            <span class="muted ol-door-to">{row.to}</span>
            <ZoomButton
              title="Zoom to door"
              onClick={() => {
                const e = editor.index.door(row.id);
                if (e) zoomTo([{ x: Math.min(e.seg.a.x, e.seg.b.x) - 64, y: Math.min(e.seg.a.y, e.seg.b.y) - 64, width: Math.abs(e.seg.b.x - e.seg.a.x) + 128, height: Math.abs(e.seg.b.y - e.seg.a.y) + 128 }]);
              }}
            />
          </div>
        );
      }
      case 'icon':
      case 'note': {
        const selected = editor.selection.has(row.id);
        return (
          <div
            key={`i:${row.id}`}
            class={`ol-row ol-room ${selected ? 'on' : ''}`}
            style={{ ...top, ...pad(row.depth) }}
            data-testid={row.kind === 'icon' ? 'icon-row' : 'note-row'}
            data-name={row.label}
            onClick={(e) => clickItem(row.id, e)}
          >
            <span class="chev-space" />
            {row.kind === 'icon' ? (
              <span class="ol-icon">
                <IconGlyph kind={row.iconKind} size={13} color={row.color ?? theme.icon.color} />
              </span>
            ) : (
              <span class={`ol-note-mark ${row.sticky ? 'sticky' : ''}`}>{row.sticky ? '' : 'T'}</span>
            )}
            <span class="inline-name">{row.label}</span>
            {row.kind === 'icon' && row.gives && (
              <span class="muted ol-door-to" title={`Gives ${row.gives}`}>
                <span class="ol-door-mark" style={{ background: row.givesColor ?? theme.door.color }} /> {row.gives}
              </span>
            )}
            <ZoomButton
              title="Zoom to it"
              onClick={() => {
                const b = editor.index.item(row.id)?.bounds;
                if (b) zoomTo([{ x: b.x - 96, y: b.y - 96, width: b.width + 192, height: b.height + 192 }]);
              }}
            />
          </div>
        );
      }
      case 'looseHead':
        return (
          <div key="loose" class="ol-row ol-region" style={{ ...top, ...pad(0) }} data-testid="loose-head" onClick={() => toggleOpen(LOOSE)}>
            <Chevron open={row.open} onClick={() => toggleOpen(LOOSE)} />
            <span class="muted ol-italic">Loose (in no room)</span>
            <span class="muted count">{row.count}</span>
          </div>
        );
      case 'unsourcedHead':
        return (
          <div key="uns" class="ol-row ol-head warn" style={{ ...top, ...pad(0) }} data-testid="unsourced-head" onClick={() => toggleOpen(UNSOURCED)}>
            <Chevron open={row.open} onClick={() => toggleOpen(UNSOURCED)} />
            <span>⚠ Keys and abilities with no source</span>
            <span class="count">{row.count}</span>
          </div>
        );
      case 'unsourced':
        return (
          <div
            key={`u:${row.id}`}
            class="ol-row ol-room"
            style={{ ...top, ...pad(1) }}
            data-testid="unsourced-row"
            title={`Select the doors that need ${row.name}`}
            onClick={() => {
              const ids = editor.activeSheet.doors.filter((d) => d.requirementId === row.id && editor.index.isPickable(d.id)).map((d) => d.id);
              editor.resetContext();
              editor.setSelection(ids);
            }}
          >
            <span class="chev-space" />
            <span class="ol-door-mark" style={{ background: row.color }} />
            <span class="inline-name">{row.name}</span>
            <span class="muted ol-door-to">
              {row.doors} door{row.doors === 1 ? '' : 's'}
            </span>
          </div>
        );
      case 'offWallHead':
        return (
          <div key="owh" class="ol-row ol-head warn" style={{ ...top, ...pad(0) }} data-testid="offwall-head" onClick={() => toggleOpen(OFF_WALL)}>
            <Chevron open={row.open} onClick={() => toggleOpen(OFF_WALL)} />
            <span>⚠ Doors off their wall</span>
            <span class="count">{row.count}</span>
          </div>
        );
      case 'overlapsHead':
        return (
          <div key="ovh" class="ol-row ol-head warn" style={{ ...top, ...pad(0) }} data-testid="overlaps-head" onClick={() => toggleOpen(OVERLAPS)}>
            <Chevron open={row.open} onClick={() => toggleOpen(OVERLAPS)} />
            <span>⚠ Overlaps</span>
            <span class="count">{row.count}</span>
          </div>
        );
      case 'overlap':
        return (
          <div
            key={`o:${row.a}:${row.b}`}
            class="ol-row ol-room"
            style={{ ...top, ...pad(1) }}
            data-testid="overlap-row"
            title="Select both rooms and zoom to them"
            onClick={() => {
              const ids = [row.a, row.b].filter((id) => editor.index.isPickable(id));
              editor.resetContext();
              editor.setSelection(ids);
              zoomTo([row.a, row.b].map((id) => editor.index.rooms.boundsOf(id) ?? null));
            }}
          >
            <span class="chev-space" />
            <span class="ol-pair">
              {row.aName} <span class="muted">×</span> {row.bName}
            </span>
          </div>
        );
    }
  };

  const searchKey = shortcutLabel(DEFAULT_KEYMAP, 'outliner.search', IS_MAC);
  const sheet = editor.activeSheet;

  return (
    <section class="outliner" aria-label="Outliner">
      <header class="panel-head">
        <h2>Outliner</h2>
        <button
          type="button"
          class="icon-btn"
          data-testid="region-add"
          title="New region"
          onClick={() => {
            const region = createRegion(nextRegionName(sheet.regions), nextPaletteColor(sheet.regions, theme.regionPalette));
            if (editor.dispatch(addRegion(editor.doc, sheetId, region))) editor.selectRegion(region.id);
          }}
        >
          +
        </button>
      </header>
      <div class="ol-search">
        <input
          type="search"
          class="text-field"
          data-testid="outliner-search"
          placeholder={`Search rooms, doors, icons, text (${searchKey})`}
          value={query}
          onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setQuery('');
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
        />
      </div>
      {query.trim() && (
        <div class="ol-matches">
          <span class="muted" data-testid="outliner-match-count">
            {matches.length} match{matches.length === 1 ? '' : 'es'}
          </span>
          <button
            type="button"
            class="link"
            data-testid="outliner-select-matches"
            disabled={matches.length === 0}
            onClick={() => {
              editor.resetContext();
              editor.setSelection(matches.filter((id) => editor.index.isPickable(id)));
            }}
          >
            Select all
          </button>
        </div>
      )}
      <div class="ol-list" ref={listRef} data-testid="outliner-list" onScroll={(e) => setScrollTop((e.currentTarget as HTMLDivElement).scrollTop)}>
        {rows.length === 0 && (
          <p class="hint pad">{query.trim() ? 'Nothing matches.' : 'No rooms yet. Draw one with the Room tool (R).'}</p>
        )}
        <div class="ol-inner" style={{ height: `${rows.length * ROW}px` }}>
          {rows.slice(first, last).map((row, k) => renderRow(row, first + k))}
        </div>
      </div>
    </section>
  );
}

function Chevron(props: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      class={`chev ${props.open ? 'open' : ''}`}
      aria-label={props.open ? 'Close' : 'Open'}
      aria-expanded={props.open}
      onClick={(e) => {
        e.stopPropagation();
        props.onClick();
      }}
    >
      ▸
    </button>
  );
}

function ZoomButton(props: { title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      class="ol-zoom"
      title={props.title}
      aria-label={props.title}
      onClick={(e) => {
        e.stopPropagation();
        props.onClick();
      }}
    >
      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
        <path d="M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
  );
}
