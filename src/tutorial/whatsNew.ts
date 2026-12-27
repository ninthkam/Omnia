/**
 * "What's new" slides: a short guide to the features of each build step.
 * Content is data. The popup opens by itself once for each new entry (after
 * the start menu) and can be reopened from the ? menu.
 *
 * Text markup:
 *   {edit.merge}  the current shortcut for a keymap action, shown as a key
 *   [Shift]       a literal key or gesture, shown as a key
 *   [Mod]         Cmd on Mac, Ctrl elsewhere, shown as a key
 *
 * Images live in public/whats-new/ and are made by `npm run shots`.
 */

export interface Slide {
  title: string;
  /** Paragraphs; a line starting with "- " is a bullet. */
  body: string[];
  image?: string;
  imageAlt?: string;
}

export interface WhatsNewEntry {
  id: string;
  title: string;
  slides: Slide[];
}

export const WHATS_NEW: readonly WhatsNewEntry[] = [
  {
    id: 'step-3',
    title: "What's new: parts, regions and groups",
    slides: [
      {
        title: 'Rooms made of several parts',
        body: [
          'A room can now be any shape built from rectangles. Its parts join into one outline.',
          '- Select a room, then switch to the Room tool ({tool.room}).',
          '- Hold [Shift] and drag from the room to add a part to it.',
        ],
        image: '/whats-new/step-3/parts.png',
        imageAlt: 'An L-shaped room made of two parts, drawn as one outline',
      },
      {
        title: 'Merge rooms',
        body: [
          'Turn separate rooms into one room.',
          '- Select two or more rooms and press {edit.merge}, or use Merge into one room in the inspector.',
          '- The room drawn first keeps its name, region and colour.',
        ],
        image: '/whats-new/step-3/merge.png',
        imageAlt: 'Two rooms selected, ready to merge',
      },
      {
        title: 'Edit the parts of a room',
        body: [
          'Double-click a room (or press Edit parts) to work on its parts. Everything else dims.',
          '- Click a part to select it. Drag it, resize it with the handles, nudge it with the arrow keys, or delete it.',
          '- Detach into new room pulls the selected parts out into a room of their own.',
          '- Press [Esc] or Done when you have finished.',
        ],
        image: '/whats-new/step-3/edit-parts.png',
        imageAlt: 'Part editing: one part selected with handles, other rooms dimmed',
      },
      {
        title: 'Regions',
        body: [
          'Regions name and colour areas of the world, and can sit inside each other.',
          '- Use + in the Regions panel on the left, or select rooms and press New region from selection.',
          '- Click a region in the panel to rename it, recolour it, place it inside another region, add a subregion, add the selected rooms to it, or select its rooms.',
          '- A subregion uses its parent\'s colour until you give it one. Rooms use their region\'s colour unless you set their own.',
          '- Titles appear on the map: top-level regions when zoomed out, subregions as you zoom in.',
        ],
        image: '/whats-new/step-3/regions.png',
        imageAlt: 'A map with coloured regions, their titles, and the Regions panel',
      },
      {
        title: 'Room details',
        body: [
          'The inspector now holds each room\'s name, region, colour, tags and notes.',
          '- Colour: pick a swatch, use the picker or type a hex code. Use region colour goes back to the inherited colour.',
          '- Tags: type a tag and press [Return]. With several rooms selected, only their shared tags show, and changes apply to every room.',
          '- Room names show on the map when they fit. Turn them off under Rooms in map settings (click empty space).',
        ],
        image: '/whats-new/step-3/details.png',
        imageAlt: 'The room inspector with name, region, colour, tags and notes',
      },
      {
        title: 'Groups',
        body: [
          'Groups keep rooms together while you edit. They don\'t change how the map looks.',
          '- Select rooms and press {edit.group}. Press {edit.ungroup} to ungroup.',
          '- Clicking any room in a group selects the whole group.',
          '- Double-click to work on one room inside the group; [Esc] steps back out.',
          '- Copying a whole group pastes it as a new group.',
        ],
        image: '/whats-new/step-3/groups.png',
        imageAlt: 'A selected group of rooms with a dashed box around it',
      },
    ],
  },
  {
    id: 'step-4',
    title: "What's new: layers, outliner and selection",
    slides: [
      {
        title: 'Layers',
        body: [
          'The Layers list sits at the top left, top layer first. Higher layers draw on top.',
          '- Click a layer to draw new rooms on it. + adds a layer above it.',
          '- The eye hides a layer. The padlock locks it, so its rooms stay visible but cannot be picked or changed.',
          '- Drag layers to reorder them. Double-click a name to rename it. The slider sets the layer\'s opacity.',
          '- Move rooms to another layer with Layer in the inspector. Deleting a layer deletes its rooms too: it asks first, and you can undo it.',
        ],
        image: '/whats-new/step-4/layers.png',
        imageAlt: 'The Layers list with a half-transparent sketch layer under the rooms',
      },
      {
        title: 'The outliner',
        body: [
          'Below the layers, the outliner lists every region with its rooms inside, then rooms with no region.',
          '- Click a room to select it. [Shift]-click selects a run of rooms; [Mod]-click adds or removes one.',
          '- Double-click a name to rename it. The magnifier zooms to it.',
          '- Drag rooms onto a region (or onto No region) to move them there.',
          '- Click a region to edit it in the inspector: name, colour, parent, subregions, and Select its rooms.',
        ],
        image: '/whats-new/step-4/outliner.png',
        imageAlt: 'The outliner showing regions with their rooms, one room selected',
      },
      {
        title: 'Search',
        body: [
          'Press {outliner.search} to jump to the search box.',
          '- It finds rooms by name, tag, notes, or the name of their region.',
          '- Click a tag on a room, or type #tag, to list rooms with exactly that tag.',
          '- Select all selects every room found.',
        ],
        image: '/whats-new/step-4/search.png',
        imageAlt: 'The outliner filtered to rooms tagged boss',
      },
      {
        title: 'Overlaps list',
        body: [
          'Overlapping rooms are listed at the bottom of the outliner, as well as flagged on the map. Only rooms on the same layer count, so tracing over a sketch layer is fine.',
          '- Click a pair to select both rooms and zoom to them.',
        ],
        image: '/whats-new/step-4/overlaps.png',
        imageAlt: 'Two overlapping rooms and the Overlaps list',
      },
      {
        title: 'Selection box',
        body: [
          'With the Select tool ({tool.select}), drag on empty space to draw a box. It selects every room it touches.',
          '- It follows the room\'s real shape, so a box inside the gap of an L-shaped room does not pick it up.',
          '- Hold [Shift] to add to the selection.',
          '- While editing a room\'s parts, the box selects parts.',
        ],
        image: '/whats-new/step-4/marquee.png',
        imageAlt: 'A selection box being dragged across several rooms',
      },
      {
        title: 'Snapping to rooms, guides and distances',
        body: [
          'While you move, resize or draw, pink guides show edges and centres that line up with other rooms, and labels show the gap (in cells) to the nearest room on each side.',
          '- With grid snapping on, the grid still wins.',
          '- In Guide only mode ({grid.toggleSnap}), or holding [Mod] while dragging, edges snap to nearby walls and corners, then line up with rooms further away.',
        ],
        image: '/whats-new/step-4/guides.png',
        imageAlt: 'A room being dragged, with pink guide lines and gap labels',
      },
      {
        title: 'Zoom to selection and more space',
        body: [
          'Press {view.fitSelection} (or the toolbar button) to zoom to the selected rooms, or to the region picked in the outliner.',
          '- The small ‹ and › tabs at the top corners of the map hide or show the side panels, for more room to draw.',
        ],
      },
    ],
  },
  {
    id: 'step-5',
    title: "What's new: doors, connections and requirements",
    slides: [
      {
        title: 'Placing doors',
        body: [
          'Pick the Door tool ({tool.door}), hover near a room\'s wall, and click. The door snaps along the wall and faces the right way by itself.',
          '- A door on a wall that two rooms share connects them. On any other wall it marks an exit.',
          '- New doors are one cell wide and go on the Doors layer. Doors on the same wall cannot overlap.',
        ],
        image: '/whats-new/step-5/placing.png',
        imageAlt: 'The Door tool hovering over a shared wall, showing where the door will go',
      },
      {
        title: 'Six kinds of door',
        body: [
          'Each type has its own shape, so colour is never the only difference.',
          '- Open, Locked (padlock), Breakable (a jagged line, called a wall, floor or ceiling by its side), One-way (an arrow), Secret (faint dots) and Ability gate (diamond).',
          '- In the Door tool, keys [1] to [6] pick the type of the next door. With doors selected, they change those doors.',
        ],
        image: '/whats-new/step-5/types.png',
        imageAlt: 'A room with one door of each type along its walls',
      },
      {
        title: 'Keys and abilities',
        body: [
          'Locked doors ask for a key and ability gates ask for an ability. The door takes its colour.',
          '- Pick one under Needs key or Needs ability in the door\'s inspector, or choose New key… to make one there. Rename it and pick its colour right below.',
          '- All keys and abilities are listed under Keys and abilities in Map settings (click empty space). Deleting one leaves its doors needing nothing.',
        ],
        image: '/whats-new/step-5/requirements.png',
        imageAlt: 'A locked door selected, with its key shown in the inspector',
      },
      {
        title: 'Editing doors',
        body: [
          'With the Select tool ({tool.select}), click a door to select it.',
          '- Drag it along its wall, or onto another wall. Arrow keys slide it.',
          '- The inspector sets type, width and layer, and flips a one-way door. It shows what the door connects: click a room to select it.',
        ],
      },
      {
        title: 'Doors follow their room',
        body: [
          'Doors move, merge, copy and delete with their room.',
          '- When a room is resized, its doors stay where they are on the map, unless the wall\'s end reaches them. To keep each door at the same place along its wall instead, set Doors → On resize to Keep proportion in Map settings.',
          '- A door whose wall gets covered by another part is kept, drawn in red, and listed under Doors off their wall in the outliner.',
        ],
      },
      {
        title: 'Seeing connections',
        body: [
          'A selected room lists its doors under Connections in the inspector, for example "to Crypt · Locked · Red Key". Click one to select that door.',
          '- In the outliner, rooms show a door count. Open a room to list its doors.',
          '- Search finds door types and key or ability names, so "Red Key" lists every room with a door that needs it.',
        ],
        image: '/whats-new/step-5/connections.png',
        imageAlt: 'A room selected with its connections listed, and the outliner showing its doors',
      },
    ],
  },
  {
    id: 'step-6',
    title: "What's new: icons, text and tethers",
    slides: [
      {
        title: 'Placing icons',
        body: [
          'Pick the Icon tool ({tool.icon}), choose an icon in the bar at the top of the map, and click. Icons land in the middle of a cell and the tool stays on, so you can place several in a row.',
          '- 14 icons: enemy, mini-boss, boss, upgrade, health, collectible, key, token, currency, save point, fast travel, shop, NPC and hazard.',
          '- New icons go on the Icons layer.',
        ],
        image: '/whats-new/step-6/icons.png',
        imageAlt: 'A row of rooms with enemies, a boss, a save point and a shop placed in them',
      },
      {
        title: 'Icons belong to their room',
        body: [
          'An icon dropped inside a room is attached to it. It moves, copies and deletes with the room.',
          '- Drag an icon into another room to move it there, or onto empty space to leave it loose. Loose icons are listed under Loose in the outliner.',
          '- Select an icon to change its kind, label, size and colour in the inspector. Corner handles resize it.',
        ],
      },
      {
        title: 'Labels and sticky notes',
        body: [
          'Pick the Text tool ({tool.text}) and click to type. Choose Label or Sticky note in the bar at the top.',
          '- A label finishes with [Enter]. A sticky note keeps new lines; finish it with [Mod] [Enter]. [Esc] or clicking elsewhere also finishes.',
          '- Double-click any text to edit it. Text goes on the Annotations layer and, like icons, attaches to the room it is in.',
        ],
        image: '/whats-new/step-6/text.png',
        imageAlt: 'An area name label above the map and a sticky note in a room',
      },
      {
        title: 'Where is the key?',
        body: [
          'Select an icon and set Gives to the key or ability the player picks up there.',
          '- A dashed tether in its colour then runs from every door or gate that needs it to that icon.',
          '- The door\'s inspector says where its key is found; the icon\'s says which doors it opens. Click either to jump there.',
        ],
        image: '/whats-new/step-6/tethers.png',
        imageAlt: 'Dashed lines from a locked door and a gate to the key and the upgrade that open them',
      },
      {
        title: 'Showing tethers',
        body: [
          'Press {view.tethers} (or the tether button on the left toolbar) to switch between showing every tether and only those of the selected doors and icons.',
          '- Keys and abilities that a door needs but nothing gives are listed under Keys and abilities with no source in the outliner. Click one to select the doors that need it.',
        ],
        image: '/whats-new/step-6/outliner.png',
        imageAlt: 'The outliner listing a room with its door and icons, loose items, and a key with no source',
      },
    ],
  },
  {
    id: 'step-7',
    title: "What's new: sheets, presets and saving",
    slides: [
      {
        title: 'Your work is saved as you go',
        body: [
          'Every change is saved in this browser about a second later, so closing the tab or reloading loses nothing. Your map is back as you left it.',
          '- A recovery snapshot is also taken every 5 minutes while you edit, and before New, Open or Recover replace the map. The last 20 are kept.',
          '- To get one back, open the world menu (top of the left toolbar) and choose Recover.',
        ],
      },
      {
        title: 'Save and Open',
        body: [
          'Press {file.save} to save the world as a .omnia.json file. The first time, Chrome asks where; after that, {file.save} writes straight to the same file.',
          '- {file.saveAs} saves to a new file, and {file.open} opens one. Older files are upgraded as they open.',
          '- A yellow dot on the world menu means there are changes not yet saved to the file.',
        ],
        image: '/whats-new/step-7/file.png',
        imageAlt: "The world menu with the world's name, its file, and New, Load, Save, Save As and Recover",
      },
      {
        title: 'Map sheets',
        body: [
          'Use the tabs below the map for separate floors or areas. Click + for a new sheet.',
          '- Double-click a tab to rename it, drag tabs to reorder them, and right-click for Duplicate and Delete. All of it can be undone.',
          '- Each sheet keeps its own view and selection while you switch between them.',
        ],
        image: '/whats-new/step-7/sheets.png',
        imageAlt: 'Three sheet tabs below the map, one of them being renamed',
      },
      {
        title: 'Presets',
        body: [
          'Select a room or a group and press {preset.save} to save it as a preset, with its doors, icons, notes and region colours. Type a name and press [Enter].',
          '- Open the drawer with Presets, at the right of the sheet tabs, and drag a card onto the map to place a copy. Doors between its rooms stay connected.',
          '- Keys and abilities its doors and icons use are added to the world if it does not have them yet.',
        ],
        image: '/whats-new/step-7/presets.png',
        imageAlt: 'The presets drawer with three saved rooms, one being dragged onto the map',
      },
      {
        title: 'Sharing presets',
        body: [
          'Export… in the presets drawer saves all of this world\'s presets as a library file. Import… adds a library\'s presets to another world.',
          '- If a name is already taken, the imported preset gets a number, like "Boss arena (2)".',
        ],
      },
    ],
  },
  {
    id: 'step-8',
    title: "What's new: themes, export and the minimap",
    slides: [
      {
        title: 'Themes',
        body: [
          'A theme is the look of the whole map. Pick one in Map settings (click an empty part of the map to see them). Your rooms, colours and regions stay exactly as they are, and changing theme can be undone.',
          '- Classic Draft, the default: the look you have been drawing in, with crisp outlines over see-through fills.',
        ],
        image: '/whats-new/step-8/classic.png',
        imageAlt: 'A map in the Classic Draft theme: crisp outlines in region colours on a dark background',
      },
      {
        title: 'Neon Draft',
        body: ['The same look with a soft glow around every outline.'],
        image: '/whats-new/step-8/neon.png',
        imageAlt: 'The same map in Neon Draft: glowing outlines in region colours',
      },
      {
        title: 'Flat Blocks',
        body: [
          'Solid region colours, white walls wherever two rooms touch, and small icons coloured by kind: enemies red, upgrades green, keys pink.',
        ],
        image: '/whats-new/step-8/flat.png',
        imageAlt: 'The same map in Flat Blocks: solid coloured rooms with white walls between them',
      },
      {
        title: 'Outline',
        body: ['No fills, just thin pale outlines tinted by region, with quieter labels. Good for busy maps.'],
        image: '/whats-new/step-8/outline.png',
        imageAlt: 'The same map in the Outline theme: thin pale outlines and no fills',
      },
      {
        title: 'Export an image',
        body: [
          'Press {file.export}, or choose Export image… in the world menu.',
          '- PNG for slides and sharing, at 1×, 2× or 4×, with a transparent background if you like. SVG stays sharp at any size and opens in design tools, with rooms, doors, icons and text in their own groups.',
          '- Export the whole map, just the selection, or exactly what is on screen, in any theme, with or without the grid. Selection, handles and overlap marks are left out.',
        ],
        image: '/whats-new/step-8/export.png',
        imageAlt: 'The Export image dialog with format, area, theme, grid, scale and background options',
      },
      {
        title: 'Minimap',
        body: [
          'The minimap in the bottom-right corner shows the whole sheet, with a frame around the part on screen.',
          '- Click it to jump there, or drag the frame to move around.',
          '- Press {view.minimap} to hide or show it.',
        ],
        image: '/whats-new/step-8/minimap.png',
        imageAlt: 'The minimap in the corner of the map, with a frame around the part on screen',
      },
    ],
  },
  {
    id: 'v2-step-1',
    title: "What's new: levels inside rooms",
    slides: [
      {
        title: 'Every room has an inside',
        body: [
          'Open a room to see it from the side, as a level. Its outline becomes the walls, and the rooms around it show faintly, so passages line up.',
          '- The next chapter shows how to draw the ground inside it.',
        ],
        image: '/whats-new/v2-step-1/level.png',
        imageAlt: 'The Great Hall open as a level: walls with gaps at its doors, a grid of tiles inside, and the neighbouring rooms faint around it',
      },
      {
        title: 'Opening and going back',
        body: [
          'Select a room and press {level.open}, or choose Open level in the inspector.',
          '- {cancel} or the ← Map button takes you back to the map as you left it.',
          '- Double-clicking a room still edits its parts.',
        ],
        image: '/whats-new/v2-step-1/open.png',
        imageAlt: 'A selected room on the map, with the Open level button in the inspector',
      },
      {
        title: 'Doors are openings',
        body: [
          "The room's doors are real gaps in the walls, labelled with where they lead and the key or ability they need. Its icons show faintly as reminders.",
          '- Walls and doors come from the map: change them there and the level follows.',
        ],
        image: '/whats-new/v2-step-1/doors.png',
        imageAlt: 'A locked door to the Vault and a breakable floor to the Well, each labelled beside its gap in the wall',
      },
      {
        title: 'Tiles',
        body: [
          'One cell of the map is 4 × 4 level tiles. Change that for the whole world here or in Map settings, from 1 to 16. The grid is redrawn and nothing you have drawn moves.',
          '- Stronger lines mark the cells of the map. {grid.toggleVisible} hides the grid and {grid.toggleSnap} turns snapping on or off, as on the map.',
        ],
        image: '/whats-new/v2-step-1/tiles.png',
        imageAlt: 'The inspector of an open level: tiles in each map cell, the grid settings, and the list of openings',
      },
    ],
  },
  {
    id: 'v2-step-2',
    title: "What's new: drawing ground",
    slides: [
      {
        title: 'Draw the ground',
        body: [
          'Open a room and the toolbar now has tools for its level: blocks, slopes, thin platforms and an eraser.',
          '- Pieces that touch look like one solid mass, but each stroke stays a piece you can pick up and change.',
        ],
        image: '/whats-new/v2-step-2/terrain.png',
        imageAlt: 'A hall with ground, two slopes, a sloped ceiling and three thin platforms',
      },
      {
        title: 'Blocks and the eraser',
        body: [
          'Press {tool.block} and drag to fill a box of tiles, or click for one tile. Hold [Shift] and drag to paint tile by tile.',
          '- {tool.eraser} is the eraser: drag to cut tiles away, or hold [Shift] to cut a box.',
        ],
        image: '/whats-new/v2-step-2/blocks.png',
        imageAlt: 'A block being drawn as a box, with its size in tiles beside it',
      },
      {
        title: 'Slopes and platforms',
        body: [
          'Press {tool.slope} and drag from the bottom of a slope to its top, at any length and steepness. It is solid underneath; {terrain.flip} makes it a sloped ceiling.',
          '- Press {tool.platform} and drag sideways for a thin platform you can jump up through.',
        ],
        image: '/whats-new/v2-step-2/slopes.png',
        imageAlt: 'A slope being drawn up from the floor, with its size in tiles beside it',
      },
      {
        title: 'Change what you drew',
        body: [
          'Press {tool.select}, then click a piece to move it, or to resize a block or platform. Drag on empty space to select several, and hold [Alt] while dragging to make a copy.',
          '- Copy and paste work between levels, too.',
          '- {cancel} puts the tool down, then clears the selection, then goes back to the map.',
        ],
        image: '/whats-new/v2-step-2/select.png',
        imageAlt: 'A selected block with resize handles, and its buttons in the inspector',
      },
      {
        title: 'If the room changes shape',
        body: [
          'Ground stays where you drew it. If the room shrinks on the map, whatever is left outside is kept and hatched in red, and the inspector counts it.',
          '- Merging rooms joins their levels. Detaching a part takes its ground along.',
        ],
        image: '/whats-new/v2-step-2/outside.png',
        imageAlt: 'Ground hatched in red beyond the wall of a room that was made smaller',
      },
    ],
  },
  {
    id: 'v2-shapes',
    title: "What's new: reshaping ground",
    slides: [
      {
        title: 'Reshape a slope by its points',
        body: [
          'Slopes are now free shapes. Press {tool.select}, click one, and drag any of its points.',
          '- Points land on the tile grid. Hold [Mod] while dragging to put one anywhere.',
          '- A shape can’t cross itself: the point stops at its last good spot.',
        ],
        image: '/whats-new/v2-shapes/points.png',
        imageAlt: 'A selected slope with a point at each corner and a small dot on each edge',
      },
      {
        title: 'Add and remove points',
        body: [
          'Drag a small dot between two points to pull out a new one. A ramp becomes a hill, a jagged ceiling or a boulder.',
          '- To remove a point, click it and press [Delete]. A shape keeps at least three.',
          '- [Shift]+click selects several points, to drag or nudge together.',
        ],
        image: '/whats-new/v2-shapes/hill.png',
        imageAlt: 'A slope pulled into a hill with seven points, two of them selected',
      },
      {
        title: 'Blocks can do it too',
        body: [
          'Select a block and choose Edit points in the inspector to turn it into a shape.',
          '- Blocks with a hole in them can’t be turned into one shape.',
        ],
        image: '/whats-new/v2-shapes/block.png',
        imageAlt: 'A block turned into a shape, with its points listed in the inspector',
      },
    ],
  },
  {
    id: 'v2-step-3',
    title: "What's new: drawing freehand",
    slides: [
      {
        title: 'Draw ground by hand',
        body: [
          'Switch from Tiles to Freehand at the top of a level, or press {grid.toggleSnap}. Then press {tool.block} and draw round the ground you want, like a pencil on paper.',
          '- Let go and it is joined up, filled in, smoothed and trimmed to the room.',
          '- The switch changes how you draw, never what is already there. One level can use both.',
        ],
        image: '/whats-new/v2-step-3/draw.png',
        imageAlt: 'A cave floor being drawn by hand, faintly filled, with a dashed line where it will close',
      },
      {
        title: 'Every tool goes off the grid',
        body: [
          'With Freehand on, slopes and platforms go anywhere, and pieces and points move freely.',
          '- Hold [Mod] to swap for one drag: off the tiles while on Tiles, or back on them while on Freehand.',
        ],
        image: '/whats-new/v2-step-3/toggle.png',
        imageAlt: 'The bar over a level with Freehand chosen, above ground drawn by hand',
      },
      {
        title: 'Rounded or sharp',
        body: [
          'Double-click a point to round it off or make it sharp. Round points are circles, sharp ones are squares.',
          '- It works on slopes too, and on blocks after Edit points.',
          '- The inspector can round or sharpen every point at once.',
        ],
        image: '/whats-new/v2-step-3/round.png',
        imageAlt: 'A ledge with two rounded points and sharp corners, selected',
      },
      {
        title: 'Cut through anything',
        body: [
          '{tool.eraser} now cuts slopes and shapes too, instead of taking them away whole. Cut right through one and it becomes two pieces.',
          '- With Freehand on it is a round brush. Set its size at the top of the level.',
          '- Hold [Shift] to cut a box.',
        ],
        image: '/whats-new/v2-step-3/erase.png',
        imageAlt: 'A round tunnel being erased through solid ground',
      },
    ],
  },
  {
    id: 'v2-step-3b',
    title: "What's new: levels on the map",
    slides: [
      {
        title: 'See every level at once',
        body: [
          'The world map now shows the ground and platforms inside each room, so you can see which rooms are designed and how they line up.',
          '- Terrain moves with its room, and follows the layer it is on.',
          '- To change a level, select its room and press {level.open}, as before.',
        ],
        image: '/whats-new/v2-step-3b/map.png',
        imageAlt: 'A map of connected rooms in three colours, with ground, slopes and platforms showing inside most of them',
      },
      {
        title: 'Show or hide levels',
        body: [
          'Press {view.levels}, or the button above the minimap one on the left toolbar, for the plain map.',
          '- Image exports follow the switch: levels are in the picture when they are on the map.',
          '- Zoomed far out, levels fade away once rooms are too small to read.',
        ],
        image: '/whats-new/v2-step-3b/plain.png',
        imageAlt: 'The same map with levels hidden: plain rooms, doors and names',
      },
    ],
  },
  {
    id: 'v2-step-4a',
    title: "What's new: surfaces, items and the player",
    slides: [
      {
        title: 'Ground with a type',
        body: [
          'With the Ground tool ({tool.block}), pick what to draw from the bar at the top, or press [1] to [6]: solid, kill, water, breakable, crumbling or bumper.',
          '- Every type draws on tiles or freehand, keeps its points, and can be erased.',
          '- Thin platforms ({tool.platform}) can be solid, breakable or crumbling.',
        ],
        image: '/whats-new/v2-step-4a/surfaces.png',
        imageAlt: 'A level with a spiked kill floor, a pink bumper, water with a current and a cracked wall, under the bar of ground types',
      },
      {
        title: 'Change your mind later',
        body: [
          'Select any piece of ground and choose another type in the inspector, or press [1] to [6].',
          '- Water can have a current: choose which way it runs.',
        ],
        image: '/whats-new/v2-step-4a/current.png',
        imageAlt: 'Selected water with arrows running to the right, and its type and current in the inspector',
      },
      {
        title: 'Items',
        body: [
          'Press {tool.item} in a level, choose an item and click to place it. Items can have a name and give a key or ability; a lock can ask for one.',
          '- Show on the map makes an item a map icon too. It is off to begin with.',
          '- The icons a room already has on the map are here as well. Each has its own place in the level, so moving it here leaves the map alone. Deleting it here removes it from the map too.',
        ],
        image: '/whats-new/v2-step-4a/items.png',
        imageAlt: 'The bar of items over a level with an ability on a ledge, a lock and an exit',
      },
      {
        title: 'The player, for scale',
        body: [
          'Press {tool.figure} and click to stand a player figure anywhere, as many as you like.',
          '- Player height in the inspector sets how tall they are, in tiles, in every level of the world.',
        ],
        image: '/whats-new/v2-step-4a/player.png',
        imageAlt: 'Stick figures standing on ledges, platforms and a bumper in a level',
      },
      {
        title: 'All of it on the map',
        body: ['Surfaces show on the world map in their own colours, and items as small dots. Player figures stay in the level.'],
        image: '/whats-new/v2-step-4a/map.png',
        imageAlt: 'Three connected rooms on the map with red, blue, brown and pink surfaces and white dots for items',
      },
    ],
  },
  {
    id: 'v2-step-4b',
    title: "What's new: moving things",
    slides: [
      {
        title: 'Things that move',
        body: [
          'Press {tool.moving} in a level, then pick one from the bar or with [1] to [4]: a mover, a rolling object, a trap door or a launch pad.',
          '- Press where it starts and drag to where it goes. A click places one on its own.',
          '- Nothing plays: dashed lines, arrows and faint copies show the whole movement at once.',
        ],
        image: '/whats-new/v2-step-4b/things.png',
        imageAlt: 'A level with a ball rolling down a slope, a platform with a path and a block going in a loop, under the bar of moving things',
      },
      {
        title: 'Paths have stops',
        body: [
          'Select a mover or a rolling object to see its path. Drag a square point to move a stop, or a small dot to add one.',
          '- The dot past the end carries the path on.',
          '- Click a stop and press {edit.delete} to remove it. Drag the thing by its side to move all of it.',
        ],
        image: '/whats-new/v2-step-4b/path.png',
        imageAlt: 'A selected platform with square points at its three stops and small dots between them and past the end',
      },
      {
        title: 'There and back, or round',
        body: [
          'A mover is a thin platform or a block. In the inspector, choose whether it goes back and forth or in a loop.',
          '- A loop needs three stops.',
          '- A rolling object goes one way, from its first stop to its last. {terrain.flip} turns a path round.',
        ],
        image: '/whats-new/v2-step-4b/loop.png',
        imageAlt: 'A block that travels round four stops, with its size and path choices in the inspector',
      },
      {
        title: 'Trap doors and launch pads',
        body: [
          'Drag a trap door from its hinge to its other end. A faint copy shows it open.',
          '- For a launch pad, drag to where it throws the player. Later, drag the point at the end of its arrow to aim again.',
          '- {terrain.flip} swaps the hinge, or points the arrow the other way.',
        ],
        image: '/whats-new/v2-step-4b/pad.png',
        imageAlt: 'A trap door over a shaft, and a selected launch pad with an arrow up to a high ledge',
      },
      {
        title: 'On the map too',
        body: ['On the world map, moving things show as outlines where they start. Their paths stay in the level.'],
        image: '/whats-new/v2-step-4b/map.png',
        imageAlt: 'Three connected rooms on the map with yellow outlines for platforms, a ball, blocks, trap doors and launch pads',
      },
    ],
  },
  {
    id: 'v2-step-5',
    title: "What's new: jumps, routes and callouts",
    slides: [
      {
        title: 'Explain your level',
        body: [
          'Draw over a level to show how it plays: the jumps, the way through, what happens where, and why.',
          '- This is markup. It is not part of the ground, so the eraser leaves it alone.',
          '- It stays in the level and does not show on the world map.',
        ],
        image: '/whats-new/v2-step-5/level.png',
        imageAlt: 'A level with a numbered green route, a dotted secret route, a dashed return route, two jump arcs and three callouts',
      },
      {
        title: 'Jump arcs',
        body: [
          'Press {tool.arc}, then drag from take-off to landing. The label counts the tiles across and up.',
          '- Drag the point at the top to make the jump higher, lower or more lopsided.',
          '- Drag either end to move it. {terrain.flip} turns the jump round.',
          '- A tick or a cross shows whether your character can make the jump.',
        ],
        image: '/whats-new/v2-step-5/jump.png',
        imageAlt: 'A selected jump arc onto a platform, with points at its ends and top and a label with its size',
      },
      {
        title: 'Routes',
        body: [
          'Press {tool.route} and drag along the way the player goes. Letting go tidies your stroke into a smooth line with arrows.',
          '- [1] to [3] pick an intended, secret or return route.',
          '- To change it, go back to {tool.select}: drag a point to move it, or a small dot to add one. Double-click a point to round or sharpen it.',
          '- {terrain.flip} turns the route round.',
        ],
        image: '/whats-new/v2-step-5/route.png',
        imageAlt: 'The bar with the three kinds of route, over a green intended route and a selected secret one',
      },
      {
        title: 'Numbered beats',
        body: [
          'With the Route tool, click a route to add a beat: a moment worth pointing out. Say what happens in the inspector.',
          '- Beats number themselves along the route, and again when you add, move or delete one.',
          '- Drag a beat to slide it along. Click it and press {edit.delete} to remove it.',
        ],
        image: '/whats-new/v2-step-5/beats.png',
        imageAlt: 'A route with four numbered beats, and the list of their texts in the inspector',
      },
      {
        title: 'Callouts and ideas',
        body: [
          'Press {tool.callout}, press on the spot you mean, drag to where the text goes, and type.',
          '- Double-click a callout to change its text. Drag either end of its line to move it.',
          '- Turn on Idea in the inspector for something you might do instead.',
        ],
        image: '/whats-new/v2-step-5/callouts.png',
        imageAlt: 'A callout that points at spikes, and a dashed one marked Idea that points at a key',
      },
      {
        title: 'See the plain level',
        body: [
          'Press {view.markup} to hide all the markup, and again to bring it back. There is a button for it on the left too.',
          '- Hidden markup cannot be selected.',
          '- Picking one of the markup tools shows it again.',
        ],
        image: '/whats-new/v2-step-5/hidden.png',
        imageAlt: 'The same level with its markup hidden',
      },
    ],
  },
  {
    id: 'v2-step-6a',
    title: "What's new: triggers and wires",
    slides: [
      {
        title: 'Show what sets off what',
        body: [
          'Levels now have triggers, and wires that lead from them to what they set off.',
          '- A plus on an item means it only appears when something sets it off.',
          '- A wire is a note for you. Nothing moves, and doors on the map stay as they are.',
        ],
        image: '/whats-new/v2-step-6a/level.png',
        imageAlt: 'A level with a lever, a pressure plate and a trigger area, wired to a lift, a trap door, a key, an enemy and a door',
      },
      {
        title: 'Place a trigger',
        body: [
          'Press {tool.logic}, then [1], [2] or [3] to pick a kind.',
          '- Lever: click where it stands.',
          '- Pressure plate: click the floor it sits on.',
          '- Area: drag a box the player walks into.',
        ],
        image: '/whats-new/v2-step-6a/triggers.png',
        imageAlt: 'The bar with the three kinds of trigger, over a lever, a pressure plate and an area',
      },
      {
        title: 'Draw a wire',
        body: [
          'With the same tool, drag from a trigger to what it sets off. Everything it can lead to lights up.',
          '- Movers and rolling objects start moving, trap doors and doors in the wall open, and launch pads switch on.',
          '- An item can start a wire too, such as a boss whose defeat opens a door.',
          '- Ground cannot be wired. Use a trap door or a mover there.',
        ],
        image: '/whats-new/v2-step-6a/wire.png',
        imageAlt: 'A wire being dragged from a lever to a lift, with the lift, a trap door and two items lit up',
      },
      {
        title: 'Say when, and see both ends',
        body: [
          'Select a trigger to list what it sets off, or a target to list what sets it off. Click a name to go to it.',
          '- Each wire can have a short text, such as "after 3 seconds".',
          '- Wires follow what they join. Deleting either end deletes its wires, and undo brings them back.',
        ],
        image: '/whats-new/v2-step-6a/inspector.png',
        imageAlt: 'A selected pressure plate, with the trap door and the key it sets off listed in the inspector',
      },
      {
        title: 'On the map, and out of the way',
        body: [
          'Levers and pressure plates show as small marks on the world map. Areas and wires stay in the level.',
          '- {view.markup} now hides wires and areas along with the markup.',
        ],
        image: '/whats-new/v2-step-6a/map.png',
        imageAlt: 'The same room on the map, with small blue marks for the lever and the pressure plate',
      },
    ],
  },
  {
    id: 'v2-step-6b',
    title: "What's new: camera zones",
    slides: [
      {
        title: 'Show what the camera does',
        body: [
          'Levels now have camera zones: boxes that say how the camera behaves while the player is inside.',
          '- Follow has a single line. The camera follows the player and never shows past the box.',
          '- Fixed has a double line. The camera holds one still view.',
          '- A zone is a note for you. Nothing moves on screen.',
        ],
        image: '/whats-new/v2-step-6b/level.png',
        imageAlt: 'A level with a follow zone over its hall and a fixed zone round the boss room',
      },
      {
        title: 'Draw a zone',
        body: [
          'Press {tool.camera}, then [1] for Follow or [2] for Fixed.',
          '- Drag a box for a zone of any size.',
          '- Click for a zone of exactly one screen. A dashed box shows where it will go.',
        ],
        image: '/whats-new/v2-step-6b/draw.png',
        imageAlt: 'The bar with the two kinds of camera zone, and a dashed box of one screen round the boss room',
      },
      {
        title: 'See one screen',
        body: [
          'Click the edge of a zone, or the tag in its corner, to select it. A dashed box shows how much the player sees at once.',
          '- Drag the handles to resize the zone, and name it in the inspector.',
          '- Clicking inside a zone picks what is in it, never the zone.',
        ],
        image: '/whats-new/v2-step-6b/view.png',
        imageAlt: 'A selected follow zone with a dashed box of one screen in the middle, and its kind and name in the inspector',
      },
      {
        title: 'Set the camera size',
        body: [
          'One screen is 32 × 18 tiles to begin with. Change it under Camera view in the inspector, for every level at once.',
          '- A Follow zone smaller than one screen gets a warning, as the camera would show past it.',
          '- {view.markup} hides zones along with markup, wires and areas. They never show on the world map.',
        ],
        image: '/whats-new/v2-step-6b/size.png',
        imageAlt: 'A follow zone smaller than one screen, with a red dashed box round it and a warning in the inspector',
      },
    ],
  },
  {
    id: 'v2-step-7a',
    title: "What's new: trace photos",
    slides: [
      {
        title: 'Draw over a paper sketch',
        body: [
          'Put a photo of a sketch in a level and draw the real thing over it.',
          '- Drag a picture onto the open level, paste it, or press Add photo in the inspector.',
          '- It sits behind the grid and the ground, and a level can have several.',
          '- Photos are only for you. They never show on the world map or in exported pictures.',
        ],
        image: '/whats-new/v2-step-7a/level.png',
        imageAlt: 'A level with a pencil sketch behind it, the left half already drawn over',
      },
      {
        title: 'Line it up',
        body: [
          'A new photo is ready to adjust. Drag it to move it, or drag a corner to resize it.',
          '- The arrow keys move it a quarter of a tile at a time, and Turn gives it a quarter turn.',
          '- Press Done or {cancel} when it fits. Clicks then go straight through it, so it never gets in the way.',
          '- Press Adjust to change it again.',
        ],
        image: '/whats-new/v2-step-7a/adjust.png',
        imageAlt: 'A sketch being lined up with its room, and its controls in the inspector',
      },
      {
        title: 'Check your drawing against it',
        body: [
          'Opacity sets how strongly a photo shows. While adjusting, In front of the ground puts it over what you have drawn.',
          '- {view.photos} shows or hides every photo.',
          '- Photos are saved in your world file, shrunk so each usually adds about half a megabyte or less.',
        ],
        image: '/whats-new/v2-step-7a/front.png',
        imageAlt: 'The sketch showing over the ground, with its pencil lines along the edges',
      },
    ],
  },
  {
    id: 'v2-step-7b',
    title: "What's new: level presets",
    slides: [
      {
        title: 'Save a piece of a level',
        body: [
          'A jump puzzle, a trap or a neat bit of ground can now be saved and used again.',
          '- Select the pieces and press {preset.save}. Type a name and press [Enter].',
          '- Wires between the pieces are saved too, with any keys and abilities they use.',
          '- Trace photos are left out.',
        ],
        image: '/whats-new/v2-step-7b/save.png',
        imageAlt: 'A pit and two platforms selected in a level, and their new preset being named in the drawer',
      },
      {
        title: 'Drag it into any level',
        body: [
          'Drag a card from the drawer into the open level. It snaps to the tiles, and {edit.undo} takes it out again in one step.',
          '- A preset stays inside the room if it fits.',
          '- Hold [Mod] to place it off the tiles, or on them if you are drawing freehand.',
          '- A key or ability this world does not have is added with it.',
        ],
        image: '/whats-new/v2-step-7b/drag.png',
        imageAlt: 'A spike pit being dragged from the drawer into a gap in the ground',
      },
      {
        title: 'Find and share them',
        body: [
          'Presets in the bar above a level opens the drawer. In a level it lists pieces of levels, and on the map it lists rooms.',
          '- Double-click a name to change it.',
          '- Export… saves both kinds in one file, and Import… adds them to another world.',
        ],
        image: '/whats-new/v2-step-7b/cards.png',
        imageAlt: 'The drawer inside a level with three presets: a spike pit, a trap door and a climb',
      },
    ],
  },
  {
    id: 'v2-step-7c',
    title: "What's new: neighbours and level pictures",
    slides: [
      {
        title: 'See the levels next door',
        body: [
          'Press {view.neighbours} in a level to draw the levels its doors lead to, dimmed, so floors and doorways can be lined up.',
          '- You see their ground, items and moving things. Routes, notes, wires and camera zones stay in their own level.',
          '- Neighbours in the bar above the level does the same.',
        ],
        image: '/whats-new/v2-step-7c/neighbours.png',
        imageAlt: 'An open level with the levels on its left and right drawn dimmed, their floors meeting at the doors',
      },
      {
        title: 'Go straight to one',
        body: [
          'With the Select tool, double-click a dimmed level to open it. The view stays where it is, so you can work your way through a world.',
          '- You only ever change the level that is open.',
          '- [Esc] goes back to the map.',
        ],
        image: '/whats-new/v2-step-7c/switch.png',
        imageAlt: 'The level on the right now open and bright, and the first one dimmed',
      },
      {
        title: 'Export a level as a picture',
        body: [
          '{file.export} now works in a level too: PNG or SVG, in any theme, with or without the grid.',
          '- Choose the whole level, the selected pieces or the current view.',
          '- Markup and wires, camera zones and neighbours each have a switch.',
          '- Trace photos are never in the picture.',
        ],
        image: '/whats-new/v2-step-7c/export.png',
        imageAlt: 'The Export image window over a level, with its new switches',
      },
    ],
  },
  {
    id: 'v3-step-1',
    title: "What's new: play your levels",
    slides: [
      {
        title: 'Play a level',
        body: [
          'Open a level and press {level.play}, or Play in the bar above it, to run through it with a test character.',
          '- It starts at the player figure ({tool.figure}), or just inside a door if there is none.',
          '- Playing never changes your world. [Esc] or Stop brings you back to the level as you left it, or to the level of the room you have walked into.',
        ],
        image: '/whats-new/v3-step-1/button.png',
        imageAlt: 'The Play button in the bar above an open level',
      },
      {
        title: 'Run, jump and slide',
        body: [
          'Move with the arrow keys or [A] and [D], and jump with [Space]. Hold it for a higher jump.',
          '- Hold [Shift] to run. Running off the top of a ramp launches you.',
          '- You can stand on slopes up to about 50°. You slide down steeper ones.',
          '- Thin platforms catch you from above. Hold [↓] to drop through.',
          '- A gamepad works too: the stick, A to jump and the right trigger to run.',
        ],
        image: '/whats-new/v3-step-1/jump.png',
        imageAlt: 'The character in the air after running off a curved ramp, with thin platforms ahead',
      },
      {
        title: 'Start from anywhere',
        body: [
          'Click anywhere while playing to put the character there. That is also where it comes back to.',
          '- Kill floors send you back at once, and [R] does the same whenever you like.',
          '- The camera shows one view, follows you, and obeys the Follow and Fixed zones of the level.',
          '- Moving things, triggers and other special ground do nothing yet. They come alive in later steps.',
        ],
        image: '/whats-new/v3-step-1/anywhere.png',
        imageAlt: 'The character walking up a slope at the far end of the level',
      },
    ],
  },
  {
    id: 'v3-step-2',
    title: "What's new: make the character yours",
    slides: [
      {
        title: 'The character panel',
        body: [
          'Press {view.character} in a level, or while playing it, for the test character\'s settings: speed, jump height and distance, acceleration and friction.',
          '- While you play, dragging a slider changes the character under you. Letting go saves it.',
          '- {edit.undo} takes a change back. While playing it only undoes the character, never your level.',
          '- Copy a profile to keep several characters in one world, and pick the one to play with.',
        ],
        image: '/whats-new/v3-step-2/panel.png',
        imageAlt: 'A level being played, with the character panel open beside it',
      },
      {
        title: 'Test with what the player has',
        body: [
          'Switch Run or Jump off, or link them to an ability of your world.',
          '- Untick an ability under Player has, and every move linked to it stops working. That is the room as a player without it would find it.',
          '- More moves come in the next steps: wall slide and jump, climbing, double jump, dash and glide, then swimming.',
        ],
        image: '/whats-new/v3-step-2/abilities.png',
        imageAlt: 'The Abilities and Player has lists, with Jump linked to an ability the player does not have',
      },
      {
        title: 'Falls that hurt',
        body: [
          'Turn on Fall damage and a health bar appears while you play.',
          '- Falls up to the safe height do nothing, and one of the deadly height takes everything. In between, the harm grows evenly.',
          '- Landing on a slope that runs your way hurts less.',
          '- With no health left you respawn with a full bar.',
        ],
        image: '/whats-new/v3-step-2/fall.png',
        imageAlt: 'The character just after a long fall, with part of the health bar gone',
      },
    ],
  },
  {
    id: 'v3-step-3a',
    title: "What's new: walls and air",
    slides: [
      {
        title: 'Slide down walls and jump off them',
        body: [
          'Hold towards a wall while you fall to slide down it slowly. Press jump there to kick up and away.',
          '- Two walls facing each other can be climbed by jumping between them.',
          '- One wall alone cannot: you never gain height by coming back to it. A plain wall is a real barrier.',
          '- Both moves are on to begin with. Switch them off in the character panel ({view.character}).',
        ],
        image: '/whats-new/v3-step-3a/walls.png',
        imageAlt: 'The character sliding down the wall of a shaft',
      },
      {
        title: 'Double jump and dash',
        body: [
          'Switch these on under Abilities. Each move that is on shows its own settings.',
          '- Double jump: press jump again in the air. It comes back when you land or reach a facing wall.',
          '- Dash: press [X] or [J] for a burst sideways, without falling. You get one in the air until you land or touch a wall.',
          '- You set the length of a dash in tiles, so you can plan gaps around it.',
        ],
        image: '/whats-new/v3-step-3a/dash.png',
        imageAlt: 'The character dashing across a gap, with the Abilities list beside it',
      },
      {
        title: 'Glide',
        body: [
          'With Glide on, press jump in the air and keep holding to float down.',
          '- Holding an ordinary jump does not glide, so your jumps stay as far as you set them.',
          '- With double jump on as well, the same press does both: up first, then a glide.',
          '- Gliding, or sliding down a wall, makes a long fall safe.',
        ],
        image: '/whats-new/v3-step-3a/glide.png',
        imageAlt: 'The character gliding down past a thin platform',
      },
    ],
  },
  {
    id: 'v3-step-3b',
    title: "What's new: climbing and stamina",
    slides: [
      {
        title: 'Ground that can be climbed',
        body: [
          'Climbable is a new type of ground. Pick it with [7] in the Ground tool, or select ground and press [7].',
          '- It works for blocks and for shapes drawn freehand.',
          '- Plain walls still cannot be climbed, so you decide where the player can go.',
          "- To make a room's own wall climbable, draw a strip of it along the inside.",
        ],
        image: '/whats-new/v3-step-3b/ground.png',
        imageAlt: 'A level with green climbable strips on two walls and a climbable boulder, under the bar of ground types',
      },
      {
        title: 'Grab and climb',
        body: [
          'While playing, hold [C] or [L] beside climbable ground to hold on, then press up and down to climb.',
          '- Climb past the top and the character pulls itself on to the ledge.',
          '- Jump kicks off the wall when Wall jump is on. Otherwise it lets go.',
          '- On a gamepad, hold the left trigger.',
          '- Climb is on to begin with, and has its own switch and link in the character panel ({view.character}).',
        ],
        image: '/whats-new/v3-step-3b/climb.png',
        imageAlt: 'The character climbing a green strip up the side of a wall',
      },
      {
        title: 'Stamina',
        body: [
          'Running and climbing now use up the bar in the corner. It comes back while you stand or walk on the ground.',
          '- When it is empty the character drops to a walk or loses its grip, until the bar is back to the mark.',
          '- Jumps, dashes and everything else in the air are free.',
          '- Under Stamina you set the size of the bar, and how fast it empties and fills. Infinite stamina switches it off for testing.',
        ],
        image: '/whats-new/v3-step-3b/stamina.png',
        imageAlt: 'The stamina bar in the corner of a level being played, with its settings beside it',
      },
    ],
  },
  {
    id: 'v3-step-4a',
    title: "What's new: swimming and air",
    slides: [
      {
        title: 'Swim in any direction',
        body: [
          'Water you have drawn is now real while playing. Walk or fall in, and swim with the arrow keys, [W] [A] [S] [D] or the stick.',
          '- Let go and the character drifts up to the surface.',
          '- A fall into water does no harm, and a faster one carries you deeper.',
          '- Puddles too shallow to swim in are only wet ground.',
        ],
        image: '/whats-new/v3-step-4a/swim.png',
        imageAlt: 'The character swimming down through a pool, under a rock that hangs into the water',
      },
      {
        title: 'Up for air',
        body: [
          'Under water the bar in the corner turns blue: it is now your air, for about 10 seconds.',
          '- It fills up again wherever the head is out, in caves too.',
          '- When it is empty there is one second left to reach air. A sprint just before a dive leaves less.',
          '- At the surface, press jump to leap out.',
        ],
        image: '/whats-new/v3-step-4a/surface.png',
        imageAlt: 'The character leaping out of a pool on to the ground beside it',
      },
      {
        title: 'Swimming your way',
        body: [
          'In the character panel ({view.character}), Swim has its own switch, link, speed and buoyancy.',
          '- Buoyancy says whether the character floats up, hangs still or sinks when you let go.',
          '- With Swim off it sinks, walks along the bottom and drowns, so deep water blocks the way.',
          '- Air drain, under Stamina, says how fast the air runs out.',
        ],
        image: '/whats-new/v3-step-4a/settings.png',
        imageAlt: 'The Swim settings in the character panel, beside a character under water with a blue air bar',
      },
    ],
  },
  {
    id: 'v3-step-4b',
    title: "What's new: currents and swim dash",
    slides: [
      {
        title: 'Currents that push',
        body: [
          'Water with a current now carries the character along. Select water, pick which way it runs, and set its Strength.',
          '- More arrows mean a stronger current.',
          '- Stronger than the swim speed, it cannot be swum against, so it works as a one-way passage.',
          '- Whoever cannot swim is pushed along the bottom, and lifted by a strong current upward.',
          '- Currents you drew before are gentle ones.',
        ],
        image: '/whats-new/v3-step-4b/currents.png',
        imageAlt: 'A flooded level with a gentle current and a strong one with many more arrows, and the Strength of the selected water',
      },
      {
        title: 'Swim dash',
        body: [
          'Switch on Swim dash in the character panel ({view.character}), then press [X] or [J] under water for a burst the way you hold.',
          '- It goes in eight directions, or straight ahead when nothing is held.',
          '- Dash up through the surface to leap high out of the water. Leap height says how high.',
          '- It can beat a current that is too strong to swim against.',
          '- It has its own switch and link, so it works without Dash.',
        ],
        image: '/whats-new/v3-step-4b/dash.png',
        imageAlt: 'The character in a swim dash, heading up towards the surface',
      },
      {
        title: 'Water breath',
        body: [
          'With Water breath on, the air never runs out under water.',
          '- Link it to an ability of your world, and long flooded tunnels stay closed until the player finds it.',
          '- Untick the ability under Player has to test the level without it.',
        ],
        image: '/whats-new/v3-step-4b/breath.png',
        imageAlt: 'Swim dash and Water breath in the character panel, beside a character swimming in a flooded tunnel',
      },
    ],
  },
  {
    id: 'v3-step-5a',
    title: "What's new: ground that breaks, crumbles and bounces",
    slides: [
      {
        title: 'Break through',
        body: [
          'Breakable ground, drawn in v2, now breaks while you play. There are two ways:',
          '- Dash into it. Switch on Dash in the character panel ({view.character}), then press [X] or [J].',
          '- Land on it after a long fall: 6 tiles to start with. Break height in the panel changes that.',
          '- The whole piece goes at once. Drawn over solid ground, it leaves a hole there.',
          '- Under water a swim dash breaks it too.',
        ],
        image: '/whats-new/v3-step-5a/break.png',
        imageAlt: 'The character dashing through a cracked wall, which bursts into small bits',
      },
      {
        title: 'Crumbling ground',
        body: [
          'Crumbling ground and platforms shake when they are stood on, and fall away after half a second.',
          '- They fall even if the character has already jumped off.',
          '- [R] puts everything back, and so does dying or clicking somewhere else.',
          '- Nothing you do while playing changes your world.',
        ],
        image: '/whats-new/v3-step-5a/crumble.png',
        imageAlt: 'The character running over a row of crumbling platforms, some of them already falling to bits',
      },
      {
        title: 'Bumpers and Weight',
        body: [
          'Bumpers throw the character off, straight away from their surface. A flat one throws about 6 tiles high.',
          '- They give back the double jump and the dash, as landing does.',
          '- Weight is new in the character panel. A heavier character bounces lower, makes crumbling ground fall sooner and floats less.',
          '- Jumping and falling stay the same at any weight.',
        ],
        image: '/whats-new/v3-step-5a/bumper.png',
        imageAlt: 'The character high above a pink bumper, beside the Weight and Break height settings',
      },
    ],
  },
  {
    id: 'v3-step-5b',
    title: "What's new: movers, rolling objects, trap doors and launch pads",
    slides: [
      {
        title: 'Ride the movers',
        body: [
          'Movers now travel along their paths while you play, and carry the character.',
          '- A jump takes the speed of the mover along, so a lift on its way up helps you jump higher.',
          '- Blocks push the character aside. Being crushed against ground is deadly.',
          '- Thin platforms pick up whoever they pass on their way up. [↓] drops through them.',
          '- Select a mover and change its Speed on the right: 4 tiles a second to start with.',
        ],
        image: '/whats-new/v3-step-5b/ride.png',
        imageAlt: 'The character riding a moving platform over a red pit, with a faint line showing its path',
      },
      {
        title: 'Rolling objects and trap doors',
        body: [
          'Rolling objects follow their path, then start again from the beginning. Touching one is deadly, so jump over it.',
          '- They have a Speed too: 8 tiles a second to start with.',
          '- Trap doors drop open as soon as they are stood on, and close again after 2 seconds.',
          '- A shut trap door also holds from below.',
        ],
        image: '/whats-new/v3-step-5b/danger.png',
        imageAlt: 'The character falling through an open trap door as a large ball rolls towards it',
      },
      {
        title: 'Launch pads',
        body: [
          'Step on a launch pad and it throws the character to the tip of its arrow. Drag that tip in the level to aim.',
          '- It cannot be steered until it gets there, but a dash or a double jump breaks off the flight.',
          '- [R] puts everything back where it started.',
        ],
        image: '/whats-new/v3-step-5b/launch.png',
        imageAlt: 'The character in the air on its way from a launch pad to a high ledge',
      },
    ],
  },
  {
    id: 'v3-step-5c',
    title: "What's new: triggers set things off",
    slides: [
      {
        title: 'Pull a lever',
        body: [
          'Whatever a trigger is wired to now waits for it, and is drawn dim until then.',
          '- Stand beside a lever and press [E], or Y on a gamepad. The key shows over the lever when it is near enough.',
          '- Each pull switches it on or off. Movers and rolling objects stop where they are, and carry on from there.',
          '- With several triggers wired to one thing, any one of them is enough.',
        ],
        image: '/whats-new/v3-step-5c/lever.png',
        imageAlt: 'The character beside a lever with the E key shown over it, and a dim platform waiting over a red pit',
      },
      {
        title: 'Pressure plates and doors',
        body: [
          'A pressure plate works for as long as something stands on it: the character, a moving block or a rolling object.',
          '- Doors in the walls that are wired stay shut until they are set off. The label beside a door says so.',
          '- Trap doors that are wired hold the character, and stay open while the trigger is on.',
          '- Walking out through an open door comes in a later version.',
        ],
        image: '/whats-new/v3-step-5c/plate.png',
        imageAlt: 'The character standing on a pressed plate beside a door marked Open',
      },
      {
        title: 'Areas',
        body: [
          'A trigger area works once, as soon as the character is in it, and stays on. Areas are not shown while you play.',
          '- Launch pads that are wired do nothing until they are set off.',
          '- Items that are wired appear when they are set off, and then stay.',
          '- [R] switches everything off again.',
          '- Draw triggers and wires with the Logic tool ({tool.logic}) inside a level.',
        ],
        image: '/whats-new/v3-step-5c/area.png',
        imageAlt: 'The character running from a large ball that began to roll behind it',
      },
    ],
  },
  {
    id: 'v3-step-5d',
    title: "What's new: items, saves and doors",
    slides: [
      {
        title: 'Pick things up',
        body: [
          'Touch a key, an upgrade or any other pickup to collect it. It counts for this run only, and your world stays as it is.',
          '- An ability switches on the moves linked to it. To try that, untick it under Player has in the Character panel ({view.character}) first.',
          '- A key that lies in the level has to be picked up there. Keys from other rooms go by Player has, which lists keys too now.',
        ],
        image: '/whats-new/v3-step-5d/pickup.png',
        imageAlt: 'The character past a ledge, with a message that it got the Jump Boots and can now use Double jump',
      },
      {
        title: 'Save points',
        body: [
          'Touch a save point, and from then on the character comes back there.',
          '- What you did before saving is kept: things collected, ground broken and levers pulled. What came after is undone.',
          '- A ring shows the save point in use.',
          '- Stop and Play, or a click in the level, starts afresh.',
        ],
        image: '/whats-new/v3-step-5d/save.png',
        imageAlt: 'The character at a save point with a ring round it, and the message Saved here',
      },
      {
        title: 'Doors, locks and wires',
        body: [
          'Reach a door and it says which room it leads to, and what it needs. It shows as open once you have that. Walking through comes in a later version.',
          '- A lock in the level opens when you touch it with its key.',
          '- Items set off what they are wired to: a pickup when collected, a lock when opened, an enemy or boss when touched. Until there is combat, touching one counts as beating it.',
          '- Enemies do no harm yet.',
        ],
        image: '/whats-new/v3-step-5d/door.png',
        imageAlt: 'The character at a locked door, with the message To Garden: needs Red Key',
      },
    ],
  },
  {
    id: 'v3-step-6a',
    title: "What's new: mines, drones and wind",
    slides: [
      {
        title: 'Obstacles',
        body: [
          'A new tool ({tool.obstacle}) adds things that are in the way. Pick one with [1] to [3]:',
          '- Mine: click to place it.',
          '- Patrol drone: drag from where it starts to where it goes. Drag the dot past the end of its path to add a stop, or make it a loop on the right.',
          '- Wind: drag a box, then set its direction and strength.',
          '- They stand still while you edit. A wire can lead to one, which then waits for its trigger.',
        ],
        image: '/whats-new/v3-step-6a/draw.png',
        imageAlt: 'The Obstacles tool in a level with mines, two patrol drones on dashed paths and two boxes of wind',
      },
      {
        title: 'Mines and drones',
        body: [
          'Both are deadly to touch, whatever is left in the health bar.',
          '- A mine that arms when touched is a ring at first. Pass it once and it grows spikes behind you.',
          '- Drones fly through ground, back and forth or in a loop.',
          '- Hazard icons are deadly now too. Enemies and bosses still do no harm.',
          '- Coming back puts them all where they started, also at a save point.',
        ],
        image: '/whats-new/v3-step-6a/mines.png',
        imageAlt: 'The character between a mine that has grown spikes and one that is still a ring, with a drone further on',
      },
      {
        title: 'Wind',
        body: [
          'Wind pushes a little on the ground and much more in the air.',
          '- Upwards, it makes jumps higher and falls softer. A strong one lifts the character off the ground, and carries a glide up.',
          '- A heavy character is moved less. Weight is in the Character panel ({view.character}).',
          '- It does not reach under water, or anyone holding on to a wall.',
        ],
        image: '/whats-new/v3-step-6a/wind.png',
        imageAlt: 'The character rising in a shaft of wind that blows up past a high ledge',
      },
    ],
  },
  {
    id: 'v3-step-6b',
    title: "What's new: crushers, chase drones and turrets",
    slides: [
      {
        title: 'Obstacles that see',
        body: [
          'The Obstacles tool ({tool.obstacle}) has three more. Click to place one:',
          '- [4] Crusher, and choose which way it charges.',
          '- [5] Chase drone.',
          '- [6] Rocket turret.',
          '- Each acts once it sees the player: near enough, with nothing in between. Walls, slopes and moving blocks all hide them.',
          '- A faint outline shows how far each one sees. Change that, its size and its speed on the right.',
        ],
        image: '/whats-new/v3-step-6b/draw.png',
        imageAlt: 'The Obstacles tool in a level with two crushers, a chase drone and a rocket turret, each with a faint outline of how far it sees',
      },
      {
        title: 'Crushers',
        body: [
          'A crusher charges when the character is in front of its spikes. It stops at the first ground, holds for half a second, then goes back slowly.',
          '- Only the side with spikes is deadly. The others are solid: stand on them, or be pushed by them.',
          '- Run past to make it charge, then go while it is on its way back.',
        ],
        image: '/whats-new/v3-step-6b/crusher.png',
        imageAlt: 'The character has just run past under a crusher, which is on its way down, with a second one ahead',
      },
      {
        title: 'Chase drones',
        body: [
          'It flies straight at the character while it sees them, a little slower than a walk, and slides along ground in its way.',
          '- Out of sight, it goes to where it last saw them, looks round for two seconds, and flies home.',
          '- Its eye is open while it hunts.',
        ],
        image: '/whats-new/v3-step-6b/chase.png',
        imageAlt: 'A chase drone with its eye open flies down at the character, with two crushers on the ceiling',
      },
      {
        title: 'Rocket turrets',
        body: [
          'After half a second of clear view it fires a rocket, which keeps turning after the character. The turret itself does no harm.',
          '- Rockets turn slowly and burst on ground, so dodge late or put a wall in between.',
          '- One rocket at a time: the next comes a second and a half after the last one burst.',
        ],
        image: '/whats-new/v3-step-6b/turret.png',
        imageAlt: 'A turret on a ledge has fired a rocket at the character, who stands on a hill',
      },
    ],
  },
  {
    id: 'v3-step-7a',
    title: 'Run trails and jump checks',
    slides: [
      {
        title: 'See where you went',
        body: [
          'Each attempt leaves a line behind while you play, with a cross where you died. After Stop the lines stay, so you can move a ledge to fit a jump you just made.',
          '- The last five attempts show, the newest the clearest.',
          '- {trails.clear} clears them, and {view.markup} hides them with the other markup. They also go when you play again.',
          '- They are never saved and never show in exported pictures.',
        ],
        image: '/whats-new/v3-step-7a/trails.png',
        imageAlt: 'A level with three lines from the figure over a gap: two end in a red cross on spikes, and the clearest one lands on the middle ledge',
      },
      {
        title: 'Can this jump be made?',
        body: [
          'Your character tries out every jump arc you draw, in the real level. A tick means it got there. A red arc with a cross means it did not.',
          '- Select an arc to see why, such as “Needs Double jump or Dash”.',
          '- It uses the moves that are on in the Character panel and ticked under Player has.',
          '- Arcs are checked again when you change the ground or the character.',
          '- Only the two ends count, not the shape of the line.',
          '- A cross is not proof. The character tries many ways, but not all, and moving things stand still.',
        ],
        image: '/whats-new/v3-step-7a/checks.png',
        imageAlt: 'Three jump arcs: one over a short gap with a tick, and two red ones with a cross, with the reason in the side panel',
      },
      {
        title: 'How far can it get?',
        body: [
          'Press {tool.arc} and drag. While you do, the ground the character could land on from there lights up, with a faint outline round everywhere it can get.',
          '- Drag to a lit spot for a jump that works, or just past it for one that needs a new ability.',
        ],
        image: '/whats-new/v3-step-7a/reach.png',
        imageAlt: 'An arc being drawn over a gap, with the ground on both sides lit up and a faint dome round it',
      },
    ],
  },
  {
    id: 'v3-step-7b',
    title: 'The sample level',
    slides: [
      {
        title: 'A finished level to play',
        body: [
          'Choose Sample level in the start menu, then press [Return]. It is a course over three floors, from easy to hard.',
          '- It has at least one of every kind of piece, with a short note beside most of them. The notes show while you edit, not while you play.',
          '- The character has every ability but one: Deep Breath, which lies at the bottom of the pool.',
          '- To get to the start menu, open the menu at the top left and choose Main menu. The world you have open is kept in Recover.',
        ],
        image: '/whats-new/v3-step-7b/rocket.png',
        imageAlt: 'The sample level being played: the character jumps from one low wall to the next while a rocket from a turret comes after it',
      },
      {
        title: 'Take it apart',
        body: [
          'The sample level is an ordinary level, so you can change anything in it and play it again.',
          '- Move a ledge and see whether the jump arcs still work.',
          '- Switch an ability off in the Character panel ({view.character}) and find out where you get stuck.',
          '- {view.markup} hides the notes and routes, and [Esc] goes back to the map.',
          '- Choosing Sample level again opens a fresh one.',
        ],
        image: '/whats-new/v3-step-7b/course.png',
        imageAlt: 'The whole course: spikes, a bumper and tall walls along the top, water, a climbable wall and a slope in the middle, and obstacles along the bottom',
      },
    ],
  },
  {
    id: 'v3.1-step-1',
    title: 'Walk through doors',
    slides: [
      {
        title: 'Into the next room',
        body: [
          'Doors now lead somewhere while you play. Walk, run, jump or fall into an open one and the character comes out in the room behind it, at the same speed.',
          '- Health and stamina carry over.',
          '- A room without a level yet is an empty room with walls, so you can already try the way through.',
          '- [Esc] or Stop opens the level of the room you are in, ready to edit.',
        ],
        image: '/whats-new/v3.1-step-1/door.png',
        imageAlt: 'The character runs along the floor towards an opening in the right wall, labelled “to Sunken Garden”',
      },
      {
        title: 'Through floors and ceilings',
        body: [
          'Step over an opening in the floor to drop through it, and jump or swim up through one in the ceiling.',
          '- After coming up, the opening holds you until you step off it. Press [↓] to drop back down.',
          '- If ground is in the way on the other side, the door stays shut and says so.',
        ],
        image: '/whats-new/v3.1-step-1/opening.png',
        imageAlt: 'The character stands on an opening in the floor, with the words “To Old Well: press down to drop through”',
      },
      {
        title: 'Every kind of door',
        body: [
          'Each door type works as its name says, and a shut one tells you what it needs.',
          '- Open and secret doors always let you through.',
          '- Locked doors need their key, and gates their ability.',
          '- Breakable doors break when you dash into them, or land hard on one in the floor.',
          '- One-way doors only go their own way. Any other door you came in by lets you back.',
          '- A wired door opens once its trigger has set it off. An exit that leads to no room stays shut.',
        ],
        image: '/whats-new/v3.1-step-1/locked.png',
        imageAlt: 'The character stands at a red locked door, with the words “To Vault: needs Red Key”',
      },
      {
        title: 'Rooms remember',
        body: [
          'Collected items, broken ground, opened locks and pulled levers stay as you left them when you come back. Crumbled ground is whole again, and obstacles start afresh.',
          '- Dying or pressing [R] puts you back at the door you came in by, or at a save point touched since. What you did in other rooms is kept.',
          '- Keys and abilities picked up since then are lost again.',
          '- Clicking to start somewhere else, or Stop, puts every room back.',
        ],
        image: '/whats-new/v3.1-step-1/garden.png',
        imageAlt: 'The character has just come in through the left wall of Sunken Garden, with a save point, a key on a ledge and a pool ahead',
      },
    ],
  },
  {
    id: 'v3.1-step-2a',
    title: 'Trails in every room',
    slides: [
      {
        title: 'Your whole way on the map',
        body: [
          'Every room you go through while playing now keeps its own trail. After Stop, go to the map to see your whole way as one line, with a cross where you died.',
          '- Move a room, and its line goes along.',
          '- {view.markup} hides the lines, and {trails.clear} clears them, on the map as well as in a level.',
        ],
        image: '/whats-new/v3.1-step-2a/map.png',
        imageAlt: 'Four rooms on the map with a white line that runs from Gatehouse into Sunken Garden, back again and down into Old Well, and a red cross at the spikes',
      },
      {
        title: 'From level to level',
        body: [
          'Open any level you went through and its lines are there, the newest the clearest. Show the neighbours ({view.neighbours}) to follow them through the doors.',
          '- A room keeps the last five times you were in it. Coming back in or respawning starts a new line.',
          '- The lines now stay until you play again, so you can go from room to room and fix things on the way.',
          '- They are never saved and never show in exported pictures.',
        ],
        image: '/whats-new/v3.1-step-2a/level.png',
        imageAlt: 'The level of Sunken Garden with lines over a pool and a pit of spikes, going on through the door into the neighbouring level',
      },
    ],
  },
  {
    id: 'v3.1-step-2b',
    title: 'A sample world to walk through',
    slides: [
      {
        title: 'Lantern Hollow has levels',
        body: [
          'Choose Sample world in the start menu. All 19 rooms of its first sheet now have a level, joined by their doors.',
          '- Click Lantern Gate, press [Return] to open its level, and [Return] again to play. After Stop, the map shows the way you went.',
          '- You start with neither the Red Key, Wall Climb nor Dash. Each lies somewhere on the way and opens a door you may have passed.',
          '- It is an ordinary world, so change what you like. Choosing Sample world again opens a fresh one.',
        ],
        image: '/whats-new/v3.1-step-2b/map.png',
        imageAlt: 'The map of Lantern Hollow with the ground of every level, and a white line that runs through all 19 rooms',
      },
      {
        title: 'If you get stuck',
        body: [
          'The way starts at Lantern Gate and goes right, then down to Forge Heart. Wall Climb is there.',
          '- Some floors are cracked. Climb up to the ledge beside one and drop onto it from there: the fall breaks the floor.',
          '- The Red Key is under Moss Corridor, and Dash is in Sunken Vault.',
          '- To test a room further on by itself, tick what the player has in the Character panel.',
        ],
        image: '/whats-new/v3.1-step-2b/ledge.png',
        imageAlt: 'The character on a green climbable ledge in Moss Corridor, about to drop onto the cracked floor beside it',
      },
    ],
  },
];

export const LATEST_WHATS_NEW: WhatsNewEntry = WHATS_NEW[WHATS_NEW.length - 1]!;

/** The steps the popup shows: level design (v2) and play mode (v3 and v3.1). The tour covers everything before them. */
export const SHOWN_WHATS_NEW: readonly WhatsNewEntry[] = WHATS_NEW.filter((e) => /^v[23](\.\d+)?-/.test(e.id));

/** Entries added since the last one seen in this browser. */
export function unseenWhatsNew(seen: string | null): readonly WhatsNewEntry[] {
  const at = WHATS_NEW.findIndex((e) => e.id === seen);
  return SHOWN_WHATS_NEW.filter((e) => WHATS_NEW.indexOf(e) > at);
}

export type Token = { kind: 'text'; text: string } | { kind: 'action'; action: string } | { kind: 'key'; text: string };

/** Splits slide text into plain text, keymap actions and literal keys. */
export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  const re = /\{([a-zA-Z.]+)\}|\[([^\]]+)\]/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ kind: 'text', text: text.slice(last, m.index) });
    if (m[1]) out.push({ kind: 'action', action: m[1] });
    else out.push({ kind: 'key', text: m[2]! });
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}
