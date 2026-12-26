import type { Theme } from './theme';
import { NEON_DRAFT } from './neonDraft';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/**
 * Outline: no fill, thin pale outlines tinted by region, quiet labels. A
 * light, sketch-like look that keeps a dense map readable.
 */
export const OUTLINE: Theme = {
  ...NEON_DRAFT,
  id: 'outline',
  name: 'Outline',
  canvas: { background: '#0f1013' },
  grid: { color: '#9aa3b5', opacity: 0.09, majorBoost: 2 },
  room: {
    color: '#9fb7ff',
    fillOpacity: 0,
    outlineWidth: 1.25,
    cornerRadius: 1.5,
    glow: null,
    fillMix: null,
    outlineMix: { color: '#f2f4f8', amount: 0.55 },
  },
  wall: null,
  labels: {
    regionFont: `600 {size}px ${FONT}`,
    regionSizes: [16, 13, 11],
    regionHalo: 'rgba(15, 16, 19, 0.9)',
    regionAlpha: 0.7,
    roomFont: `500 {size}px ${FONT}`,
    roomSize: 10,
    roomColor: 'rgba(235, 238, 245, 0.5)',
  },
  level: { ...NEON_DRAFT.level, solidMix: 0.14, solidEdge: 1.25, mapGround: { toward: '#0f1013', amount: 0.78 }, mapEdge: { toward: '#0f1013', amount: 0.45 }, mapEdgeWidth: 0.75, mapSurface: 0.5, moving: '#f2dd7c', movingMix: 0.12, wind: '#c2d3e4', logic: '#8fdcf0', camera: '#b0b9f2',
    markup: { arc: '#e6e9f0', routes: { intended: '#8fe0ad', secret: '#c6abee', return: '#f0b083' }, callout: { fill: 'rgba(15, 16, 19, 0.94)', line: '#8d94a3', text: '#dfe3ec' }, idea: '#8fd8ce' },
    surfaces: {
      kill: { color: '#ff6b78', mix: 0.18, opacity: 1 },
      water: { color: '#6db7ff', mix: 1, opacity: 0.14 },
      breakable: { color: '#dcb27e', mix: 0.12, opacity: 1 },
      crumbling: { color: '#c3cad9', mix: 0.08, opacity: 1 },
      bumper: { color: '#f58fe2', mix: 0.18, opacity: 1 },
      climbable: { color: '#7be0a2', mix: 0.14, opacity: 1 },
    },
  },
  door: { color: '#e9edf5', thickness: 4, glyph: 7, secretOpacity: 0.55 },
  icon: {
    ...NEON_DRAFT.icon,
    color: 'rgba(235, 238, 245, 0.88)',
    scale: 0.85,
    halo: 'rgba(15, 16, 19, 0.9)',
    labelColor: 'rgba(235, 238, 245, 0.75)',
  },
  tether: { width: 1.25, dash: [5, 4], opacity: 0.7, dot: 2.5 },
};
