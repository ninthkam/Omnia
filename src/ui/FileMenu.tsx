import { useEffect, useRef, useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import { exportLibrary, importLibrary } from '../editor/presets';
import type { ProjectSession } from '../editor/projectSession';
import { DEFAULT_KEYMAP, shortcutLabel, type ActionId } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import type { SnapshotInfo } from '../storage/store';
import { InlineName } from './InlineName';
import { Menu } from './Menu';
import { exportDialog } from './ExportDialog';
import { startScreen } from './StartScreen';
import { useSubscribe } from './useSubscribe';

const key = (a: ActionId) => shortcutLabel(DEFAULT_KEYMAP, a, IS_MAC);

/**
 * The project menu at the top of the left toolbar: the project's name
 * (double-click to rename), its file and whether it is saved, and New,
 * Open, Save, Save As, Export, Recover and the preset library files.
 */
export function FileMenu(props: { editor: Editor; session: ProjectSession }) {
  const { editor, session } = props;
  useSubscribe(editor);
  useSubscribe(session);
  useSubscribe(session.autosaver);
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [recover, setRecover] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const status = session.autosaver?.state === 'error' ? 'Could not autosave in this browser' : session.autosaver?.state === 'pending' ? 'Autosaving…' : 'Autosaved in this browser';

  return (
    <>
      <button
        ref={button}
        type="button"
        class={`tool file-button ${session.dirty ? 'dirty' : ''}`}
        data-testid="file-menu"
        aria-label="World menu"
        title={`${editor.doc.name}${session.dirty ? ' (unsaved changes)' : ''}`}
        onClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          setOpen(open ? null : { x: r.right + 6, y: r.top });
        }}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M4 6h16M4 12h16M4 18h16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
        {session.dirty && <span class="dirty-dot" data-testid="dirty-dot" />}
      </button>
      {open && (
        <Menu
          x={open.x}
          y={open.y}
          testId="file-menu-items"
          anchor={button.current}
          onClose={() => setOpen(null)}
          header={
            <div class="file-head">
              <div class="file-name" title="Double-click to rename the world">
                <InlineName
                  name={editor.doc.name}
                  editing={renaming}
                  testId="project-name"
                  onStart={() => setRenaming(true)}
                  onDone={(name) => {
                    setRenaming(false);
                    if (name) session.rename(name);
                  }}
                />
              </div>
              <div class="file-sub" data-testid="file-status">
                {session.fileName ? `${session.fileName}${session.dirty ? ' · unsaved changes' : ' · saved'}` : session.dirty ? 'Not saved to a file yet' : 'Not saved to a file'}
              </div>
              <div class="file-sub">{status}</div>
            </div>
          }
          items={[
            { label: 'Main menu', testId: 'file-main-menu', onClick: () => startScreen.show() },
            'separator',
            { label: 'New world', testId: 'file-new', onClick: () => void session.newProject() },
            { label: 'Load world…', shortcut: key('file.open'), testId: 'file-open', onClick: () => void session.open() },
            { label: 'Save', shortcut: key('file.save'), testId: 'file-save', onClick: () => void session.save() },
            { label: 'Save As…', shortcut: key('file.saveAs'), testId: 'file-save-as', onClick: () => void session.saveAs() },
            'separator',
            { label: 'Export image…', shortcut: key('file.export'), testId: 'file-export', disabled: editor.levelRoomId !== null, onClick: () => exportDialog.set(true) },
            'separator',
            { label: 'Recover…', testId: 'file-recover', onClick: () => setRecover(true) },
            'separator',
            { label: 'Import presets…', testId: 'file-import-presets', onClick: () => void importLibrary(editor) },
            { label: 'Export presets…', testId: 'file-export-presets', disabled: editor.doc.presets.length + editor.doc.levelPresets.length === 0, onClick: () => void exportLibrary(editor) },
          ]}
        />
      )}
      {recover && <RecoverDialog session={session} onClose={() => setRecover(false)} />}
    </>
  );
}

/**
 * Recovery snapshots, newest first. Restoring one is like opening a file;
 * the project as it is now is kept as a snapshot first.
 */
export function RecoverDialog(props: { session: ProjectSession; onClose: () => void; onRestored?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState<SnapshotInfo[] | null>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    void props.session.autosaver?.listSnapshots().then(setList, () => setList([]));
    return () => dialog.close();
  }, []);
  const when = (t: number) => new Date(t).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });

  return (
    <dialog
      ref={ref}
      class="recover"
      data-testid="recover"
      aria-labelledby="recover-title"
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) props.onClose();
      }}
    >
      <header>
        <h2 id="recover-title">Recover</h2>
        <button type="button" class="icon-btn" aria-label="Close" data-testid="recover-close" onClick={props.onClose}>
          ×
        </button>
      </header>
      <p class="recover-help">
        Snapshots are taken every 5 minutes while you edit, and before a world is replaced by New, Load, Sample or Recover. The last 20 are kept in this browser.
      </p>
      {list === null && <p class="recover-help">Loading…</p>}
      {list?.length === 0 && <p class="recover-help">No snapshots yet.</p>}
      <ul>
        {list?.map((s) => (
          <li key={s.id}>
            <div>
              <strong>{s.name}</strong>
              <span>
                {when(s.takenAt)} · {s.reason} · {s.sheets} {s.sheets === 1 ? 'sheet' : 'sheets'}, {s.rooms} {s.rooms === 1 ? 'room' : 'rooms'}
              </span>
            </div>
            <button
              type="button"
              data-testid="recover-restore"
              onClick={async () => {
                props.onClose();
                if (await props.session.recover(s.id)) props.onRestored?.();
              }}
            >
              Restore
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
