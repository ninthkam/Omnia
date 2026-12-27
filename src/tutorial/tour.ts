import type { ActionId } from '../input/keymap';
import type { Slide } from './whatsNew';

/**
 * The Tour of Omnia: every v1 feature, in chapters. It opens by itself once
 * (after the splash) and from the ? button. Text uses the same markup as
 * the What's new slides: {action} shows the current shortcut, [Key] a key.
 * Pictures live in public/tour and public/whats-new, made by `npm run shots`.
 */

export interface TourSlide extends Slide {
  /** Show the Omnia logo in place of a picture. */
  logo?: boolean;
  /** Show the table of every shortcut, built from the keymap. */
  shortcuts?: boolean;
}

export interface TourChapter {
  id: string;
  title: string;
  slides: TourSlide[];
}

export const TOUR: readonly TourChapter[] = [
  {
    id: 'map',
    title: 'The map',
    slides: [
      {
        title: 'Welcome to Omnia',
        logo: true,
        body: [
          'Omnia is a sketchpad for drafting game world maps: rooms, doors, keys, icons and notes, from a first idea to a world of hundreds of rooms.',
          '- This tour shows everything in a few minutes. Use the chapters on the left to jump around, or [→] and [←] to step through.',
          '- Open it again any time from the [?] button at the bottom of the left toolbar.',
        ],
      },
      {
        title: 'The start menu',
        body: [
          'Each time Omnia opens, the start menu comes up. [Enter] continues the world you were working on.',
          '- New world starts a blank one; Load world opens a .omnia.json file; Sample world opens Lantern Hollow, whose first sheet has levels to walk through; Sample level opens a course to play that uses every kind of level piece. The world they replace is kept in Recover.',
          '- Settings holds this computer\'s preferences: scrolling, the minimap, levels, tethers and the splash.',
          '- World menu → Main menu brings the start menu back.',
        ],
        image: '/tour/start.png',
        imageAlt: 'The start menu: Continue with a picture of the world, New world, Load world, Sample world, Sample level, Recover, the tour and Settings',
      },
      {
        title: 'Moving around',
        body: [
          'The map has no edges. Move around it however suits your hands.',
          '- Mouse wheel zooms at the pointer. Hold [Space] and drag, or drag with the middle button, to pan.',
          '- On a trackpad, scroll with two fingers to pan and pinch to zoom.',
          '- {view.fit} fits the whole map in the window.',
        ],
        image: '/tour/map.png',
        imageAlt: 'The map with its grid, a few rooms and the minimap in the corner',
      },
      {
        title: 'Grid and snapping',
        body: [
          'Rooms are drawn on a grid of cells. With nothing selected, the inspector on the right shows the map settings.',
          '- {grid.toggleVisible} shows or hides the grid: lines or dots, with its own colour and opacity.',
          '- {grid.toggleSnap} switches between Snap and Guide only. Snap can be to whole, half or quarter cells.',
          '- Hold [Mod] while dragging to flip snapping for that drag.',
        ],
        image: '/tour/grid.png',
        imageAlt: 'The grid and snapping settings in the inspector, beside the map',
      },
      {
        title: 'Screen frame, map size and scale',
        body: [
          'The dashed screen frame shows one camera view of your game (16 × 9 cells to start). Drag its tab to move it; set its size under Screen frame.',
          '- Under Map size you can give the map fixed edges. Outside them is shaded.',
          '- Under Scale, say how many game pixels one cell is. Sizes are then shown in pixels too.',
        ],
        image: '/tour/frame.png',
        imageAlt: 'The dashed screen frame labelled with its size in cells and pixels, over two rooms',
      },
    ],
  },
  {
    id: 'rooms',
    title: 'Rooms',
    slides: [
      {
        title: 'Drawing rooms',
        body: [
          'Pick the Room tool ({tool.room}) and drag on the map. The size shows as you draw, in cells (and pixels, if you set a scale).',
          '- New rooms go on the layer picked in the Layers list.',
        ],
        image: '/tour/draw.png',
        imageAlt: 'A room being drawn, with its size shown below it',
      },
      {
        title: 'Selecting, moving and resizing',
        body: [
          'With the Select tool ({tool.select}), click a room to select it and drag it to move it. [Shift]-click adds to the selection; {edit.selectAll} selects everything.',
          '- Drag the handles to resize. The arrow keys nudge; with [Shift] they move a whole cell.',
          '- The inspector shows the position and size in cells, and you can type new ones.',
        ],
        image: '/tour/move.png',
        imageAlt: 'A selected room with its resize handles, and pink guides lining it up with its neighbour',
      },
      {
        title: 'Copy, paste and duplicate',
        body: [
          '[Mod] [C], [Mod] [X] and [Mod] [V] copy, cut and paste, also between tabs. Each paste lands one cell further along.',
          '- {edit.duplicate} duplicates the selection, or hold [Alt] while dragging to drag a copy.',
          '- {edit.delete} deletes.',
        ],
        image: '/tour/copy.png',
        imageAlt: 'A copy of a room being dragged away with Alt, while the original stays where it was',
      },
      {
        title: 'Undo everything',
        body: [
          'Every change can be undone, one gesture at a time: a whole drag, a whole paste.',
          '- {edit.undo} undoes and {edit.redo} redoes. The status bar says what the next undo will do.',
          '- [Esc] cancels a drag in progress.',
        ],
        image: '/tour/undo.png',
        imageAlt: 'A room that has just been moved, and the status bar showing that the next undo is the move',
      },
      {
        title: 'Overlaps',
        body: [
          'Rooms that overlap are never silent: the overlap is marked in red on the map and listed in the outliner.',
          '- Under Rooms in the map settings, set Overlaps to Block to stop edits that would make rooms overlap.',
        ],
        image: '/whats-new/step-4/overlaps.png',
        imageAlt: 'Two overlapping rooms marked in red, and the pair listed in the outliner',
      },
    ],
  },
  {
    id: 'shapes',
    title: 'Shapes, regions and groups',
    slides: [
      {
        title: 'Rooms of any shape',
        body: [
          'A room is built from rectangles, called parts, that join into one outline.',
          '- Select a room, pick the Room tool, then hold [Shift] and drag from the room to add a part.',
          '- {edit.merge} merges the selected rooms into one.',
        ],
        image: '/whats-new/step-3/parts.png',
        imageAlt: 'An L-shaped room made of two parts, drawn as one outline',
      },
      {
        title: 'Editing parts',
        body: [
          'Double-click a room to work on its parts. Everything else dims.',
          '- Click a part to select it, then drag, resize, nudge or delete it. Detach into new room pulls parts out into a room of their own.',
          '- [Esc] or Done finishes.',
        ],
        image: '/whats-new/step-3/edit-parts.png',
        imageAlt: 'A room in part editing, with one part selected',
      },
      {
        title: 'Regions',
        body: [
          'Regions name and colour areas of the world, and can sit inside each other. A subregion uses its parent\'s colour unless you give it its own.',
          '- Select rooms and choose New region from selection, or use + in the outliner.',
          '- Region titles show on the map: main regions when zoomed out, subregions as you zoom in.',
        ],
        image: '/whats-new/step-3/regions.png',
        imageAlt: 'Rooms in two coloured regions with their titles on the map',
      },
      {
        title: 'Room details',
        body: [
          'The inspector holds each room\'s name, region, colour, tags and notes.',
          '- Names show on the map where they fit. Tags help you find rooms later.',
        ],
        image: '/whats-new/step-3/details.png',
        imageAlt: 'The room inspector with name, region, colour, tags and notes',
      },
      {
        title: 'Groups',
        body: [
          'Groups keep rooms together while you edit; they do not change how the map looks.',
          '- {edit.group} groups the selection and {edit.ungroup} ungroups. Clicking any room in a group selects all of it.',
          '- Double-click to work inside a group; [Esc] steps back out.',
        ],
        image: '/whats-new/step-3/groups.png',
        imageAlt: 'A group of rooms with a dashed box around it',
      },
    ],
  },
  {
    id: 'layers',
    title: 'Layers and selection',
    slides: [
      {
        title: 'Layers',
        body: [
          'Every item sits on a layer. Higher layers draw on top.',
          '- Click a layer to draw on it. The eye hides it, the padlock locks it, and the slider sets its opacity.',
          '- Drag to reorder; double-click to rename.',
        ],
        image: '/whats-new/step-4/layers.png',
        imageAlt: 'The Layers list with one layer hidden and one locked',
      },
      {
        title: 'The outliner and search',
        body: [
          'The outliner lists every region with its rooms, their doors, and loose icons and notes. Click to select; the magnifier zooms there.',
          '- Drag rooms onto a region to move them into it.',
          '- {outliner.search} searches names, tags, notes, regions, door types and keys. Type #tag for an exact tag.',
        ],
        image: '/whats-new/step-4/search.png',
        imageAlt: 'The outliner filtered by a search',
      },
      {
        title: 'Selection box',
        body: [
          'With the Select tool, drag on empty space to select every room the box touches, following each room\'s real shape.',
          '- Hold [Shift] to add to the selection.',
        ],
        image: '/whats-new/step-4/marquee.png',
        imageAlt: 'A selection box picking up several rooms',
      },
      {
        title: 'Guides and distances',
        body: [
          'While you move, resize or draw, pink guides show edges and centres that line up with other rooms, and labels show the gap to the nearest room.',
          '- In Guide only mode, edges snap to nearby walls and corners.',
          '- {view.fitSelection} zooms to the selection. The ‹ and › tabs hide the side panels for more room.',
        ],
        image: '/whats-new/step-4/guides.png',
        imageAlt: 'A room being dragged, with pink alignment guides and gap labels',
      },
    ],
  },
  {
    id: 'doors',
    title: 'Doors and keys',
    slides: [
      {
        title: 'Placing doors',
        body: [
          'Pick the Door tool ({tool.door}), hover near a wall and click. The door snaps along the wall and faces the right way.',
          '- A door on a wall two rooms share connects them; elsewhere it marks an exit.',
          '- Doors follow their room when it moves or is resized.',
        ],
        image: '/whats-new/step-5/placing.png',
        imageAlt: 'The Door tool placing a door on a shared wall',
      },
      {
        title: 'Six kinds of door',
        body: [
          'Open, Locked (padlock), Breakable (jagged), One-way (arrow), Secret (faint dots) and Ability gate (diamond). Each has its own shape, so colour is never the only difference.',
          '- [1] to [6] pick the type: of the next door in the Door tool, or of the selected doors.',
        ],
        image: '/whats-new/step-5/types.png',
        imageAlt: 'The six kinds of door side by side',
      },
      {
        title: 'Keys and abilities',
        body: [
          'Locked doors need a key and gates need an ability. The door takes its colour.',
          '- Pick one in the door\'s inspector, or choose New key… there. All of them are listed under Keys and abilities in the map settings.',
          '- A selected room lists its doors and where they lead under Connections.',
        ],
        image: '/whats-new/step-5/requirements.png',
        imageAlt: 'A locked door asking for the Red Key in the inspector',
      },
    ],
  },
  {
    id: 'icons',
    title: 'Icons and text',
    slides: [
      {
        title: 'Icons',
        body: [
          'Pick the Icon tool ({tool.icon}), choose one of 14 icons in the bar at the top, and click to place it. The tool stays on, so you can place several.',
          '- An icon dropped in a room belongs to it and moves with it. Select an icon to change its kind, label, size and colour.',
        ],
        image: '/whats-new/step-6/icons.png',
        imageAlt: 'The Icon tool with enemies, a save point and a boss placed in rooms',
      },
      {
        title: 'Labels and sticky notes',
        body: [
          'Pick the Text tool ({tool.text}) and click to type. Choose Label or Sticky note in the bar at the top.',
          '- A label finishes with [Enter]; a sticky note with [Mod] [Enter]. Double-click any text to edit it.',
        ],
        image: '/whats-new/step-6/text.png',
        imageAlt: 'A title label and a sticky note on the map',
      },
      {
        title: 'Where is the key?',
        body: [
          'Select an icon and set Gives to the key or ability found there. A dashed tether then runs from every door that needs it.',
          '- {view.tethers} shows every tether, or only those of the selection.',
          '- The outliner lists keys and abilities that nothing gives.',
        ],
        image: '/whats-new/step-6/tethers.png',
        imageAlt: 'A dashed tether from a locked door to the key that opens it',
      },
    ],
  },
  {
    id: 'saving',
    title: 'Sheets, presets and saving',
    slides: [
      {
        title: 'Saved as you go',
        body: [
          'Every change is saved in this browser about a second later, with recovery snapshots every 5 minutes. World menu → Recover brings one back.',
          '- {file.save} saves a .omnia.json file and then keeps writing to it. {file.saveAs} saves a copy; {file.open} opens one.',
          '- If Omnia is open in two tabs, the one that saves last wins, so each tab warns you.',
        ],
        image: '/whats-new/step-7/file.png',
        imageAlt: "The world menu with the world's name, its file and the file commands",
      },
      {
        title: 'Map sheets',
        body: [
          'Use the tabs below the map for floors or separate areas. + adds a sheet.',
          '- Double-click a tab to rename it, drag to reorder, right-click to duplicate or delete. Each sheet keeps its own view.',
        ],
        image: '/whats-new/step-7/sheets.png',
        imageAlt: 'Sheet tabs below the map',
      },
      {
        title: 'Presets',
        body: [
          'Select rooms and press {preset.save} to save them as a preset, with their doors, icons and notes. Drag a card from the presets drawer onto the map to place a copy.',
          '- Export… and Import… share presets between worlds.',
        ],
        image: '/whats-new/step-7/presets.png',
        imageAlt: 'The presets drawer with a preset being dragged onto the map',
      },
    ],
  },
  {
    id: 'looks',
    title: 'Looks and export',
    slides: [
      {
        title: 'Themes',
        body: [
          'Restyle the whole map without changing it: pick a theme at the top of the map settings.',
          '- Classic Draft (the default), Neon Draft with glowing outlines, Flat Blocks with solid colours and white walls, and Outline with thin pale lines.',
        ],
        image: '/whats-new/step-8/flat.png',
        imageAlt: 'A map in the Flat Blocks theme',
      },
      {
        title: 'Export an image',
        body: [
          '{file.export} exports a PNG (1×, 2× or 4×, with a transparent background if you like) or an SVG for design tools.',
          '- Export the whole map, the selection or the current view, in any theme, with or without the grid.',
        ],
        image: '/whats-new/step-8/export.png',
        imageAlt: 'The Export image dialog',
      },
      {
        title: 'Minimap',
        body: ['The minimap shows the whole sheet with a frame around what is on screen. Click it to jump there, or drag the frame. {view.minimap} hides or shows it.'],
        image: '/whats-new/step-8/minimap.png',
        imageAlt: 'The minimap in the corner of the map',
      },
      {
        title: 'Every shortcut',
        shortcuts: true,
        body: ['All the keyboard shortcuts in one place. That\'s the tour: happy mapping!'],
      },
    ],
  },
];

