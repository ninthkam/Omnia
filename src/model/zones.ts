import { estimateText, type MeasureText } from './items';
import type { LevelElement, Rect, ZoneElement, ZoneKind } from './types';

/** Plain helpers over camera zones: boxes in a level that say how the camera behaves inside them (no drawing). */

/** In the order of the keys 1 and 2 while the Camera tool is active. */
export const ZONE_KINDS: readonly ZoneKind[] = ['follow', 'fixed'];

export const ZONE_LABELS: Record<ZoneKind, string> = { follow: 'Follow', fixed: 'Fixed' };

const num = (v: unknown) => Number.isFinite(v);

export function isZone(e: LevelElement): e is ZoneElement {
  const z = e as ZoneElement;
  return e.type === 'zone' && num(z.x) && num(z.y) && num(z.width) && num(z.height) && typeof z.name === 'string';
}

/** What a zone does. A kind from a later version counts as fixed, which promises the least. */
export function zoneKind(e: ZoneElement): ZoneKind {
  return ZONE_KINDS.includes(e.kind) ? e.kind : 'fixed';
}

export type ScreenSize = { width: number; height: number };

/** One camera view, in the middle of a zone. */
export function screenIn(zone: Rect, screen: ScreenSize): Rect {
  return { x: zone.x + (zone.width - screen.width) / 2, y: zone.y + (zone.height - screen.height) / 2, ...screen };
}

const EPS = 1e-6;

/** Whether a camera that follows the player in this zone would have to show past it. */
export function isTooSmall(e: ZoneElement, screen: ScreenSize): boolean {
  return zoneKind(e) === 'follow' && (e.width < screen.width - EPS || e.height < screen.height - EPS);
}

/** What the tag of a zone says. */
export function zoneTitle(e: ZoneElement): string {
  return e.name ? `${ZONE_LABELS[zoneKind(e)]} · ${e.name}` : ZONE_LABELS[zoneKind(e)];
}

/** Text size and measures of a zone's tag, in screen pixels: it does not zoom. */
export const TAG_TEXT = 11;
const TAG_HEIGHT = 18;
const TAG_PAD = 6;
/** Text is measured at a large size, and system fonts are drawn wider than that when small. */
const SMALL_TEXT = 1.16;
/** Zones narrower than this on screen show no tag. */
const TAG_FROM = 34;

/** The tag in the top-left corner of a zone, or null when the zone is too small on screen for one. `px` is the size of a screen pixel. `text` is cut to fit. */
export function zoneTag(e: ZoneElement, px: number, measure: MeasureText = estimateText): { box: Rect; text: string } | null {
  const room = e.width / px;
  if (!(px > 0) || room < TAG_FROM || e.height / px < TAG_HEIGHT) return null;
  let text = zoneTitle(e);
  const wide = (t: string) => measure(t, TAG_TEXT) * SMALL_TEXT + TAG_PAD * 2;
  if (wide(text) > room) {
    while (text.length > 1 && wide(`${text}…`) > room) text = text.slice(0, -1).trimEnd();
    text += '…';
  }
  return { box: { x: e.x, y: e.y, width: Math.min(room, wide(text)) * px, height: TAG_HEIGHT * px }, text };
}
