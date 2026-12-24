import { addElements } from '../commands/levels';
import { withPictures } from '../commands/photos';
import { newId } from '../model/ids';
import { levelOrigin } from '../model/levels';
import { DEFAULT_OPACITY, MAX_PHOTO_SIDE, photoBox } from '../model/photos';
import { roomBounds } from '../model/rooms';
import type { Picture, TraceElement, Vec } from '../model/types';
import type { Editor } from './editor';

/** Bringing photos of sketches into the open level. */

export function isPhotoFile(f: File): boolean {
  return f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name);
}

/**
 * Reads a picture file, shrunk so its longer side is at most MAX_PHOTO_SIDE.
 * It is drawn again rather than kept as it was, which also leaves out what a
 * camera adds to a file, such as where it was taken.
 */
export async function readPhoto(file: File): Promise<Picture> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`Chrome can’t open ${file.name || 'that picture'}. Save it as a JPEG or PNG first`);
  }
  const k = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
  if (!blob) throw new Error('That picture could not be read');
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error('That picture could not be read'));
    r.readAsDataURL(blob);
  });
  return { id: newId(), name: file.name.replace(/\.[^.]+$/, '') || 'Photo', width: canvas.width, height: canvas.height, data };
}

/** Puts a picture in the open level, in the middle of the room or round a point on the map, and selects it so it can be lined up. */
export function addPhoto(editor: Editor, picture: Picture, at: Vec | null = null): boolean {
  const room = editor.levelRoomId === null ? undefined : editor.index.room(editor.levelRoomId);
  const box = room && roomBounds(room);
  if (!room || !box) return false;
  // The same photo again is not stored twice.
  const known = editor.doc.pictures.find((p) => p.data === picture.data) ?? picture;
  const o = levelOrigin(room);
  const local = { ...box, x: box.x - o.x, y: box.y - o.y };
  const trace: TraceElement = {
    id: newId(),
    type: 'trace',
    pictureId: known.id,
    ...photoBox(known, local, at ? { x: at.x - o.x, y: at.y - o.y } : undefined),
    turns: 0,
    opacity: DEFAULT_OPACITY,
    front: false,
  };
  const done = editor.dispatch(withPictures(editor.doc, [known], 'Add photo', (doc) => addElements(doc, editor.activeSheetId, room.id, [trace], 'Add photo')));
  if (done) editor.setElementSelection([trace.id]);
  return done;
}

/** Reads picture files and adds them to the open level, one undo step each. */
export async function addPhotoFiles(editor: Editor, files: readonly File[], at: Vec | null = null): Promise<void> {
  const say = (text: string) => {
    editor.say(text);
    editor.dispatch(null);
  };
  const photos = files.filter(isPhotoFile);
  if (photos.length === 0) return say('Only pictures can be added to a level');
  const roomId = editor.levelRoomId;
  const { generation } = editor;
  if (roomId === null) return say('Open a level first: photos to draw over go inside a level');
  for (const file of photos) {
    try {
      const picture = await readPhoto(file);
      // The level may have been closed, or another world opened, while it was read.
      if (editor.levelRoomId !== roomId || editor.generation !== generation) return;
      addPhoto(editor, picture, at);
    } catch (e) {
      say((e as Error).message);
    }
  }
}
