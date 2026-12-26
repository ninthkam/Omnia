import type { Page } from '@playwright/test';

/**
 * Helpers for the "What's new" pictures (public/whats-new/), made by
 * `npm run shots`. Each scene is built straight into the document (in
 * cells), then the camera is placed and part of the window is captured.
 */

export type SceneSurface = 'kill' | 'water' | 'breakable' | 'crumbling' | 'bumper' | 'climbable';

export interface SceneRoom {
  name: string;
  parts: [number, number, number, number][];
  region?: string;
  group?: string;
  color?: string;
  tags?: string[];
  notes?: string;
  /** Its level, in tiles (4 to a cell) from the room's top-left corner. */
  terrain?: {
    /** Each block is a list of boxes. */
    blocks?: [number, number, number, number][][];
    slopes?: [number, number, number, number, 'sw' | 'se' | 'nw' | 'ne'][];
    platforms?: [number, number, number, SceneSurface?][];
    /** Rings of points; a third value of 1 makes a point rounded. */
    shapes?: ([number, number] | [number, number, 1])[][];
    /** Boxes of special ground; water can have a current. */
    surfaces?: [SceneSurface, number, number, number, number, ('n' | 'e' | 's' | 'w')?, number?][];
    /** Special ground as rings of points. */
    surfaceShapes?: [SceneSurface, ([number, number] | [number, number, 1])[]][];
    /** Items by their centre; the last value names the requirement they give (or, for a lock, ask for). */
    items?: [kind: string, x: number, y: number, label?: string, requirement?: string][];
    /** Movers and balls by the middles of their stops, a trap door by its left end, a launch pad by its foot and how far its arrow goes from there. */
    moving?: (
      | { mover: [number, number][]; size?: [number, number]; loop?: boolean; speed?: number }
      | { roller: [number, number][]; size?: number; speed?: number }
      | { trapDoor: [number, number, number]; hinge?: 'left' | 'right' }
      | { launchPad: [number, number]; aim: [number, number]; width?: number }
    )[];
    /** Jumps by take-off, top and landing. */
    arcs?: [from: [number, number], top: [number, number], to: [number, number]][];
    /** Routes; a beat is its place along the route (1.5 is half way from point 1 to point 2) and what happens there. */
    routes?: { kind?: 'intended' | 'secret' | 'return'; name?: string; points: ([number, number] | [number, number, 1])[]; beats?: [number, string?][] }[];
    /** Callouts by the spot, where the text goes, and the text. */
    callouts?: [x: number, y: number, tx: number, ty: number, text: string, idea?: boolean][];
    /** Player figures by their feet. */
    figures?: [number, number][];
    /** Mines by their middle, patrol drones by the middles of their stops, crushers, chase drones and turrets by their middle, and wind by its box. */
    mines?: [x: number, y: number, toggle?: boolean][];
    drones?: { path: [number, number][]; loop?: boolean; speed?: number }[];
    crushers?: [x: number, y: number, way: 'n' | 'e' | 's' | 'w', range?: number][];
    chasers?: [x: number, y: number][];
    turrets?: [x: number, y: number][];
    wind?: [x: number, y: number, w: number, h: number, way: 'n' | 'e' | 's' | 'w', speed?: number][];
    /** Triggers by the top-left corner of their box; a size is only needed for an area. */
    triggers?: [kind: 'lever' | 'plate' | 'area', x: number, y: number, w?: number, h?: number][];
    /** Camera zones by their box. */
    zones?: [kind: 'follow' | 'fixed', x: number, y: number, w: number, h: number, name?: string][];
    /** Wires between the nth of a type: 'trigger:0', 'mover:1', 'item:0', or 'door:0' and 'icon:0' of the scene. */
    wires?: [from: string, to: string, text?: string][];
  };
  /** Layer name (default "Rooms"). */
  layer?: string;
}
export interface SceneDoor {
  room: string;
  /** Part index in the room (default 0). */
  part?: number;
  side: 'n' | 'e' | 's' | 'w';
  /** Cells from the start of the side. */
  offset: number;
  width?: number;
  type?: 'open' | 'locked' | 'breakable' | 'oneWay' | 'secret' | 'gate';
  requirement?: string;
  direction?: 'out' | 'in';
}
export interface SceneIcon {
  kind: string;
  /** Centre, in cells. */
  at: [number, number];
  /** In cells (default 1). */
  size?: number;
  label?: string;
  /** Name of the requirement it gives. */
  gives?: string;
  color?: string;
}
export interface SceneNote {
  kind?: 'label' | 'sticky';
  /** Top-left corner, in cells. */
  at: [number, number];
  text: string;
  /** Text size in cells (default 0.5 for labels, 0.4 for sticky notes). */
  size?: number;
  /** Sticky note size in cells (default 5 × 3). */
  w?: number;
  h?: number;
  color?: string;
}
export interface Scene {
  icons?: SceneIcon[];
  notes?: SceneNote[];
  requirements?: { name: string; color: string; kind: 'key' | 'ability' }[];
  doors?: SceneDoor[];
  /** Extra layers, added on top of the default ones. */
  layers?: { name: string; opacity?: number; visible?: boolean; locked?: boolean }[];
  regions?: { name: string; color: string | null; parent?: string }[];
  groups?: string[];
  rooms: SceneRoom[];
}

