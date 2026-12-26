import type { Theme } from './theme';
import { NEON_DRAFT } from './neonDraft';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/**
 * Flat Blocks: solid, slightly muted region fills, white walls where rooms
 * touch, and small icons coloured by kind. Reads like a printed game map.
 */
export const FLAT_BLOCKS: Theme = {
  ...NEON_DRAFT,
  id: 'flat-blocks',
  name: 'Flat Blocks',
  canvas: { background: '#121419' },
  grid: { color: '#8a93a8', opacity: 0.1, majorBoost: 2 },
  room: {
    color: '#5aa9d6',
    fillOpacity: 1,
    outlineWidth: 1.5,
    cornerRadius: 0,
    glow: null,
    fillMix: { color: '#1c2028', amount: 0.22 },
    outlineMix: { color: '#000000', amount: 0.45 },
  },
  wall: { color: '#f4f6fb', width: 2.5 },
  regionPalette: ['#4fa3d9', '#6cbf6a', '#e0b84a', '#e07a8f', '#9a7fd6', '#45c2b1', '#e08e4c', '#7f97d9', '#b9c45a', '#d9628f'],
  labels: {
    regionFont: `800 {size}px ${FONT}`,
    regionSizes: [20, 15, 12],
    regionHalo: 'rgba(12, 14, 18, 0.9)',
    regionAlpha: 1,
    roomFont: `600 {size}px ${FONT}`,
    roomSize: 11,
    roomColor: 'rgba(10, 12, 16, 0.78)',
  },
  level: { ...NEON_DRAFT.level, solidMix: 0.8, solidEdge: 1, mapGround: { toward: '#ffffff', amount: 0.12 }, mapEdge: { toward: '#ffffff', amount: 0.6 }, mapEdgeWidth: 0.75, mapSurface: 0, moving: '#ffd62e', movingMix: 0.8, wind: '#e6f3ff', logic: '#2fd0f5', camera: '#93a4ff',
    markup: { arc: '#ffffff', routes: { intended: '#3ddc84', secret: '#b388ff', return: '#ff8a3d' }, callout: { fill: '#2a303c', line: '#c3cbdb', text: '#ffffff' }, idea: '#3fd9c6' },
    surfaces: {
      kill: { color: '#ff5063', mix: 0.85, opacity: 1 },
      water: { color: '#3f9dff', mix: 1, opacity: 0.45, mark: '#9fd0ff' },
      breakable: { color: '#d99a55', mix: 0.8, opacity: 1, mark: '#6d4720' },
      crumbling: { color: '#aeb6c8', mix: 0.6, opacity: 1 },
      bumper: { color: '#ff7be5', mix: 0.85, opacity: 1 },
      climbable: { color: '#45c27a', mix: 0.75, opacity: 1, mark: '#12502d' },
    },
  },
  door: { color: '#ffffff', thickness: 5, glyph: 8, secretOpacity: 0.7 },
  icon: {
    ...NEON_DRAFT.icon,
    color: '#ffffff',
    kindColors: {
      enemy: '#ff6b6b',
      miniBoss: '#ff8c42',
      boss: '#ff3d5a',
      upgrade: '#7cf29c',
      health: '#ff8fab',
      collectible: '#ffd166',
      key: '#ff9ff3',
      token: '#c39bff',
      currency: '#ffe066',
      save: '#fff3a3',
      fastTravel: '#5ad1ff',
      shop: '#ffc078',
      npc: '#b5e8ff',
      hazard: '#ffb347',
      lock: '#c9d2e3',
      exit: '#7cf29c',
    },
    scale: 0.75,
    halo: 'rgba(12, 14, 18, 0.92)',
    haloWidth: 2.5,
  },
};
