import type { Theme } from './theme';

/** Default look: near-black canvas, faint grid, glowing outlines (rooms come in step 2). */
export const NEON_DRAFT: Theme = {
  id: 'neon-draft',
  name: 'Neon Draft',
  canvas: { background: '#0b0d12' },
  grid: { color: '#8ea4cc', opacity: 0.14, majorBoost: 2 },
  mapBounds: { outside: 'rgba(0, 0, 0, 0.45)', border: '#3b4560' },
  screenFrame: { color: '#ffd166', labelColor: '#0b0d12', fill: 'rgba(255, 209, 102, 0.04)' },
  cursor: { color: '#5ad1ff' },
  room: { color: '#5ad1ff', fillOpacity: 0.28, outlineWidth: 2, cornerRadius: 3 },
  selection: { color: '#ffffff', handleFill: '#0b0d12' },
  overlap: { color: '#ff5a5f', fillOpacity: 0.45 },
  measure: { background: 'rgba(11, 13, 18, 0.9)', text: '#ffffff' },
  regionPalette: ['#5ad1ff', '#7cf29c', '#ffd166', '#ff8fab', '#c39bff', '#5ef0e0', '#ffa45c', '#9fb7ff', '#e8f27c', '#ff6b9e'],
  labels: {
    regionFont: '800 {size}px system-ui, -apple-system, "Segoe UI", sans-serif',
    regionSizes: [20, 15, 12],
    regionHalo: 'rgba(11, 13, 18, 0.85)',
    roomFont: '600 {size}px system-ui, -apple-system, "Segoe UI", sans-serif',
    roomSize: 11,
    roomColor: 'rgba(255, 255, 255, 0.82)',
  },
  partEdit: { color: '#ffffff', dimOthers: 0.35 },
  guides: { color: '#ff5ad1', text: '#ffffff' },
  door: { color: '#ffffff', thickness: 5, glyph: 8, secretOpacity: 0.6 },
  marquee: { stroke: '#5ad1ff', fill: 'rgba(90, 209, 255, 0.08)' },
};
