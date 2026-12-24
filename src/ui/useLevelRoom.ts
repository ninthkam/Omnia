import { useEffect, useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';

/** The room whose level is open, or null. Re-renders only when that changes, not on every edit. */
export function useLevelRoom(editor: Editor): string | null {
  const [id, setId] = useState(editor.levelRoomId);
  useEffect(() => {
    setId(editor.levelRoomId);
    return editor.subscribe(() => setId(editor.levelRoomId));
  }, [editor]);
  return id;
}
