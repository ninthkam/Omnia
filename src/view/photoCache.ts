import type { Picture } from '../model/types';
import type { Photo } from '../render/photos';

/**
 * The world's pictures, ready to draw. Each is opened the first time it is
 * needed, which takes a moment, so `ready` is called when it can be drawn.
 */
export class PhotoCache {
  private byId: { list: readonly Picture[]; map: Map<string, Picture> } | null = null;
  private opened = new WeakMap<Picture, Photo>();

  constructor(private ready: () => void) {}

  get(pictures: readonly Picture[], id: string): Photo {
    if (this.byId?.list !== pictures) this.byId = { list: pictures, map: new Map(pictures.map((p) => [p.id, p])) };
    const picture = this.byId.map.get(id);
    if (!picture) return 'missing';
    const known = this.opened.get(picture);
    if (known) return known;
    this.opened.set(picture, 'loading');
    void this.open(picture);
    return 'loading';
  }

  private async open(picture: Picture): Promise<void> {
    let photo: Photo = 'missing';
    try {
      // Only pictures kept in the file: a link to somewhere else is never followed.
      if (picture.data.startsWith('data:image/')) photo = await createImageBitmap(await (await fetch(picture.data)).blob());
    } catch {
      // Shown as missing.
    }
    this.opened.set(picture, photo);
    this.ready();
  }
}
