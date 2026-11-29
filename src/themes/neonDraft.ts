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
};
