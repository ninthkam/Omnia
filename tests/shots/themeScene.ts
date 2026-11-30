import type { Scene } from './scene';

/** A cluster of touching rooms in three regions, with doors, icons and a tether. */
export const THEME_SCENE: Scene = {
  requirements: [{ name: 'Red Key', color: '#ff6b9e', kind: 'key' }],
  regions: [
    { name: 'Mossy Vale', color: '#7cf29c' },
    { name: 'Sunken Halls', color: '#5ad1ff' },
    { name: 'Ember Deep', color: '#ffa45c' },
  ],
  rooms: [
    { name: 'Gate Hall', parts: [[2, 3, 6, 4]], region: 'Mossy Vale' },
    { name: 'Root Tunnel', parts: [[8, 4, 7, 2]], region: 'Mossy Vale' },
    { name: 'Spore Pit', parts: [[8, 6, 4, 5]], region: 'Mossy Vale' },
    { name: 'Ash Stair', parts: [[2, 7, 3, 4], [2, 11, 6, 2]], region: 'Ember Deep' },
    { name: 'Cistern', parts: [[15, 2, 5, 6]], region: 'Sunken Halls' },
    { name: 'Drain', parts: [[12, 8, 8, 3]], region: 'Sunken Halls' },
    { name: 'Vault', parts: [[20, 3, 4, 4]], region: 'Sunken Halls' },
    { name: 'Forge', parts: [[20, 7, 5, 5]], region: 'Ember Deep' },
  ],
  doors: [
    { room: 'Gate Hall', side: 'e', offset: 1 },
    { room: 'Root Tunnel', side: 's', offset: 1 },
    { room: 'Cistern', side: 'w', offset: 2, type: 'locked', requirement: 'Red Key' },
    { room: 'Drain', side: 'n', offset: 4 },
    { room: 'Vault', side: 's', offset: 1, type: 'oneWay', direction: 'out' },
    { room: 'Gate Hall', side: 's', offset: 0.5, type: 'breakable' },
    { room: 'Forge', side: 'w', offset: 2, type: 'secret' },
  ],
  icons: [
    { kind: 'save', at: [3.2, 4.1] },
    { kind: 'enemy', at: [9.2, 5] },
    { kind: 'enemy', at: [9.2, 9.9] },
    { kind: 'key', at: [6.5, 12], gives: 'Red Key' },
    { kind: 'upgrade', at: [21, 4] },
    { kind: 'boss', at: [22.5, 11], size: 1.3 },
    { kind: 'shop', at: [16.2, 3.2] },
    { kind: 'hazard', at: [13.2, 9.5] },
  ],
};