export const W = 640;
export const H = 360;

/** Loads a scene; returns room ids by name and region ids by name. */
export async function load(
  page: Page,
  scene: Scene,
): Promise<{ rooms: Record<string, string>; regions: Record<string, string>; doors: string[]; icons: string[]; notes: string[] }> {
  return page.evaluate(async (scene) => {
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
    const reqIds: Record<string, string> = {};
    const requirements = (scene.requirements ?? []).map((r) => ({ id: (reqIds[r.name] = id()), ...r }));
    const roomIds: Record<string, string> = {};
    const t = cell / 4;
    const pointsOf = (list: ([number, number] | [number, number, 1])[]) => list.map(([x, y, smooth]) => ({ x: x * t, y: y * t, ...(smooth && { smooth: true }) }));
    const levelOf = (r: (typeof scene.rooms)[number]) => {
      if (!r.terrain) return null;
      const elements = [
        ...(r.terrain.blocks ?? []).map((b) => ({ id: id(), type: 'block', rects: b.map(([x, y, w, h]) => ({ x: x * t, y: y * t, width: w * t, height: h * t })) })),
        ...(r.terrain.slopes ?? []).map(([x, y, w, h, solid]) => {
          const [nw, ne, se, sw] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][];
          return { id: id(), type: 'shape', points: pointsOf({ sw: [sw, nw, se], se: [se, sw, ne], nw: [nw, ne, sw], ne: [ne, se, nw] }[solid] as [number, number][]) };
        }),
        ...(r.terrain.shapes ?? []).map((points) => ({ id: id(), type: 'shape', points: pointsOf(points) })),
        ...(r.terrain.platforms ?? []).map(([x, y, w, surface]) => ({ id: id(), type: 'platform', x: x * t, y: y * t, width: w * t, ...(surface && { surface }) })),
        ...(r.terrain.surfaces ?? []).map(([surface, x, y, w, h, flow, flowSpeed]) => ({ id: id(), type: 'block', rects: [{ x: x * t, y: y * t, width: w * t, height: h * t }], surface, ...(flow && { flow }), ...(flowSpeed && { flowSpeed }) })),
        ...(r.terrain.surfaceShapes ?? []).map(([surface, points]) => ({ id: id(), type: 'shape', points: pointsOf(points), surface })),
        ...(r.terrain.items ?? []).map(([kind, x, y, label = '', req]) => ({
          id: id(),
          type: 'item',
          kind,
          x: x * t,
          y: y * t,
          size: t,
          label,
          givesRequirementId: req && kind !== 'lock' ? reqIds[req] : null,
          requirementId: req && kind === 'lock' ? reqIds[req] : null,
        })),
        ...(r.terrain.moving ?? []).map((m) => {
          const path = (stops: [number, number][]) => stops.map(([x, y]) => ({ x: x * t, y: y * t }));
          if ('mover' in m) return { id: id(), type: 'mover', width: (m.size?.[0] ?? 3) * t, height: (m.size?.[1] ?? 0) * t, path: path(m.mover), ...(m.loop && { loop: true }), ...(m.speed && { speed: m.speed }) };
          if ('roller' in m) return { id: id(), type: 'roller', size: (m.size ?? 2) * t, path: path(m.roller), ...(m.speed && { speed: m.speed }) };
          if ('trapDoor' in m) return { id: id(), type: 'trapDoor', x: m.trapDoor[0] * t, y: m.trapDoor[1] * t, width: m.trapDoor[2] * t, hinge: m.hinge ?? 'left' };
          const w = m.width ?? 2;
          return { id: id(), type: 'launchPad', x: (m.launchPad[0] - w / 2) * t, y: m.launchPad[1] * t, width: w * t, aim: { x: m.aim[0] * t, y: m.aim[1] * t } };
        }),
        ...(r.terrain.mines ?? []).map(([x, y, toggle]) => ({ id: id(), type: 'mine', x: x * t, y: y * t, size: t, ...(toggle && { toggle }) })),
        ...(r.terrain.drones ?? []).map((d) => ({ id: id(), type: 'drone', size: t, path: d.path.map(([x, y]) => ({ x: x * t, y: y * t })), ...(d.loop && { loop: true }), ...(d.speed && { speed: d.speed }) })),
        ...(r.terrain.crushers ?? []).map(([x, y, way, range]) => ({ id: id(), type: 'crusher', x: x * t, y: y * t, size: 2 * t, way, ...(range && { range }) })),
        ...(r.terrain.chasers ?? []).map(([x, y]) => ({ id: id(), type: 'chaser', x: x * t, y: y * t, size: t })),
        ...(r.terrain.turrets ?? []).map(([x, y]) => ({ id: id(), type: 'turret', x: x * t, y: y * t, size: t })),
        ...(r.terrain.wind ?? []).map(([x, y, w, h, way, speed]) => ({ id: id(), type: 'wind', x: x * t, y: y * t, width: w * t, height: h * t, way, ...(speed && { speed }) })),
        ...(r.terrain.arcs ?? []).map((a) => {
          const [from, top, to] = a.map(([x, y]) => ({ x: x * t, y: y * t }));
          return { id: id(), type: 'arc', from, top, to };
        }),
        ...(r.terrain.routes ?? []).map((m) => ({ id: id(), type: 'route', kind: m.kind ?? 'intended', name: m.name ?? '', points: pointsOf(m.points), beats: (m.beats ?? []).map(([at, text = '']) => ({ id: id(), at, text })) })),
        ...(r.terrain.callouts ?? []).map(([x, y, tx, ty, text, idea]) => ({ id: id(), type: 'callout', x: x * t, y: y * t, to: { x: tx * t, y: ty * t }, text, size: 0.6 * t, ...(idea && { idea }) })),
        ...(r.terrain.triggers ?? []).map(([kind, x, y, w, h]) => ({ id: id(), type: 'trigger', kind, x: x * t, y: y * t, width: (w ?? (kind === 'plate' ? 2 : 1)) * t, height: (h ?? (kind === 'plate' ? 0.25 : 1)) * t })),
        ...(r.terrain.zones ?? []).map(([kind, x, y, w, h, name = '']) => ({ id: id(), type: 'zone', kind, name, x: x * t, y: y * t, width: w * t, height: h * t })),
        ...(r.terrain.figures ?? []).map(([x, y]) => ({ id: id(), type: 'figure', x: x * t, y: y * t })),
      ];
      return { x: Math.min(...r.parts.map((p) => p[0])) * cell, y: Math.min(...r.parts.map((p) => p[1])) * cell, elements };
    };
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
        level: levelOf(r),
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
    o.editor.replaceDocument({
      ...doc,
      requirements,
      sheets: [{ ...sheet, screenFrame: { ...sheet.screenFrame, x: -4000, y: -4000 }, layers, rooms, regions, groups }],
    });
    // Doors, icons and notes go in through the editor, so connections and rooms are worked out.
    const out = { rooms: roomIds, regions: regionIds, doors: [] as string[], icons: [] as string[], notes: [] as string[] };
    if (scene.icons?.length || scene.notes?.length) {
      const path = '/src/commands/items.ts';
      const { addIcons, addNotes, createIcon, createNote } = await import(/* @vite-ignore */ path);
      const iconsLayer = layers.find((l: any) => l.name === 'Icons').id;
      const notesLayer = layers.find((l: any) => l.name === 'Annotations').id;
      const icons = (scene.icons ?? []).map((i) =>
        createIcon({
          layerId: iconsLayer,
          kind: i.kind,
          x: i.at[0] * cell,
          y: i.at[1] * cell,
          size: (i.size ?? 1) * cell,
          label: i.label ?? '',
          color: i.color ?? null,
          givesRequirementId: i.gives ? reqIds[i.gives] : null,
        }),
      );
      const notes = (scene.notes ?? []).map((n) => {
        const sticky = n.kind === 'sticky';
        return createNote({
          layerId: notesLayer,
          kind: sticky ? 'sticky' : 'label',
          x: n.at[0] * cell,
          y: n.at[1] * cell,
          size: (n.size ?? (sticky ? 0.4 : 0.5)) * cell,
          width: sticky ? (n.w ?? 5) * cell : 0,
          height: sticky ? (n.h ?? 3) * cell : 0,
          text: n.text,
          color: n.color ?? null,
        });
      });
      if (icons.length) o.editor.dispatch(addIcons(o.editor.doc, o.editor.activeSheetId, icons));
      if (notes.length) o.editor.dispatch(addNotes(o.editor.doc, o.editor.activeSheetId, notes));
      out.icons = icons.map((i: { id: string }) => i.id);
      out.notes = notes.map((n: { id: string }) => n.id);
    }
    if (scene.doors?.length) {
      const path = '/src/commands/doors.ts'; // served by the dev server
      const { addDoors, createDoor } = await import(/* @vite-ignore */ path);
      const doorsLayer = layers.find((l: any) => l.name === 'Doors').id;
      const made = scene.doors.map((d) => {
        const room = rooms.find((r) => r.name === d.room)!;
        return createDoor({
          layerId: doorsLayer,
          roomId: room.id,
          partId: room.parts[d.part ?? 0]!.id,
          side: d.side,
          offset: d.offset * cell,
          width: (d.width ?? 1) * cell,
          type: d.type ?? 'open',
          requirementId: d.requirement ? reqIds[d.requirement] : null,
          direction: d.direction ?? 'out',
        });
      });
      o.editor.dispatch(addDoors(o.editor.doc, o.editor.activeSheetId, made));
      out.doors = made.map((d: { id: string }) => d.id);
    }
    // Wires go in last, once there are doors and icons for them.
    for (const [i, r] of scene.rooms.entries()) {
      if (!r.terrain?.wires?.length) continue;
      const path = '/src/commands/levels.ts';
      const { addElements } = await import(/* @vite-ignore */ path);
      const end = (ref: string): string => {
        const [type, n] = ref.split(':') as [string, string];
        if (type === 'door') return out.doors[+n]!;
        if (type === 'icon') return out.icons[+n]!;
        return rooms[i]!.level!.elements.filter((e) => e.type === type)[+n]!.id;
      };
      const wires = r.terrain.wires.map(([from, to, text = '']) => ({ id: id(), type: 'wire', from: end(from), to: end(to), text }));
      o.editor.dispatch(addElements(o.editor.doc, o.editor.activeSheetId, roomIds[r.name], wires, 'Add wires'));
    }
    return out;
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

