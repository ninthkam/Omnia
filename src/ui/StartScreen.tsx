import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import type { ProjectSession } from '../editor/projectSession';
import { DEFAULT_KEYMAP, shortcutLabel } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import { sheetThumbnail } from '../render/thumbnail';
import { createSampleLevel } from '../samples/sampleLevel';
import { createSampleWorld } from '../samples/sampleWorld';
import { getTheme } from '../themes';
import { RecoverDialog } from './FileMenu';
import { LOGO_HEIGHT, LOGO_LETTERS, LOGO_O_L, LOGO_O_SQUARE, LOGO_WIDTH } from './logo';
import { SettingsDialog } from './SettingsDialog';
import type { HelpChoice } from './Toolbar';
import { useSubscribe } from './useSubscribe';

/** How long the splash plays before it becomes the menu, in ms. */
export const SPLASH_MS = 2100;
const LEAVE_MS = 420;

/** Whether the start screen is up, and whether it opens with the splash (only when Omnia starts). */
class StartScreenState {
  private _open = false;
  private _intro = false;
  private _fromMap = false;
  private listeners = new Set<() => void>();
  get open(): boolean {
    return this._open;
  }
  get intro(): boolean {
    return this._intro;
  }
  /** Opened from the map (World menu → Main menu) rather than when Omnia started. */
  get fromMap(): boolean {
    return this._fromMap;
  }
  /** Omnia starting: the splash (if `intro`), then the menu. */
  start(intro: boolean): void {
    this._open = true;
    this._intro = intro;
    this._fromMap = false;
    this.emit();
  }
  /** World menu → Main menu: straight to the menu. */
  show(): void {
    this._open = true;
    this._intro = false;
    this._fromMap = true;
    this.emit();
  }
  hide(): void {
    this._open = false;
    this._intro = false;
    this.emit();
  }
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  private emit(): void {
    for (const l of this.listeners) l();
  }
}
export const startScreen = new StartScreenState();

interface Item {
  id: 'continue' | 'new' | 'load' | 'sample' | 'sampleLevel' | 'recover' | 'tour' | 'shortcuts' | 'settings';
  label: string;
  shortcut?: string;
  about: string;
  /** A line between this item and the one before. */
  gap?: boolean;
}

type Phase = 'intro' | 'menu' | 'leaving';

/**
 * The start screen: the splash (when Omnia starts) flows into the menu. The
 * logo glides up into the menu's header and the items slide in beneath it,
 * over the same drifting glow. Choosing a world fades it out to the map.
 */
export function StartScreen(props: { editor: Editor; session: ProjectSession; prefs: PrefsStore; lastEdited: number | null; onHelp: (c: HelpChoice) => void; onEnter: () => void }) {
  useSubscribe(startScreen);
  if (!startScreen.open) return null;
  return <StartScreenBody {...props} intro={startScreen.intro} fromMap={startScreen.fromMap} />;
}