/**
 * A row of the shortcut table: the keymap actions it covers (shown with
 * their current keys), or keys written out (shown instead, when given).
 * Several keys written out are separated by two spaces.
 */
export interface ShortcutRow {
  label: string;
  actions?: ActionId[];
  keys?: string;
}

export const SHORTCUT_GROUPS: { title: string; rows: ShortcutRow[] }[] = [
  {
    title: 'Tools',
    rows: [
      { label: 'Select', actions: ['tool.select'] },
      { label: 'Room', actions: ['tool.room'] },
      { label: 'Door', actions: ['tool.door'] },
      { label: 'Icon', actions: ['tool.icon'] },
      { label: 'Text', actions: ['tool.text'] },
      { label: 'Door type: open, locked, breakable, one-way, secret, gate', actions: ['door.type1', 'door.type2', 'door.type3', 'door.type4', 'door.type5', 'door.type6'] },
    ],
  },
  {
    title: 'Editing',
    rows: [
      { label: 'Undo', actions: ['edit.undo'] },
      { label: 'Redo', actions: ['edit.redo'] },
      { label: 'Copy, cut, paste', keys: 'Mod+C  Mod+X  Mod+V' },
      { label: 'Duplicate', actions: ['edit.duplicate'] },
      { label: 'Delete', actions: ['edit.delete'], keys: 'Delete  Backspace' },
      { label: 'Select all', actions: ['edit.selectAll'] },
      { label: 'Merge into one room', actions: ['edit.merge'] },
      { label: 'Group, ungroup', actions: ['edit.group', 'edit.ungroup'] },
      { label: 'Nudge', actions: ['nudge.left', 'nudge.right', 'nudge.up', 'nudge.down'], keys: 'Arrow keys' },
      { label: 'Nudge one cell', actions: ['nudgeCell.left', 'nudgeCell.right', 'nudgeCell.up', 'nudgeCell.down'], keys: 'Shift+arrow keys' },
      { label: 'Save preset from selection', actions: ['preset.save'] },
      { label: 'Open the level of the selected room', actions: ['level.open'] },
      { label: 'Cancel, or step back out', actions: ['cancel'] },
    ],
  },
  {
    title: 'In a level',
    rows: [
      { label: 'Ground, Slope, Platform, Eraser', actions: ['tool.block', 'tool.slope', 'tool.platform', 'tool.eraser'] },
      { label: 'Item, Player figure, Moving things', actions: ['tool.item', 'tool.figure', 'tool.moving'] },
      { label: 'Obstacles', actions: ['tool.obstacle'] },
      { label: 'Jump arc, Route, Callout', actions: ['tool.arc', 'tool.route', 'tool.callout'] },
      { label: 'Triggers and wires', actions: ['tool.logic'] },
      { label: 'Camera zones', actions: ['tool.camera'] },
      { label: 'Play the level (Esc stops)', actions: ['level.play'] },
      { label: 'Character settings', actions: ['view.character'] },
      { label: 'Show or hide markup, wires and zones', actions: ['view.markup'] },
      { label: 'Clear the trails of the last time you played', actions: ['trails.clear'] },
      { label: 'Show or hide trace photos', actions: ['view.photos'] },
      { label: 'Show or hide neighbouring levels', actions: ['view.neighbours'] },
      { label: 'Open a neighbouring level', keys: 'Double-click it' },
      { label: 'Save the selected pieces as a preset', actions: ['preset.save'] },
      { label: 'Type of ground: solid, kill, water…', actions: ['ground.type1', 'ground.type2', 'ground.type3', 'ground.type4', 'ground.type5', 'ground.type6', 'ground.type7'] },
      { label: 'Paint blocks, or erase a box', keys: 'Shift+drag' },
      { label: 'Draw on tiles, or freehand', actions: ['grid.toggleSnap'] },
      { label: 'Swap tiles and freehand for one drag', keys: 'Mod+drag' },
      { label: 'Pick a mover, rolling object, trap door…', actions: ['ground.type1', 'ground.type2', 'ground.type3', 'ground.type4'] },
      { label: 'Pick a mine, patrol drone or wind', actions: ['ground.type1', 'ground.type2', 'ground.type3'] },
      { label: 'Pick a crusher, chase drone or rocket turret', actions: ['ground.type4', 'ground.type5', 'ground.type6'] },
      { label: 'Intended, secret or return route', actions: ['ground.type1', 'ground.type2', 'ground.type3'] },
      { label: 'Lever, pressure plate or area', actions: ['ground.type1', 'ground.type2', 'ground.type3'] },
      { label: 'Follow or fixed camera zone', actions: ['ground.type1', 'ground.type2'] },
      { label: 'Add a beat to a route', keys: 'Click it' },
      { label: 'Flip a slope, arrow, path or route', actions: ['terrain.flip'] },
      { label: 'Add a point to a shape or path', keys: 'Drag a dot' },
      { label: 'Make a point rounded or sharp', keys: 'Double-click it' },
    ],
  },
  {
    title: 'View',
    rows: [
      { label: 'Pan', keys: 'Space+drag' },
      { label: 'Fit map to window', actions: ['view.fit'] },
      { label: 'Zoom to selection', actions: ['view.fitSelection'] },
      { label: 'Show grid, snap to grid', actions: ['grid.toggleVisible', 'grid.toggleSnap'] },
      { label: 'All tethers or selection only', actions: ['view.tethers'] },
      { label: 'Show or hide levels on the map', actions: ['view.levels'] },
      { label: 'Minimap', actions: ['view.minimap'] },
      { label: 'Search the outliner', actions: ['outliner.search'] },
    ],
  },
  {
    title: 'Files',
    rows: [
      { label: 'Save', actions: ['file.save'] },
      { label: 'Save As', actions: ['file.saveAs'] },
      { label: 'Open', actions: ['file.open'] },
      { label: 'Export image', actions: ['file.export'] },
    ],
  },
  {
    title: 'While playing a level',
    rows: [
      { label: 'Move', keys: '←  →  A  D' },
      { label: 'Jump (hold for higher)', keys: 'Space  ↑  W' },
      { label: 'Run', keys: 'Shift' },
      { label: 'Slide down a wall (jump to kick off it)', keys: 'Hold towards it' },
      { label: 'Dash', keys: 'X  J' },
      { label: 'Glide', keys: 'Jump in the air, and hold' },
      { label: 'Climb climbable ground', keys: 'Hold C or L, then ↑ ↓' },
      { label: 'Swim (jump leaps out at the surface)', keys: '←  →  ↑  ↓' },
      { label: 'Drop through a thin platform', keys: '↓  S' },
      { label: 'Respawn', keys: 'R' },
      { label: 'Character settings', keys: 'K' },
      { label: 'Stop', keys: 'Esc' },
    ],
  },
];
