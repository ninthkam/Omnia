import type { Page } from '@playwright/test';

/**
 * Helpers for the "What's new" pictures (public/whats-new/), made by
 * `npm run shots`. Each scene is built straight into the document (in
 * cells), then the camera is placed and part of the window is captured.
 */

export interface SceneRoom {
  name: string;
  parts: [number, number, number, number][];
  region?: string;
  group?: string;
  color?: string;
  tags?: string[];
  notes?: string;
  /** Layer name (default "Rooms"). */
  layer?: string;
}
export interface Scene {
  /** Extra layers, added on top of the default ones. */
  layers?: { name: string; opacity?: number; visible?: boolean; locked?: boolean }[];
  regions?: { name: string; color: string | null; parent?: string }[];
  groups?: string[];
  rooms: SceneRoom[];
}

export const W = 640;
export const H = 360;

/** Loads a scene; returns room ids by name and region ids by name. */
export async function load(page: Page, scene: Scene): Promise<{ rooms: Record<string, string>; regions: Record<string, string> }> {
  return page.evaluate((scene) => {
    const o = (window as any).__omnia;
    const cell = 32;
    const id = () => crypto.randomUUID();
    const doc = o.editor.doc;
    const sheet = doc.sheets[0];
    const layers = [
      ...sheet.layers,
      ...(scene.layers ?? []).map((l) => ({ id: id(), name: l.name, visible: l.visible ?? true, locked: l.locked ?? false, opacity: l.opacity ?? 1 })),
    ];
    const layerOf = (name = 'Rooms') => layers.find((l: any) => l.name === name).id;
    const regionIds: Record<string, string> = {};
    for (const r of scene.regions ?? []) regionIds[r.name] = id();
    const groupIds: Record<string, string> = {};
    for (const g of scene.groups ?? []) groupIds[g] = id();
    const roomIds: Record<string, string> = {};
    const rooms = scene.rooms.map((r) => {
      roomIds[r.name] = id();
      return {
        id: roomIds[r.name],
        name: r.name,
        layerId: layerOf(r.layer),
        regionId: r.region ? regionIds[r.region] : null,
        groupId: r.group ? groupIds[r.group] : null,
        color: r.color ?? null,
        tags: r.tags ?? [],
        notes: r.notes ?? '',
        parts: r.parts.map(([x, y, w, h]) => ({ id: id(), type: 'rect', x: x * cell, y: y * cell, width: w * cell, height: h * cell })),
      };
    });
    const regions = (scene.regions ?? []).map((r) => ({
      id: regionIds[r.name],
      name: r.name,
      parentId: r.parent ? regionIds[r.parent] : null,
      color: r.color,
    }));
    const groups = (scene.groups ?? []).map((g) => ({ id: groupIds[g], name: g }));
    // Scenes sit away from the origin so the screen frame stays out of the picture.
    o.editor.replaceDocument({ ...doc, sheets: [{ ...sheet, screenFrame: { ...sheet.screenFrame, x: -4000, y: -4000 }, layers, rooms, regions, groups }] });
    return { rooms: roomIds, regions: regionIds };
  }, scene);
}

/** Puts map cell (cx, cy) at page point (px, py) with the given zoom. */
export async function place(page: Page, cx: number, cy: number, px: number, py: number, zoom: number): Promise<void> {
  await page.evaluate(
    ([cx, cy, px, py, zoom]) => {
      const v = (window as any).__omnia.view;
      const r = v.canvas.getBoundingClientRect();
      v.setCamera({ x: cx * 32 - (px - r.left) / zoom, y: cy * 32 - (py - r.top) / zoom, zoom });
    },
    [cx, cy, px, py, zoom],
  );
}

export async function canvasBox(page: Page) {
  return page.getByTestId('canvas').boundingBox().then((b) => b!);
}

/** Captures part of the window into `dir/name.png`. Pass `keepPointer` to capture mid-drag. */
export async function shot(page: Page, dir: string, name: string, clip: { x: number; y: number; width: number; height: number }, keepPointer = false): Promise<void> {
  if (!keepPointer) await page.mouse.move(1, 1);
  // Let a couple of frames draw.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: `${dir}/${name}.png`, clip });
}

export const select = (page: Page, ids: string[]) => page.evaluate((ids) => (window as any).__omnia.editor.setSelection(ids), ids);