function StartScreenBody(props: {
  editor: Editor;
  session: ProjectSession;
  prefs: PrefsStore;
  lastEdited: number | null;
  intro: boolean;
  fromMap: boolean;
  onHelp: (c: HelpChoice) => void;
  onEnter: () => void;
}) {
  const { editor, session, prefs } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>(props.intro ? 'intro' : 'menu');
  const [focus, setFocus] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'recover' | 'settings' | null>(null);

  const doc = editor.doc;
  const rooms = doc.sheets.reduce((n, s) => n + s.rooms.length, 0);
  const hasWorld = doc.sheets.some((s) => s.rooms.length || s.icons.length || s.notes.length);
  const items: Item[] = [
    // Continue is there whenever there is a world to go back to, or the menu was opened from the map.
    ...(hasWorld || props.fromMap ? [{ id: 'continue', label: 'Continue', about: '' } as Item] : []),
    { id: 'new', label: 'New world', about: 'Start a blank world. The one open now is kept in Recover.' },
    { id: 'load', label: 'Load world…', shortcut: shortcutLabel(DEFAULT_KEYMAP, 'file.open', IS_MAC), about: 'Open a world saved as a .omnia.json file.' },
    { id: 'sample', label: 'Sample world', about: 'Explore Lantern Hollow: 27 rooms over two sheets, with every kind of door. The first sheet can be walked through: click Lantern Gate, press Return to open its level and again to play, and find the keys and abilities that open the way. The world open now is kept in Recover.' },
    { id: 'sampleLevel', label: 'Sample level', about: 'Play a finished level: a course from easy to hard that uses every kind of piece, with a character who can do everything. Press Return to play. The world open now is kept in Recover.' },
    { id: 'recover', label: 'Recover…', about: 'Bring back an earlier version: snapshots are taken every 5 minutes while you edit, and before a world is replaced.' },
    { id: 'tour', label: 'Tour of Omnia', about: 'Every feature, in a few minutes.', gap: true },
    { id: 'shortcuts', label: 'Keyboard shortcuts', about: 'All the shortcuts in one table.' },
    { id: 'settings', label: 'Settings', about: 'Input, map view and start-up preferences for this computer.' },
  ];
  const current = items[Math.min(focus, items.length - 1)]!;

  const thumb = useMemo(() => {
    if (!hasWorld) return '';
    const sheet = editor.activeSheet.rooms.length ? editor.activeSheet : (doc.sheets.find((s) => s.rooms.length) ?? editor.activeSheet);
    try {
      return sheetThumbnail(sheet, doc.requirements, getTheme(doc.settings.themeId), 340, 190);
    } catch {
      return '';
    }
  }, [doc]);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  // The splash: it becomes the menu by itself, or at once on a click or key (which go no further).
  useEffect(() => {
    if (phase !== 'intro') return;
    const toMenu = () => setPhase((p) => (p === 'intro' ? 'menu' : p));
    const skip = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      toMenu();
    };
    const timer = setTimeout(toMenu, SPLASH_MS);
    window.addEventListener('keydown', skip, true);
    window.addEventListener('pointerdown', skip, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', skip, true);
      window.removeEventListener('pointerdown', skip, true);
    };
  }, [phase]);

  // The first item has the keyboard once the menu is up, so Enter continues.
  useEffect(() => {
    if (phase === 'menu') menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [phase]);

  const enter = () => {
    setPhase('leaving');
    setTimeout(() => {
      startScreen.hide();
      props.onEnter();
    }, LEAVE_MS);
  };

  const run = async (item: Item) => {
    if (busy || phase !== 'menu') return;
    setMessage(null);
    switch (item.id) {
      case 'continue':
        return enter();
      case 'tour':
      case 'shortcuts':
        return props.onHelp(item.id);
      case 'settings':
      case 'recover':
        return setDialog(item.id);
    }
    setBusy(true);
    try {
      if (item.id === 'new') {
        await session.newProject();
        enter();
      } else if (item.id === 'sample') {
        await session.openWorld(createSampleWorld(), 'Before opening the sample world', 'Opened the sample world (the world before it is in Recover)');
        enter();
      } else if (item.id === 'sampleLevel') {
        const doc = createSampleLevel();
        await session.openWorld(doc, 'Before opening the sample level', 'Opened the sample level (the world before it is in Recover). Press Return to play');
        editor.openLevel(doc.sheets[0]!.rooms[0]!.id);
        enter();
      } else if (item.id === 'load') {
        const before = editor.notice;
        if (await session.open()) enter();
        // A file that could not be read says why; cancelling the picker says nothing.
        else if (editor.notice && editor.notice !== before) setMessage(editor.notice);
      }
    } finally {
      setBusy(false);
    }
  };

  const move = (e: KeyboardEvent) => {
    const buttons = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }
  };

  const pad = 14;
  const edited = props.lastEdited ? relativeTime(props.lastEdited) : null;
  return (
    <dialog
      ref={ref}
      class={`start ${phase} ${props.intro ? '' : 'no-intro'}`}
      data-testid="start"
      aria-label="Omnia start menu"
      onCancel={(e) => {
        e.preventDefault();
        // Esc goes back to the world that is open, if there is one.
        if (phase === 'menu' && items[0]!.id === 'continue' && !dialog) enter();
      }}
      onClose={() => {
        // Chrome may close a modal on Esc without asking first: treat that as Esc.
        if (phase === 'leaving') return;
        if (items[0]!.id === 'continue') {
          startScreen.hide();
          props.onEnter();
        } else ref.current?.showModal();
      }}
    >
      <div class="splash-glow a" />
      <div class="splash-glow b" />
      <div class="splash-grid" />
      <div class="start-logo" data-testid="splash">
        <svg class="splash-logo" viewBox={`${-pad} ${-pad} ${LOGO_WIDTH + pad * 2} ${LOGO_HEIGHT + pad * 2}`} role="img" aria-label="Omnia">
          <defs>
            <linearGradient id="splash-sheen" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stop-color="#fff" stop-opacity="0" />
              <stop offset="0.5" stop-color="#fff" stop-opacity="0.85" />
              <stop offset="1" stop-color="#fff" stop-opacity="0" />
            </linearGradient>
            <clipPath id="splash-clip">
              <path d={LOGO_O_L} />
              <path d={LOGO_O_SQUARE} />
              {LOGO_LETTERS.map((l) => (
                <path d={l.d} clip-rule="evenodd" />
              ))}
            </clipPath>
          </defs>
          <path class="room r1" d={LOGO_O_L} pathLength={1} />
          <path class="room r2" d={LOGO_O_SQUARE} pathLength={1} />
          {LOGO_LETTERS.map((l, i) => (
            <path class="letter" d={l.d} fill-rule="evenodd" style={{ animationDelay: `${520 + i * 70}ms` }} />
          ))}
          <g clip-path="url(#splash-clip)">
            <rect class="sheen" x={-160} y={-20} width={140} height={LOGO_HEIGHT + 40} fill="url(#splash-sheen)" />
          </g>
        </svg>
        <div class="splash-tag">A sketchpad for game worlds</div>
      </div>

      {phase !== 'intro' && (
        <div class="start-menu">
          <div class="start-items" ref={menuRef} role="menu" aria-label="Start" onKeyDown={move} data-testid="start-menu">
            {items.map((item, i) => (
              <>
                {item.gap && <div class="start-gap" />}
                <button
                  type="button"
                  role="menuitem"
                  class={`start-item ${item.id === 'continue' ? 'primary' : ''} ${i === focus ? 'on' : ''}`}
                  data-testid={`start-${item.id}`}
                  style={{ animationDelay: `${160 + i * 45}ms` }}
                  disabled={busy}
                  onFocus={() => setFocus(i)}
                  onMouseEnter={() => setFocus(i)}
                  onClick={() => void run(item)}
                >
                  <span>{item.label}</span>
                  {item.id === 'continue' && <span class="start-item-sub">{doc.name}</span>}
                  {item.shortcut && <kbd>{item.shortcut}</kbd>}
                </button>
              </>
            ))}
            {message && (
              <p class="start-message" data-testid="start-message">
                {message}
              </p>
            )}
          </div>
          <aside class="start-card" data-testid="start-card" aria-live="polite">
            {current.id === 'continue' ? (
              <>
                <div class="start-thumb">{thumb ? <img src={thumb} alt={`A picture of ${doc.name}`} /> : null}</div>
                <h2>{doc.name}</h2>
                <p class="muted">
                  {doc.sheets.length} {doc.sheets.length === 1 ? 'sheet' : 'sheets'} · {rooms} {rooms === 1 ? 'room' : 'rooms'}
                  {session.fileName ? ` · ${session.fileName}` : ''}
                </p>
                {edited && <p class="muted">Edited {edited}</p>}
                <p class="start-hint">
                  Press <kbd>Enter</kbd> to carry on where you left off.
                </p>
              </>
            ) : (
              <>
                <h2>{current.label.replace('…', '')}</h2>
                <p>{current.about}</p>
              </>
            )}
          </aside>
        </div>
      )}
      {phase !== 'intro' && <div class="start-foot">Omnia v3.1</div>}

      {dialog === 'settings' && <SettingsDialog prefs={prefs} onClose={() => setDialog(null)} />}
      {dialog === 'recover' && <RecoverDialog session={session} onClose={() => setDialog(null)} onRestored={enter} />}
    </dialog>
  );
}

/** "5 minutes ago", "yesterday"... */
function relativeTime(t: number): string {
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  const s = (t - Date.now()) / 1000;
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, 'second'],
    [3600, 'minute'],
    [86400, 'hour'],
    [604800, 'day'],
    [2629800, 'week'],
    [31557600, 'month'],
  ];
  if (Math.abs(s) < 45) return 'just now';
  for (let i = 0; i < steps.length; i++) {
    const [limit, unit] = steps[i]!;
    if (Math.abs(s) < limit) {
      const size = i === 0 ? 1 : steps[i - 1]![0];
      return rtf.format(Math.round(s / size), unit);
    }
  }
  return rtf.format(Math.round(s / 31557600), 'year');
}
