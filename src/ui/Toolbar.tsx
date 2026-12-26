import { useRef, useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import { Menu } from './Menu';
import type { PrefsStore } from '../editor/prefs';
import { DEFAULT_KEYMAP, shortcutLabel, type ActionId } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import type { CanvasView } from '../view/canvasView';
import { isTrace } from '../model/photos';
import { useSubscribe } from './useSubscribe';
import { FileMenu } from './FileMenu';
import type { ProjectSession } from '../editor/projectSession';

const key = (a: ActionId) => shortcutLabel(DEFAULT_KEYMAP, a, IS_MAC);

const TOOLS = [
  { id: 'select', label: 'Select', glyph: 'M5 3l14 8-6 1.5L10 19z', action: 'tool.select' },
  { id: 'room', label: 'Room', glyph: 'M4 6h16v12H4z', action: 'tool.room' },
  { id: 'door', label: 'Door', glyph: 'M4 4h10v16H4zM18 8v8', action: 'tool.door' },
  { id: 'icon', label: 'Icon', glyph: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z', action: 'tool.icon' },
  { id: 'text', label: 'Text', glyph: 'M5 5h14M12 5v14', action: 'tool.text' },
] as const;

const LEVEL_TOOLS = [
  { id: 'select', label: 'Select', glyph: TOOLS[0].glyph, action: 'tool.select' },
  { id: 'block', label: 'Ground', glyph: 'M4 10h16v10H4zM12 10v10M4 15h16', action: 'tool.block' },
  { id: 'slope', label: 'Slope', glyph: 'M4 19h16V6z', action: 'tool.slope' },
  { id: 'platform', label: 'Platform', glyph: 'M3 10h18M6 14v1M12 14v1M18 14v1', action: 'tool.platform' },
  { id: 'eraser', label: 'Eraser', glyph: 'M9 19l-5-5 9-9 7 7-7 7zM8.5 9.5l7 7M9 19h11', action: 'tool.eraser' },
  { id: 'item', label: 'Item', glyph: TOOLS[3].glyph, action: 'tool.item' },
  { id: 'figure', label: 'Player figure', glyph: 'M12 9a3 3 0 100-6 3 3 0 000 6zM12 9v6M7 13l5-3 5 3M8 21l4-6 4 6', action: 'tool.figure' },
  { id: 'moving', label: 'Moving things', glyph: 'M3 7h8M6 13h12M6 13l3-3M6 13l3 3M18 13l-3-3M18 13l-3 3M13 19h8', action: 'tool.moving' },
  { id: 'obstacle', label: 'Obstacles', glyph: 'M12 7.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM12 3v4.5M12 16.5V21M3 12h4.5M16.5 12H21M5.6 5.6l3.2 3.2M15.2 15.2l3.2 3.2M18.4 5.6l-3.2 3.2M8.8 15.2l-3.2 3.2', action: 'tool.obstacle' },
  { id: 'arc', label: 'Jump arc', glyph: 'M4 18C5 4 17 4 18.5 15M15 13l3.6 3.6L21 12', action: 'tool.arc' },
  { id: 'route', label: 'Route', glyph: 'M5 21a2 2 0 100-4 2 2 0 000 4zM7 19h8a4 4 0 000-8H9a4 4 0 010-8h9M15 0.5L18.5 3 15 6', action: 'tool.route' },
  { id: 'callout', label: 'Callout', glyph: 'M9 3h12v9H9zM9 12l-6 9M12 6.5h6M12 9h4', action: 'tool.callout' },
  { id: 'logic', label: 'Triggers and wires', glyph: 'M3 20h9M7.5 20L11 9M11.5 8.5a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4zM14 7c6 0 6 4 5.5 9M16.5 13.5l3 3 2.5-3.2', action: 'tool.logic' },
  { id: 'camera', label: 'Camera zones', glyph: 'M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4M7 9.5h6v5H7zM13 11.5l4-2v5l-4-2', action: 'tool.camera' },
] as const;

function Glyph(props: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path d={props.d} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" />
    </svg>
  );
}

export type HelpChoice = 'tour' | 'shortcuts' | 'whatsNew';

export function Toolbar(props: { editor: Editor; view: CanvasView | null; prefs: PrefsStore; session: ProjectSession; onHelp: (choice: HelpChoice) => void }) {
  const [help, setHelp] = useState<{ x: number; y: number } | null>(null);
  const helpButton = useRef<HTMLButtonElement>(null);
  const { editor, view, prefs } = props;
  useSubscribe(editor);
  useSubscribe(view);
  useSubscribe(prefs);
  const tethers = prefs.get().showTethers;
  const levels = prefs.get().showLevels;
  const markup = prefs.get().showMarkup;
  const photos = prefs.get().showPhotos;
  const minimap = prefs.get().minimap;
  const current = view?.toolId ?? 'select';
  // Map tools and map views are put away while a level is open.
  const onMap = editor.levelRoomId === null;
  return (
    <nav class="toolbar" aria-label="Tools">
      <FileMenu editor={editor} session={props.session} />
      <div class="toolbar-sep" />
      {(onMap ? TOOLS : LEVEL_TOOLS).map((t) => (
        <button
          type="button"
          class={`tool ${t.id === current ? 'on' : ''}`}
          data-testid={`tool-${t.id}`}
          aria-pressed={t.id === current}
          onClick={() => view?.setTool(t.id)}
          title={`${t.label} (${key(t.action)})`}
          aria-label={t.label}
        >
          <Glyph d={t.glyph} />
        </button>
      ))}
      <div class="spacer" />
      {!onMap && (
        <button
          type="button"
          class={`tool ${markup ? 'on' : ''}`}
          data-testid="markup-toggle"
          aria-pressed={markup}
          title={`${markup ? 'Hide' : 'Show'} markup, wires and zones (${key('view.markup')})`}
          onClick={() => view?.toggleMarkup()}
          aria-label="Show markup"
        >
          <Glyph d="M2 12c4-7 16-7 20 0-4 7-16 7-20 0zM12 15a3 3 0 100-6 3 3 0 000 6z" />
        </button>
      )}
      {!onMap && editor.levelContents.some(isTrace) && (
        <button
          type="button"
          class={`tool ${photos ? 'on' : ''}`}
          data-testid="photos-toggle"
          aria-pressed={photos}
          title={`${photos ? 'Hide' : 'Show'} trace photos (${key('view.photos')})`}
          onClick={() => view?.togglePhotos()}
          aria-label="Show trace photos"
        >
          <Glyph d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M15.5 10a1.5 1.5 0 100-3 1.5 1.5 0 000 3z" />
        </button>
      )}
      {onMap && (
        <button
          type="button"
          class={`tool ${tethers ? 'on' : ''}`}
          data-testid="tethers-toggle"
          aria-pressed={tethers}
          title={`${tethers ? 'Showing all tethers' : 'Showing tethers of the selection only'}: lines from locked doors and gates to the icons that give what they need (${key('view.tethers')})`}
          onClick={() => view?.toggleTethers()}
          aria-label="Show tethers"
        >
          <Glyph d="M5.5 18.5l2-2M10 14l2.5-2.5M15 9l1.5-1.5M18 4a2 2 0 110 4 2 2 0 010-4zM4 18.5h3v3H4z" />
        </button>
      )}
      {onMap && (
        <button
          type="button"
          class={`tool ${levels ? 'on' : ''}`}
          data-testid="levels-toggle"
          aria-pressed={levels}
          title={`${levels ? 'Hide' : 'Show'} the level inside each room (${key('view.levels')})`}
          onClick={() => view?.toggleLevels()}
          aria-label="Show levels"
        >
          <Glyph d="M3 5h18v14H3zM3 15h5l4-4h4v4h5" />
        </button>
      )}
      {onMap && (
        <button
          type="button"
          class={`tool ${minimap ? 'on' : ''}`}
          data-testid="minimap-toggle"
          aria-pressed={minimap}
          title={`${minimap ? 'Hide' : 'Show'} the minimap (${key('view.minimap')})`}
          onClick={() => view?.toggleMinimap()}
          aria-label="Show minimap"
        >
          <Glyph d="M3 5h18v14H3zM12 10h6v6h-6z" />
        </button>
      )}
      <button
        type="button"
        class="tool"
        data-testid="undo"
        disabled={!editor.canUndo}
        title={editor.undoLabel ? `Undo ${editor.undoLabel} (${key('edit.undo')})` : 'Nothing to undo'}
        onClick={() => {
          view?.cancelGesture();
          editor.undo();
        }}
        aria-label="Undo"
      >
        <Glyph d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-2" />
      </button>
      <button
        type="button"
        class="tool"
        data-testid="redo"
        disabled={!editor.canRedo}
        title={editor.redoLabel ? `Redo ${editor.redoLabel} (${key('edit.redo')})` : 'Nothing to redo'}
        onClick={() => {
          view?.cancelGesture();
          editor.redo();
        }}
        aria-label="Redo"
      >
        <Glyph d="M15 7l5 5-5 5M20 12H9a5 5 0 000 10h2" />
      </button>
      <button type="button" class="tool" title={`Fit ${onMap ? 'map' : 'level'} to window (${key('view.fit')})`} onClick={() => view?.fitToContent()} aria-label="Fit">
        <Glyph d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      </button>
      {onMap && (
        <button
          type="button"
          class="tool"
          data-testid="fit-selection"
          title={`Zoom to selection (${key('view.fitSelection')})`}
          onClick={() => view?.fitToSelection()}
          aria-label="Zoom to selection"
        >
          <Glyph d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 9h6v6H9z" />
        </button>
      )}
      <button
        ref={helpButton}
        type="button"
        class="tool"
        data-testid="help-open"
        title="Help: tour, shortcuts and what's new"
        aria-label="Help"
        onClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          setHelp(help ? null : { x: r.right + 6, y: r.bottom });
        }}
      >
        <Glyph d="M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01" />
      </button>
      {help && (
        <Menu
          x={help.x}
          y={help.y}
          above
          anchor={helpButton.current}
          testId="help-menu"
          onClose={() => setHelp(null)}
          items={[
            { label: 'Tour of Omnia', testId: 'help-tour', onClick: () => props.onHelp('tour') },
            { label: 'Keyboard shortcuts', testId: 'help-shortcuts', onClick: () => props.onHelp('shortcuts') },
            { label: "What's new", testId: 'whats-new-open', onClick: () => props.onHelp('whatsNew') },
          ]}
        />
      )}
    </nav>
  );
}
