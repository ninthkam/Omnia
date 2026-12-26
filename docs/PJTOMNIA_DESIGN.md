# Project Omnia — Design Document

> Source of truth for building Omnia. File name: PJTOMNIA_DESIGN.md. Exported from the master design document; diagrams are included as text.

Nov 28, 2026 · @Kam

## Vision & design principles

Omnia is a browser-based sketchpad for drafting 2D game world maps: light enough to think with, solid enough to trust with a big world. It is for planning how a map is laid out and how its rooms connect, before any of it is built in an engine.

The three reference maps set the bar. Our own mockup shows the target look (fused room outlines, region colour, doors as gaps in the wall, icons inside rooms). *3000th Duel* shows a dense, region-coloured map with labelled areas and many small icons. *Hollow Knight* shows the scale to support: hundreds of rooms, organic outlines, and long-distance links drawn as dashed lines.

### Design principles

When two ideas conflict, these decide, in this order.

1. **Quick.** Drawing a room is one drag. Common actions never open a dialog.
2. **Intuitive.** Follow the conventions of familiar editors (handles, layers, shortcuts, undo) so nothing needs learning twice.
3. **Reliable.** Work is never lost: autosave, deep undo, and a versioned file format that old maps always open in.
4. **Upgradable.** Every v1 choice must leave room for diagonals, curves, jagged edges, new door types and new themes without breaking existing maps.
5. **Scales.** A Hollow Knight–sized world stays smooth to pan, zoom and edit.
6. **Ideation first.** v1 is for visual concept work, not engine integration or gameplay simulation.

## Scope

v1 delivers a complete world-map sketching tool built on rectangle-based rooms, for visual ideation only. v2 adds level design inside world rooms, and v3 makes those levels playable. Ideas for later are in the parking lot.

### In scope for v1

- World maps only: one map canvas per sheet, with several sheets per project.
- Rooms built from rectangles that can fuse into one outline, with regions, names, colours, groups and copy/paste.
- User-configurable grid, used either as a background guide or as a snap target.
- Doors and thresholds that attach to walls and link rooms.
- A built-in icon library.
- Layers, undo/redo, saveable preset rooms and groups, autosave.
- Export to PNG and SVG.

### Explicitly out of scope for v1

- Diagonal, curved or jagged room edges (parking lot; the data model must still allow them).
- Export to game engines or tile editors.
- Playable preview, reachability checking or any gameplay logic.
- Multi-user editing, accounts or cloud storage.
- Touch and pen-first interaction (mouse and keyboard first).

## Core data model & glossary

All geometry lives in parts, so adding a new shape type later never touches rooms, doors or the file layout.

**Diagram (data model, text version):**

```
Project (one .omnia.json file)
├── Settings            theme, grid, scale
├── Requirements        named abilities and keys
├── Preset library      saved rooms and groups
└── Map sheet (one or more per project)
    ├── Layer           every item sits on exactly one
    ├── Group           editing only, no map meaning
    ├── Region          name and colour; regions nest
    │   └── Room        name, tags, notes          (region contains room)
    │       └── Part    rectangle in v1            (room is made of parts)
    │                   later shapes plug in here
    └── Placed on the map
        ├── Door        links two rooms (refers to rooms)
        ├── Link        dashed long-distance (parking lot, not in v1)
        ├── Icon        enemies, items, saves
        └── Note        labels, sticky notes
```

In v1 every part is a rectangle. Parts of one room fuse into a single outline, and the outline's wall segments have stable ids so doors can attach to them and follow when a room is resized. A door stores the two rooms it links and where along the wall it sits.

### Glossary

| Term | Meaning |
| --- | --- |
| Project | One saved file: sheets, presets, requirements and settings |
| Map sheet | One canvas, such as a floor or an area of the world |
| Layer | An ordered, lockable, hideable level; every item sits on exactly one |
| Group | Items that move and copy together; no map meaning |
| Region | A named, coloured set of rooms that can nest (a Forest region can contain an Upper Forest region) |
| Room | A named space made of one or more parts |
| Part | One piece of a room's geometry; a rectangle in v1 |
| Door | A threshold in a wall: open, locked, breakable, one-way, secret or gate |
| Link | A dashed connection between two points that are not adjacent, such as a tram (parking lot, not in v1) |
| Requirement | A named ability or key that a locked door or gate asks for |
| Icon | A marker such as an enemy, upgrade, save point or currency |
| Note | A free text label or sticky note |
| Preset | A saved room or group, with its doors and icons, ready to place again |
| Theme | The look: colours, outline weight, fill opacity, wall and icon style |

## Features by area

Everything below is in v1. Items marked *proposed* came from Claude's suggestions and are not yet confirmed. Ideas for later versions are in the parking lot.

### Rooms (units)

- **v1:** Draw a rectangle by dragging. Resize with eight handles, move, nudge, copy, paste, duplicate, rename, recolour.
- **v1:** A room is a set of rectangular parts that fuse into one outline. Shift+drag with a room selected adds a part; *Merge* fuses selected rectangles into one room; *Detach* pulls a part back out.
- **v1:** Overlapping rooms are never silent. Overlaps are flagged on the map (a warning outline and a marker) and listed in the outliner. A setting blocks overlaps entirely, so a room cannot be dropped onto another. Parts of the same room may overlap, since they fuse.
- **v1:** Group and ungroup any items so they move and copy together. A group is an editing convenience; a region (below) carries meaning.
- **v1:** Regions give a name and colour to a set of rooms, and regions nest to any depth (a Forest region can contain an Upper Forest region). A child region inherits its parent's colour unless overridden. Rooms inherit the region colour and can override it. Region names show as map labels.

### Grid and scale

- **v1:** Customisable cell size, major lines every N cells, opacity, colour and line style (lines or dots). The canvas is unbounded by default, with an optional fixed map size.
- **v1:** Two modes: *guide only* (a background aid) or *snap* (units lock to the grid). Snap increment is a full, half or quarter cell. Holding Ctrl/Cmd temporarily flips the mode.
- **v1 (proposed):** The grid unit is abstract. A project setting can optionally map one cell to game pixels, and a movable *screen frame* overlay shows one camera view in cells (default 16 × 9), so room scale can be judged against the game.

### Doors and thresholds

- **v1:** Doors attach to a wall and follow it when the room is resized. They are placed by clicking a wall, with orientation automatic.
- **v1:** A door can connect two rooms (when the walls are shared) or mark a single exit. Connections are stored, so the tool knows the map's structure.
- **v1:** Types: open door, locked door, breakable surface (wall, floor or ceiling), one-way passage, secret passage, ability gate.
- **v1 (proposed):** Locked doors and gates reference a named requirement (for example "Double Jump" or "Red Key") with its own colour.
- **v1 (added during build):** Requirement tethers. An icon can say which key or ability it gives, and a dashed line (which can be switched to all, or only those of the selection, with L) runs from each locked door or gate to the icons that give what it needs. Tethers are worked out from the map and not stored, so they are separate from the dashed long-distance links in the parking lot.

### Icons

- **v1:** Built-in library: enemies, mini-bosses and bosses, upgrades, health and collectibles, keys, tokens, currency, save points, fast travel, shops and NPCs, hazards.
- **v1:** Click to place, resize, recolour, optional label. An icon can attach to a room and moves with it.

### Layers and organisation

- **v1:** Layers with show/hide, lock, reorder, rename and opacity. Default layers: Reference, Rooms, Doors, Icons, Annotations.
- **v1:** A searchable outliner listing regions, rooms and items, with tags.
- **v1 (proposed):** Several map sheets per project, for separate floors or areas.

### Presets

- **v1:** Save any selection (a room, or a group with its doors and icons) as a named preset with a thumbnail. Drag it from the library onto the canvas.
- **v1:** Import and export a preset library as a file.

### Notes and annotations

- **v1 (proposed):** Free text labels and sticky notes on rooms for design rationale.

## Interaction design & shortcuts

Everything common is one gesture or one key, and every shortcut follows standard editor conventions. *Mod* below means Ctrl on Windows and Linux, Cmd on Mac. All keys are proposals to be reviewed.

### Workspace layout

- **Canvas** fills the window: pan, zoom, draw.
- **Toolbar** (left edge): Select, Room, Door, Icon, Text.
- **Layers and outliner** panel (left) and **Inspector** (right). The inspector shows properties for whatever is selected: name, region, colour, door type, icon, grid settings when nothing is selected.
- **Presets** drawer (bottom or side), and a **minimap** for large worlds.

### Navigation and selection

- Mouse wheel zooms at the cursor. Space+drag or middle-drag pans. Trackpad two-finger scroll pans and pinch zooms.
- Click selects; Shift+click adds to the selection; drag on empty space draws a selection marquee. Double-click a room to edit its parts; double-click a group to enter it.
- Snapping priority: grid (when snap is on), then edges and corners of other rooms, then alignment guides. Smart guides and distances appear while dragging.

### Shortcuts

| Action | Shortcut |
| --- | --- |
| Select tool | V |
| Room tool | R |
| Door tool | D |
| Icon tool | I |
| Text tool | T |
| Undo / Redo | Mod+Z / Mod+Shift+Z (also Mod+Y) |
| Copy / Cut / Paste | Mod+C / Mod+X / Mod+V |
| Duplicate | Mod+D, or Alt+drag |
| Group / Ungroup | Mod+G / Mod+Shift+G |
| Merge parts into one room | Mod+E |
| Select all | Mod+A |
| Delete | Delete or Backspace |
| Nudge / nudge by one grid cell | Arrow keys / Shift+Arrow keys |
| Show or hide grid | G |
| Toggle snap to grid | Shift+G |
| Temporarily flip snap | Hold Mod while dragging |
| Fit map to window | Shift+1 |
| Zoom to selection | Shift+2 |
| Save preset from selection | Mod+Shift+P |
| Save | Mod+S |
| Open / Save As | Mod+O / Mod+Shift+S |
| Export image | Mod+Shift+E |
| Search the outliner | Mod+F |
| Show or hide minimap | M |
| Show all or only selected tethers | L |
| Door type (Door tool, or selected doors) | 1 to 6 |
| Cancel current action | Esc |

### Undo and redo

Every gesture is one undo step (a whole drag, a whole paste). Undo covers all edits to the map, including layer and grid changes. History is kept for the whole session, and a history panel can come later.

## Visual style & themes

Omnia looks like the mockup by default: a dark canvas with a faint grid, and rooms drawn as a solid coloured outline over a translucent fill. The look is a *theme*, a bundle of settings applied to the same map data, so one map can be restyled without editing it.

### Default look ("Neon Draft")

- **Canvas:** near-black background, low-opacity grid lines.
- **Rooms:** 2–3 px outline in the region colour, fill at roughly 25–35% opacity, small corner rounding. Fused parts show one continuous outline.
- **Doors:** white bars set into the wall, so they read as gaps in the outline. Locked doors and gates take their requirement's colour.
- **Icons:** crisp white glyphs placed inside rooms.
- **Labels:** bold, uppercase map and region titles, as in the mockup header.
- **App chrome:** dark and minimal so the map stays the brightest thing on screen.

### Alternate themes (proposed)

| Theme | Inspired by | Character |
| --- | --- | --- |
| Neon Draft | Project Omnia mockup | Glowing outlines on dark, translucent fills |
| Flat Blocks | *3000th Duel* map | Solid region fills, white walls between rooms, small coloured icons |
| Outline | *Hollow Knight* map | No fill, thin pale outlines tinted by region, quiet labels |
| Classic Draft | The look Omnia was built with (build step 8) | Neon Draft without the glow; the default for new projects |

### What a theme controls

Background and grid colours, fill opacity, outline weight and glow, wall style between touching rooms, door and icon style, label font and size, and the default region palette. Themes are data, so adding one later does not change the file format.

### Region colour

A default palette of distinct colours is offered, and any colour can be typed or picked. Colour is never the only carrier of meaning: doors and gates also differ by shape, and requirements have labels.

## File format, saving & export

Maps live on the user's machine first: every change is autosaved locally, and a project is one human-readable JSON file that any later version of Omnia can open.

### Saving

- **Autosave:** every change is saved to the browser's local storage within about a second, with a rolling set of recovery snapshots so a crash or closed tab loses nothing.
- **Project file:** *Save* and *Open* read and write a single `.omnia.json` file on disk (Chrome's file-access API, so Save writes straight to the file; other browsers fall back to download and upload). The extension is a working name.
- **Versioned schema:** the file records a schema version, and Omnia migrates older files forward on open. Fields it does not recognise are kept, never dropped.
- **Stable ids:** every item has a permanent id, so presets, door connections and layers survive copy, paste and reordering.
- **Contents:** one file holds all map sheets, layers, regions, rooms, doors, icons, notes, the project's preset library, the grid and scale settings, and the chosen theme.

### Export

| Format | Use | Version |
| --- | --- | --- |
| PNG | Images for slides, documents and sharing; choice of scale and transparent background | v1 |
| SVG | Crisp vector output that stays editable in other design tools | v1 |
| Preset library file | Share saved rooms and groups between projects | v1 |

Every image export can cover the whole map, the current selection or the current view, with the grid on or off and any installed theme applied.

## Technical approach

Omnia is a TypeScript web app that draws to a canvas and keeps all map data in one model that only commands may change.

**Diagram (architecture, text version):**

```
Interface -> Tools -> Commands -> Document model
                                   |-> Renderer  (canvas drawing, reads model + theme)
                                   |-> Storage   (autosave, file I/O, version migration)
                                   '-> Export    (PNG and SVG)
```

Interface: toolbar, panels, inspector, minimap. Tools: select, room, door, icon, text. Commands: every edit is one undoable command. Document model: all map data, no drawing code. Tools issue commands, commands change the model, and everything else only reads it.

The split keeps the three hard requirements cheap to meet: undo and redo (every edit is a command), reliable saving (storage reads the model and nothing else), and later shape types (only the model and renderer learn about a new part type).

### Choices (proposed)

- **Canvas rendering, not page elements.** Hollow Knight–scale maps (hundreds of rooms, thousands of parts) need drawing that does not slow down as the map grows.
- **Visible-only drawing.** Only items inside the current view are drawn, and a spatial index makes clicking and marquee selection fast on large maps.
- **Command-based undo.** Each command knows how to apply and reverse itself; one gesture is one command.
- **Plain data model.** The model is serialisable JSON with no drawing code, so saving, presets and export are simple and safe.
- **Performance target.** Panning, zooming and dragging stay smooth on a stress-test map of Hollow Knight size; the exact numbers are set when the first prototype exists.
- **Development.** Built in Claude Code only after this document is locked, in the build order shown in the Roadmap.

## Roadmap & iteration log

v1 (world maps) and v2 (level design) are built, v3 (play mode) and v3.1 are committed; everything else sits in the parking lot until it is scheduled.

**Diagram (roadmap, text version):**

```
v1 World maps (built) --> v2 Level design (built) --> v3 Play mode --> v3.1 Next update   |   Parking lot (not scheduled)

v1: rooms, grid, doors, icons, layers, undo, presets, saving, PNG and SVG export

v2: levels inside rooms, tiles and freehand, moving things, jump arcs, routes, logic wires, tracing

v3: test character, abilities, stamina, swimming, enemies and obstacles, gamepad

v3.1: walking between levels; combat (idea, still open)

Parking lot: shaped edges on the world map; corridor, split and notch tools;
custom door types and icons; dashed long-distance links; global presets, legend;
world map reference image; variants and version history; PDF and engine export;
reachability check, random maps
```

Nothing is dated. The parking lot holds ideas, including those once planned as v1.1, v1.2 and v2.

### Proposed v1 build order

1. Canvas, pan and zoom, grid and snapping.
2. Rectangle rooms: draw, move, resize, copy and paste, with undo and redo from the start.
3. Parts, merging and outline rendering; regions, names, colours and groups.
4. Layers, outliner and selection tools.
5. Doors, connections and requirements.
6. Icon library.
7. Presets, autosave and file save/open.
8. PNG and SVG export, themes, and a Hollow Knight–size stress-test map.

### Iteration log

| Date | Change |
| --- | --- |
| 2026-12-26 | Updated the Level design (v2) section to match what was built, and added the later build decisions in a Build log tab |
| 2026-12-26 | Added the Play mode (v3) section with a v3.1 follow-up; moved jump checks and play mode out of the parking lot |
| 2026-12-24 | Added the Level design (v2) section; moved level layouts out of the parking lot; parked jump checks and play mode |
| 2026-11-30 | Added the build decisions from steps 1 to 8 to the decision log; the shortcut for Merge is now Mod+E; added Open, Save As, Export, search, minimap, tether and door-type shortcuts, the Classic Draft theme, and requirement tethers |
| 2026-11-29 | Added room labels with an overlay option to the parking lot |
| 2026-11-28 | Added randomly generated maps to the parking lot |
| 2026-11-28 | Moved every feature marked later to the parking lot; the roadmap now commits to v1 only |
| 2026-11-28 | First draft from the kickoff brief, the three reference maps and the answers to the first six questions |

## Level design (v2)

Level design is a second workspace in Omnia for sketching the inside of a world-map room as a side-view platformer level. It is built, and this section describes it as built.

### How it connects to the world map

- A level is the inside of one world room, saved in the same project file.
- Select a room and choose **Open level** in the inspector, or press Enter (double-click stays part editing). The Back button or Esc returns to the map.
- The room’s outline is the level boundary. Its doors appear as openings in the walls, with their type and requirement.
- Keys, abilities and icons are shared. A map icon appears in its level, where it can be placed more exactly without moving on the map. A level item stays in the level unless **Show on the map** is on.
- Neighbouring rooms show faintly so passages line up. The neighbour view (N) draws the levels of connected rooms, dimmed, and double-clicking one opens it.
- The world map shows each room’s ground (Shift+L turns this off).
- Level content moves with its room. If a room shrinks, anything left outside is kept and flagged, never deleted.
- Copying a room copies its level, and deleting a room deletes it (undo brings it back). Merging and detaching keep content where it is.

### Scale and screen

- One world-map square is 4 level tiles by default. It is one setting for the whole world, from 1 to 16.
- Levels have their own camera size, 32 × 18 tiles by default.
- The player figure is 2 tiles tall by default.

### Drawing terrain

A toggle (Shift+G) switches between two ways of drawing. It changes how you draw, not what is already there, so one level can use both.

- **Tiles:** drag to fill a box of ground, hold Shift to paint tile by tile, and drag bottom to top for a slope.
- **Freehand:** draw any outline, which is tidied into a smooth shape. The eraser becomes a round brush.

Slopes and drawn shapes have points that can be moved, added, removed, rounded or left sharp. Touching pieces look like one mass but stay separate pieces.

### Elements and tools

| Tool | Key | What it does |
| --- | --- | --- |
| Ground, slope, platform, eraser | B, S, P, E | Blocks and shapes, slopes, thin jump-through platforms, and cutting |
| Ground types | 1 to 6 | Solid, kill, water with a current, breakable, crumbling, bumper |
| Moving things | M | Movers, rolling objects, trap doors and launch pads, shown still with their paths |
| Items | I | Pickups, save points, locks, exits and other items |
| Player figure | C | A stick figure for scale |
| Jump arcs | J | Dragged from take-off to landing, showing distance and height; not checked |
| Routes | R | Intended, secret and return paths with numbered beats |
| Callouts | T | Notes with leader lines, and alternative ideas tagged Idea |
| Triggers and wires | W | Levers, pressure plates and areas wired to doors, moving things and items |
| Camera zones | Z | Follow or Fixed views |
| Trace photos | U shows or hides | Photos of paper sketches to draw over; never shown on the map or in exports |
| Level presets | ⌘⇧P saves | A jump puzzle or trap saved for reuse, in its own list |

H hides all markup. Inside a level, **Export image** saves a picture of the level.

### Build rules

v2 follows the v1 rules: every edit is an undoable command, older project files are migrated on open, and themes apply to levels.

### v2 build order

All steps are built.

1. Open a level from a room and return; level grid, scale setting, boundary and door openings.
2. Tile terrain and slopes, then slopes as free shapes (added step 2b).
3. Freehand drawing and the toggle, then levels shown on the world map (added step 3b).
4. Special surfaces, items and the player figure (4a), then moving things (4b).
5. Jump arcs, routes, numbered beats and callouts.
6. Triggers and wires (6a), then camera zones (6b).
7. Trace photos (7a), level presets (7b), then neighbour view, level export and a performance test (7c).

## Play mode (v3)

v3 makes levels playable, so a design can be tested with a character. Items marked *proposed* are Claude’s suggestions.

### Playing a level

- Any level you draw can be played, and one sample level shows off every piece.
- Play mode takes keyboard and gamepad.
- *Proposed:* start from any spot, respawn instantly, change settings while playing, and leave a trail showing each run.
- *Proposed:* playing never changes the map. Crumbled floors, collected items and moved platforms reset.
- *Proposed:* the camera shows one screen and obeys the level’s Follow and Fixed camera zones.

### Test character

The feel is inspired by N++: momentum, slopes that launch you, wall jumps and simple controls. It is as tall as the world’s player figure, 2 tiles by default (proposed). A character panel holds the settings.

| Group | Settings |
| --- | --- |
| Movement | Walk speed, run speed, jump height, jump distance, weight; *proposed:* acceleration and friction |
| Water | Buoyancy |
| Stamina | Size of the bar, drain and refill rates |
| Damage | Fall damage on or off |

- *Proposed:* jump height and distance are set in tiles, for a full jump from flat ground. Slopes and momentum can add to it.
- *Proposed:* weight affects floating or sinking, bumpers and crumbling floors, but not jumping or falling, so tuning stays predictable.
- *Proposed:* settings are saved as named character profiles in the project file.

### Abilities

The panel lists every ability with its own toggle for quick testing.

- Run, jump, wall slide, wall jump, climb and swim.
- *Proposed:* swim dash and water breath (from Ori), double jump, dash and glide.
- *Proposed:* each can be linked to a world map ability, so a room can be tested with only what the player has at that point.

### Stamina

One bar serves as air under water and as energy when running. The rules below are *proposed*.

- Running drains it, and an empty bar drops the character to a walk.
- Being under water drains it, and an empty bar means drowning. Water breath stops the drain.
- Climbing drains it too.
- It refills out of water while not running or climbing.
- An infinite stamina toggle is there for testing.
- Because the bar is shared, sprinting just before a dive leaves less air.

### Swimming

The reference is *Ori and the Will of the Wisps*: swimming freely in any direction, a swim dash that can launch out of the water, and a fast entry carrying the character deeper. Water currents push the character.

### Level pieces in play

The pieces drawn in v2 come alive: every ground type, thin platforms, movers, rolling objects, trap doors, launch pads, levers, pressure plates, trigger areas, wires and items.

*Proposed:* reaching a door opening says which room it leads to; walking through arrives in v3.1. Locked doors and ability gates stay shut until the character has collected what they need.

New enemies and obstacles (*proposed*):

| Piece | Behaviour | What it tests |
| --- | --- | --- |
| Mine and toggle mine | Deadly on touch, or armed by the first touch | Precision, route memory |
| Crusher | Charges on sight; only one face kills | Timing and baiting |
| Patrol drone | Follows a path | Rhythm |
| Chase drone | Follows the character | Escape routes |
| Rocket turret | Fires homing rockets once it sees the character | Constant movement |
| Wind | Pushes the character | Air control, weight |

*Proposed:* v3 has no combat; hazards are avoided.

### Next update (v3.1)

- Walk through a door into the next level. This must be in v3.1, and v3 is built so as not to block it.
- Combat. It goes in as an idea; how it works is not yet decided.

### Build rules

- The v1 rules still apply. Character profiles and new pieces are saved data with a migration; a play session is never saved.
- *Proposed:* the simulation runs on a fixed time step, so a jump behaves the same on any computer.
- Play stays at a smooth 60 frames a second.

### Proposed v3 build order

1. Play button and test character: walk, run and jump on all terrain, respawn, camera, keyboard and gamepad.
2. Character panel: settings, ability toggles, profiles and fall damage.
3. Wall slide, wall jump, climbing and stamina.
4. Water: swimming, buoyancy, currents, air and swim dash.
5. Level pieces come alive, including triggers, wires and door openings.
6. Enemies and obstacles.
7. Run trail, jump arcs and gap checks worked out from the character, the sample level and a performance test.

## Decision log, open questions & parking lot

Twenty-four decisions are yours and two are Claude's proposals in the first table, which covers the design phase. All open questions are answered. The build decisions made by Claude Code during v1 follow in the second set of tables, and later ones, including all of v2, are at the end of that section.

### Decision log

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-28 | A room is a set of rectangular parts that fuse into one outline, stored so new part types (diagonal, curved, jagged) can be added later | User |
| 2026-11-28 | Doors connect rooms, so the tool stores the map's structure | User |
| 2026-11-28 | v1 is for visual ideation only; no engine export | User |
| 2026-11-28 | Browser-based first, for quick iteration | User |
| 2026-11-28 | Must handle Hollow Knight–scale worlds | User |
| 2026-11-28 | Grid unit is abstract, with an optional mapping to game pixels and a screen-frame overlay | Claude (user deferred the choice) |
| 2026-11-28 | TypeScript with canvas rendering and command-based undo | Claude (proposed) |
| 2026-11-28 | Room overlaps are flagged by default, with a setting to block them | User (flag or block); default set by Claude |
| 2026-11-28 | Regions nest to any depth, like a Forest region containing an Upper Forest region | User |
| 2026-11-28 | Chrome is the target browser; saving goes straight to a file on disk | User |
| 2026-11-28 | v1 is mouse and keyboard only; tablet and pen support goes in the parking lot | User |
| 2026-11-28 | Omnia stays as the name for now and may become final; the .omnia.json file extension stands | User (file naming left to Claude) |
| 2026-11-28 | Everything marked later moves to the parking lot; only v1 is committed, with the proposed items in v1 kept | User |
| 2026-12-24 | Add level design as v2: a second workspace where a world room is opened and its inside designed | User |
| 2026-12-24 | Levels are side view only | User |
| 2026-12-24 | Terrain can be drawn as snapped tiles or freehand, with a toggle between them | User |
| 2026-12-24 | Jump arcs are drawn by hand at first; jump checks come later | User |
| 2026-12-24 | One level per room, with a view of neighbouring rooms together | User (accepted Claude's recommendation) |
| 2026-12-26 | v3 adds play mode: a test character inspired by N++ that can also climb and swim | User |
| 2026-12-26 | Start with one room at a time; walking into the next level must be in the next update (v3.1) | User |
| 2026-12-26 | Combat is undecided; include the idea in v3.1 | User |
| 2026-12-26 | Add gamepad support | User |
| 2026-12-26 | Fall damage is a toggle | User |
| 2026-12-26 | The character panel lists every ability with its own toggle | User |
| 2026-12-26 | One stamina bar: air under water, energy when running | User |
| 2026-12-26 | Any drawn level can be played, and one sample level shows off every piece | User (accepted Claude’s recommendation) |

### Build decisions (Claude Code)

Decisions made while building v1, copied from the build log in `docs/PJTOMNIA_DECISIONS.md`, grouped by build step. Where a row departs from this document, the row wins until the relevant section is updated.

#### Step 1: canvas, pan and zoom, grid and snapping

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-28 | The architecture has seven components: UI, Tools, Commands, Model, Renderer, Storage, Export; confirms the reading of the design document's diagram | User (answered Claude Code question, step 1) |
| 2026-11-28 | Performance target: p95 frame time ≤ 16.7 ms (60 fps) in Chrome on the owner's Mac while panning, zooming and dragging on a stress map of 2,000 rooms / 8,000 parts / 2,000 doors / 4,000 icons, deliberately above Hollow Knight size | User (answered Claude Code question, step 1) |
| 2026-11-28 | Step 1 also builds the model skeleton, the command/undo core and the serialise + migrate core (no Save/Open UI), because grid edits must be undoable and saving must be tested early | User (answered Claude Code question, step 1) |
| 2026-11-28 | Wheel input: pinch always zooms at the cursor; plain wheel is auto-detected (trackpad-like scroll pans, mouse-like wheel zooms), with a setting to force pan or zoom; the owner mainly uses a trackpad, and Chrome cannot reliably tell the two apart | User (answered Claude Code question, step 1) |
| 2026-11-28 | Build tooling is Vite, for zero-config TypeScript, a fast dev server and a single small tool | Claude Code, step 1 |
| 2026-11-28 | Map rendering uses plain Canvas 2D with no drawing library; it is enough for thousands of rectangles with visible-only drawing and its primitives map directly onto SVG export | Claude Code, step 1 |
| 2026-11-28 | Panels (toolbar, inspector, later outliner and layers) use Preact, the only runtime dependency, because they are forms and lists that render from the model and send commands back | Claude Code, step 1 |
| 2026-11-28 | Tests use Vitest (unit, round-trip, migration, benchmarks) and Playwright driving the installed Chrome (end-to-end and frame-time tests), so no extra browser download is needed | Claude Code, step 1 |
| 2026-11-28 | The document is immutable plain data; each command maps one document to the next and can reverse itself, and the document is always deep-frozen so any direct mutation fails loudly (cheap, because unchanged parts are shared between versions) | Claude Code, step 1 |
| 2026-11-28 | During a drag the tool shows a live preview that is not in history; releasing commits exactly one command, so one gesture is one undo step | Claude Code, step 1 |
| 2026-11-28 | Camera (pan and zoom) and the current tool are view state, not saved in the document and not undoable, matching editor convention | Claude Code, step 1 |
| 2026-11-28 | Ids come from Chrome's built-in crypto.randomUUID(), so no id library is needed | Claude Code, step 1 |
| 2026-11-28 | The seeded stress-map generator is a development test fixture only, not the parked random map generation feature | Claude Code, step 1 |
| 2026-11-28 | Node.js 26 LTS is installed in ~/.local/node from the official nodejs.org tarball (checksum verified), with no admin rights needed; the project requires Node 26 or later | User (chose local install), step 1 |
| 2026-11-28 | Dependencies: preact (runtime); typescript 7, vite 8, vitest 5, @playwright/test, @types/node (development only) | Claude Code, step 1 |
| 2026-11-28 | Geometry is stored in abstract map units (1 unit = 1 CSS pixel at 100% zoom); the grid cell size is a number of map units, so changing it re-grids the map without moving anything drawn | Claude Code, step 1 |
| 2026-11-28 | Grid, scale, theme and overlap settings are project-wide; map size and the screen frame belong to each sheet | Claude Code, step 1 |
| 2026-11-28 | The screen frame stores its size in cells (so it always shows one camera view) and its position in map units; the fixed map size is stored in map units and edited in cells | Claude Code, step 1 |
| 2026-11-28 | Grid colour and opacity default to "follow the theme" (stored as null) and can be overridden per project, so themes restyle the grid unless the user has chosen otherwise | Claude Code, step 1 |
| 2026-11-28 | Default grid: 32-unit cells, a major line every 4 cells, lines style, snap on at full cells; the default theme's grid is #8ea4cc at 14% opacity | Claude Code, step 1 |
| 2026-11-28 | Moving the screen frame, showing or hiding it, and changing the map size are undoable commands, because they are saved document data | Claude Code, step 1 |
| 2026-11-28 | The screen frame is picked up by its border or its label tab only, so its inside stays free for drawing and selecting rooms | Claude Code, step 1 |
| 2026-11-28 | Grid level of detail: line families coarsen by the major-line factor as you zoom out, never closer than 4 px (10 px for dots), fading in so brightness never jumps; drawing cost stays flat at any zoom | Claude Code, step 1 |
| 2026-11-28 | With a fixed map size, the grid is drawn only inside the map and the outside is darkened | Claude Code, step 1 |
| 2026-11-28 | On Mac, Mod is Cmd only (Ctrl+click is right-click and Ctrl+scroll is pinch); elsewhere Mod is Ctrl | Claude Code, step 1 |
| 2026-11-28 | Cmd+scroll also zooms on Mac, so trackpad users can zoom with scroll as well as pinch; this is an addition to the design document | Claude Code, step 1 |
| 2026-11-28 | A wheel gesture keeps one meaning (pan or zoom) for its whole length (events less than 220 ms apart), so momentum scrolling never switches to zoom | Claude Code, step 1 |
| 2026-11-28 | The scroll-wheel setting (Auto, Pan, Zoom) is an app preference stored in the browser, not in the project file, and is not undoable | Claude Code, step 1 |
| 2026-11-28 | Shortcuts match the physical key (KeyboardEvent.code), so Shift+1 works on any layout, and the keymap is data in src/input/keymap.ts | Claude Code, step 1 |
| 2026-11-28 | The project file starts with "format": "omnia-project" as well as schemaVersion, so Omnia files are recognised reliably | Claude Code, step 1 |
| 2026-11-28 | A file from a newer schema version is refused with a clear message instead of being opened, because saving it could lose the newer data | Claude Code, step 1 |
| 2026-11-28 | Opening a file fills missing known fields with defaults and keeps unknown fields, unknown part types and unknown theme ids exactly as they were | Claude Code, step 1 |
| 2026-11-28 | Schema version 1 has no migrations; every later version bump adds a migration plus a frozen sample file of the old layout in tests/fixtures, and fixtures are never edited | Claude Code, step 1 |
| 2026-11-28 | Frame-time measurement: per-frame draw time (p95) plus the interval between animation frames and dropped frames (over 25 ms), measured in Chrome at 1440 × 900, 2x pixel ratio; the step 1 grid budget is 4 ms p95 | Claude Code, step 1 |
| 2026-11-28 | Step 1 has no persistence: reloading the page starts a new project until autosave and Save/Open arrive in step 7 | Claude Code, step 1 |
| 2026-11-28 | With nothing selected, the inspector shows map settings (grid, snapping, scale, screen frame, map size, input); tools not built yet show in the toolbar, disabled, with the build step that brings them | Claude Code, step 1 |
| 2026-11-28 | Changing the cell size re-grids the map without moving or rescaling anything drawn (geometry stays in map units) | User (answered Claude Code question, step 1) |
| 2026-11-28 | Default grid confirmed: 32-unit cells, a major line every 4 cells, snap on at full cells | User (answered Claude Code question, step 1) |
| 2026-11-28 | Cmd+scroll zoom on Mac is kept | User (answered Claude Code question, step 1) |
| 2026-11-28 | Parking lot: a slideshow tutorial | User, step 1 review |

#### Step 2: rectangle rooms, undo and redo

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-28 | The Room tool stays active after drawing so rooms can be drawn one after another; V or Esc returns to Select | User (answered Claude Code question, step 2) |
| 2026-11-28 | Step 2 flags overlapping rooms on the map and adds the "block overlaps" setting; listing overlaps in the outliner comes with the outliner in step 4 | User (answered Claude Code question, step 2) |
| 2026-11-28 | Snapping to other rooms' edges and corners, smart guides and distances move to step 4 with the selection tools; step 2 snaps to the grid only | User (answered Claude Code question, step 2) |
| 2026-11-29 | In step 2 every room is drawn as one rectangle part; adding parts to a room comes in step 3 | Claude Code, step 2 |
| 2026-11-29 | Resize handles appear only when exactly one single-part room is selected; resizing several rooms at once or multi-part rooms is left for step 3 (the design document does not say how) | Claude Code, step 2 |
| 2026-11-29 | New rooms are named Room 1, Room 2, ... (renaming arrives in step 3) and go on the layer named Rooms; the active layer is session state until layers arrive in step 4 | Claude Code, step 2 |
| 2026-11-29 | Rooms with no colour of their own use the theme's room colour (#5ad1ff in Neon Draft) until region colours arrive in step 3 | Claude Code, step 2 |
| 2026-11-29 | Drawing order is the order of the sheet's room list (later rooms on top); deleting and undoing puts rooms back in their original order | Claude Code, step 2 |
| 2026-11-29 | Selection is session state: not saved and not undoable; undo and redo drop selected rooms that no longer exist, and drawn, pasted or duplicated rooms become the selection | Claude Code, step 2 |
| 2026-11-29 | Selection basics in step 2: click, Shift+click to add or remove, Mod+A, Esc or clicking empty space to clear; marquee selection waits for step 4 | Claude Code, step 2 |
| 2026-11-29 | What the Select tool picks up is checked in this order: resize handles, the screen frame's label, rooms, the screen frame's border, so rooms are never hidden behind the frame | Claude Code, step 2 |
| 2026-11-29 | A press on a room becomes a move only after the pointer travels 3 screen pixels, so clicks never nudge rooms by accident | Claude Code, step 2 |
| 2026-11-29 | Moving snaps the grabbed room's top-left corner to the grid and moves the rest of the selection by the same amount | Claude Code, step 2 |
| 2026-11-29 | Resizing snaps the dragged edges to the grid; edges cannot cross, and the smallest room (drawn or resized) is one snap step | Claude Code, step 2 |
| 2026-11-29 | Arrow keys nudge by one snap step (one map unit in guide-only mode); Shift+Arrow nudges by one cell; holding an arrow key is one undo step | Claude Code, step 2 |
| 2026-11-29 | Copy, cut and paste use the browser's clipboard events (no permission prompt) and put plain-text JSON on the system clipboard, marked omnia-clipboard with a schema version, so rooms paste between tabs and projects; clipboard data from a newer schema is ignored | Claude Code, step 2 |
| 2026-11-29 | Pasted and duplicated rooms always get new ids; pastes cascade one cell down and right each time, the first paste after a cut goes back in place, and if that spot is off screen the paste lands in the middle of the view | Claude Code, step 2 |
| 2026-11-29 | When pasting, layer, region and group references that do not exist on this sheet are replaced (active layer, no region, no group) | Claude Code, step 2 |
| 2026-11-29 | Mod+D duplicates one cell down and right without touching the clipboard; Alt+drag moves a copy and leaves the original | Claude Code, step 2 |
| 2026-11-29 | An overlap is shared area between parts of two different rooms; rooms that only share a wall do not overlap, and parts of the same room never count | Claude Code, step 2 |
| 2026-11-29 | Overlaps show as a red area with a warning marker, dashed red outlines on both rooms, and a count in the status bar | Claude Code, step 2 |
| 2026-11-29 | Block overlaps refuses an edit that makes a touched room overlap a room it did not overlap before; existing overlaps never block, so a room can always be moved out of one; while dragging, a refused result is tinted red and the room snaps back on release with a status-bar message | Claude Code, step 2 |
| 2026-11-29 | Changing the overlap setting (Flag or Block) is an undoable project setting | Claude Code, step 2 |
| 2026-11-29 | Spatial index: a hand-written uniform grid with 512-unit buckets, updated only for rooms whose data changed (unchanged rooms are the same object between versions); very large queries scan everything instead | Claude Code, step 2 |
| 2026-11-29 | Rooms are drawn in batches of consecutive same-colour rooms with 3 px rounded corners; parts smaller than 3 screen pixels are drawn as plain fills; glow waits for the themes step | Claude Code, step 2 |
| 2026-11-29 | With rooms selected the inspector shows the selection (name read-only until step 3, position and size in cells, a Delete button) instead of map settings | Claude Code, step 2 |
| 2026-11-29 | Shift+1 fits the fixed map size if set, otherwise all rooms, otherwise the screen frame | Claude Code, step 2 |
| 2026-11-29 | Esc steps back one level: cancel the gesture, then leave the Room tool, then clear the selection | Claude Code, step 2 |
| 2026-11-29 | Stress map (development and tests only, opened with ?stress): 2,000 rooms of 4 parts each (8,000 parts) in a 50 × 40 grid of slots, 8 colours in blocks, 20 rooms pushed into a neighbour to make overlaps | Claude Code, step 2 |
| 2026-11-29 | Frame-time tests now count input handling (pointer and wheel events) as well as drawing, against the 16.7 ms budget | Claude Code, step 2 |
| 2026-11-29 | Playwright starts its own dev server on port 5174, so a reload in the server you are working with never interrupts a test | Claude Code, step 2 |

#### Step 3: parts, merging, outlines, regions, groups

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-29 | Shift+drag with the Room tool adds a part to the one selected room; Shift in the Select tool keeps meaning add to or remove from the selection | User (answered Claude Code question, step 3) |
| 2026-11-29 | A room made of several parts has no room-level resize handles; its parts are resized in part-editing mode, so everything stays on the grid | User (answered Claude Code question, step 3) |
| 2026-11-29 | Regions are edited in a small Regions panel on the left, which becomes part of the outliner in step 4 | User (answered Claude Code question, step 3) |
| 2026-11-29 | Room names show inside rooms when they fit on screen, with a Show room names setting | User (answered Claude Code question, step 3) |
| 2026-11-29 | The Text tool and notes (free labels and sticky notes) are built in step 6 together with icons | User (answered Claude Code question, step 3) |
| 2026-11-29 | File format is now schema version 2: rooms gain tags (a list) and notes (text), following the data-model diagram; the 1 to 2 migration gives older rooms empty ones, and a frozen version 2 sample file was added | Claude Code, step 3 |
| 2026-11-29 | Show room names is a project setting (saved and undoable), on by default | Claude Code, step 3 |
| 2026-11-29 | Parts fuse into outlines with hand-written code for rectangles (the parts' edges cut the room into cells, inside cells are joined and walls traced); only this module needs replacing when diagonal or curved parts arrive; outlines are cached per room and recalculated only when the room changes | Claude Code, step 3 |
| 2026-11-29 | Outline loops run clockwise around solid area and the other way around holes; parts touching only at a corner make separate loops; parts that do not touch make separate outlines within one room | Claude Code, step 3 |
| 2026-11-29 | Every outline edge records which side of which part it lies on and over what span, so doors in step 5 can attach to a part side and follow resizes | Claude Code, step 3 |
| 2026-11-29 | Outlines are drawn with 3 px rounded corners (inner and outer), filled even-odd so holes stay empty; overlap warnings and blocked previews use the same outline | Claude Code, step 3 |
| 2026-11-29 | Merge keeps the room drawn first (lowest in drawing order) with its id, name, colour, region, group, tags and notes; the other rooms' parts join it in drawing order and those rooms are removed, all in one undo step | Claude Code, step 3 |
| 2026-11-29 | Detach moves the selected parts (keeping their ids) into a new room drawn on top, with the same layer, region, group and colour, a new default name and empty tags and notes; detaching every part is refused | Claude Code, step 3 |
| 2026-11-29 | Deleting a room's last part deletes the room | Claude Code, step 3 |
| 2026-11-29 | Part editing (double-click a room, or Edit parts): other rooms are dimmed, parts show dashed edges, the selected part gets handles; the Room tool adds parts; Delete, arrows and select-all act on parts; Esc, Done or clicking outside the room ends it | Claude Code, step 3 |
| 2026-11-29 | A double-click acts when the second press is released; if it turns into a drag it is a normal move | Claude Code, step 3 |
| 2026-11-29 | Groups are one level deep: grouping rooms already in groups moves them to the new group, emptied groups are removed (also when their rooms are deleted), and grouping inside a group is refused | Claude Code, step 3 |
| 2026-11-29 | On the map, clicking a grouped room selects its whole group; double-click enters the group to pick its rooms one by one; Esc steps out: part editing, then group, then map | Claude Code, step 3 |
| 2026-11-29 | Copying a whole group pastes as a new group; copying only some rooms of a group pastes them ungrouped | Claude Code, step 3 |
| 2026-11-29 | Deleting a region moves its subregions up to its parent and leaves its rooms without a region; a region cannot be moved inside itself or its subregions | Claude Code, step 3 |
| 2026-11-29 | A new top-level region takes the theme palette's next unused colour; a new subregion starts with no colour of its own and inherits | Claude Code, step 3 |
| 2026-11-29 | Room colour comes from the room, else its region, else the nearest parent region with a colour, else the theme's room colour | Claude Code, step 3 |
| 2026-11-29 | Region titles are bold capitals centred on the bounds of the region's rooms (including nested regions), 20, 15 and 12 px by depth, with a dark halo; they show one level at a time: a region with labelled subregions hands its title to them when it is 90% of the view wide, a region without subregions keeps its title up to 1.6 views wide, and a title needs room for its text and at least 8% of the view | Claude Code, step 3 |
| 2026-11-29 | Room names are drawn in the middle of the room's largest part when they fit | Claude Code, step 3 |
| 2026-11-29 | The theme now holds a 10-colour region palette, label fonts and sizes, and part-editing styles | Claude Code, step 3 |
| 2026-11-29 | The Regions panel lists regions as a tree with colour and room count; clicking one edits it below the list (name, parent, colour, add subregion, add selected rooms, select its rooms, delete) | Claude Code, step 3 |
| 2026-11-29 | The inspector edits rooms' name, region (tree dropdown), colour (palette swatches, picker, hex, back to region colour), tags (chips), notes, position and size, and has Edit parts, Merge, Group, Ungroup and Delete buttons; with several rooms selected, shared tags are shown and adding or removing one applies to each room | Claude Code, step 3 |
| 2026-11-29 | Mod+M (merge), Mod+G (group) and Mod+Shift+G (ungroup) are added to the keymap data | Claude Code, step 3 |
| 2026-11-29 | The stress map now has 5 top-level areas each split into 5 coloured zones; rooms inherit their zone's colour | Claude Code, step 3 |
| 2026-11-29 | Merge is Mod+E instead of the design's Mod+M, because Cmd+M minimises the Chrome window on macOS (checked by the project owner) | Project owner, step 3 review |
| 2026-11-29 | A list of the rooms in each region is not added now: the step 4 outliner lists regions with their rooms nested under them, expandable | Claude Code, step 3 review |
| 2026-11-29 | From now on, every build step ends with a "What's new" popup: a short slideshow of that step's features and how to use them. Requested by the project owner; the full onboarding slideshow tutorial stays in the Parking Lot | Claude Code, step 3 review |
| 2026-11-29 | The newest "What's new" entry opens by itself once per browser (remembered in app preferences, not in the project file) and reopens from a ? button at the bottom of the toolbar | Claude Code, step 3 review |
| 2026-11-29 | "What's new" slides are data in src/tutorial/whatsNew.ts. Shortcuts in the text are named by keymap action, so the slides show the current key and stay right if the keymap changes | Claude Code, step 3 review |
| 2026-11-29 | "What's new" pictures are made by scripted Playwright scenes (npm run shots) and stored as PNGs in public/whats-new, so they can be remade when the look changes | Claude Code, step 3 review |
| 2026-11-29 | While a popup is open, map shortcuts, cut and paste are ignored so keys cannot change the map behind it | Claude Code, step 3 review |

#### Step 4: layers, outliner, selection tools

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-29 | Several map sheets arrive in step 7 with Save and Open, as tabs along the bottom of the canvas | User (answered Claude Code question, step 4) |
| 2026-11-29 | The minimap arrives in step 8 with the stress test | User (answered Claude Code question, step 4) |
| 2026-11-29 | Deleting a layer that has items on it deletes those items too, after a confirmation that says how many; it can be undone | User (answered Claude Code question, step 4) |
| 2026-11-29 | The selection box selects every room whose shape it touches (not just rooms fully inside it) | User (answered Claude Code question, step 4) |
| 2026-11-29 | Mod+F jumps to the outliner search, in place of the browser's find-in-page | User (answered Claude Code question, step 4) |
| 2026-11-29 | Layers are stored bottom to top (the default order puts Reference at the bottom and Annotations on top); the Layers list shows the top layer first | Claude Code, step 4 |
| 2026-11-29 | Drawing order is layer order first, then the sheet's room order within a layer; Select all and clicking follow the same order | Claude Code, step 4 |
| 2026-11-29 | A hidden layer's rooms are not drawn, clicked, boxed, snapped to or counted in region titles; a locked layer's rooms are drawn and snapped to but cannot be selected or changed. Selected rooms drop out of the selection when their layer is hidden or locked | Claude Code, step 4 |
| 2026-11-29 | Only rooms on the same layer count as overlapping (flagged, listed and refused by Block), so tracing over a sketch on another layer is not a clash | Project owner (answered Claude Code question, step 4) |
| 2026-11-29 | New rooms go on the active layer (session state, not saved). Drawing a new room on a hidden or locked layer is refused with a message; + adds a layer above the active one and makes it active | Claude Code, step 4 |
| 2026-11-29 | Layer opacity multiplies the theme's room fill and outline opacity, and dims room names on that layer | Claude Code, step 4 |
| 2026-11-29 | Deleting a layer also deletes doors, icons and notes on it once those exist; the last layer cannot be deleted | Claude Code, step 4 |
| 2026-11-29 | The outliner replaces the Regions panel and sits below the Layers list in a 248 px left panel. It is built from the committed document, so a drag on the map does not rebuild it every frame, and only rows in view are created | Claude Code, step 4 |
| 2026-11-29 | Outliner order: each region lists its subregions first, then its own rooms; rooms sort by name, numbers in natural order (Room 2 before Room 10); rooms with no region go in a No region group at the end, which is also a drop target; with no regions at all, rooms are listed at the top level | Claude Code, step 4 |
| 2026-11-29 | Outliner search matches room names, tags and notes and region names (a matching region lists all its rooms); #tag matches one tag exactly; clicking a tag chip searches for it | Claude Code, step 4 |
| 2026-11-29 | Clicking a grouped room in the outliner selects just that room, inside its group (as double-clicking it on the map does) | Claude Code, step 4 |
| 2026-11-29 | Selecting a region in the outliner shows it in the inspector and clears the room selection; the step 3 "Add selected rooms" button is replaced by dragging rooms onto a region in the outliner and the room inspector's Region field | Claude Code, step 4 |
| 2026-11-29 | The selection box touches a room if it touches any of its parts (so the gap in an L-shaped room does not count); on the map a grouped room brings its whole group; inside a group, only that group's rooms; in part editing, parts. A click on empty space now clears the selection on release rather than on press | Claude Code, step 4 |
| 2026-11-29 | Snapping to rooms works on parts of shown rooms around the view; the snap distance is 6 screen pixels. Edges snap to edges and centres to centres; rooms alongside the moving shape (wall to wall, or corner to corner) come before rooms further away | Claude Code, step 4 |
| 2026-11-29 | With grid snapping in charge, the grid wins and guides only show alignments; in guide mode or holding Mod, snapping to rooms applies. Moves use the whole selection's bounds; resizes snap only the dragged edges; drawing snaps each corner | Claude Code, step 4 |
| 2026-11-29 | Guides run from the moving shape to the nearest room lined up with it, so a busy map does not fill with long lines. Distance labels show the gap in cells to the nearest room on each side that sits alongside | Claude Code, step 4 |
| 2026-11-29 | Zoom to selection (Shift+2) zooms in no further than 200%; with nothing selected it uses the region picked in the outliner | Claude Code, step 4 |
| 2026-11-29 | The ‹ and › tabs at the top corners of the map hide and show the side panels; this is remembered on this computer (app preferences), not in the project file | Claude Code, step 4 |
| 2026-11-29 | Arrow keys on a focused slider move the slider instead of nudging the selection | Claude Code, step 4 |
| 2026-11-29 | Deleting a layer asks with the browser's own confirm box; a styled dialog can replace it later | Claude Code, step 4 |
| 2026-11-29 | What's new pictures for each step have their own scenes file (tests/shots/stepN.spec.ts) built from shared helpers | Claude Code, step 4 |

#### Step 5: doors, connections, requirements

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-29 | When a room is resized, its doors stay where they are on the map by default (moving only when the wall's end reaches them); a project setting switches to keeping each door at the same fraction along its wall | User (answered Claude Code question, step 5) |
| 2026-11-29 | Doors are listed in the outliner under their room (closed by default), and search matches door types and requirement names | User (answered Claude Code question, step 5) |
| 2026-11-29 | New doors go on the Doors layer (or the active layer if there is no Doors layer) | User (answered Claude Code question, step 5) |
| 2026-11-29 | A door is attached to one side of one part (part id + side + offset + width, in map units from the side's top or left end), so it follows its room through moves, merges, detaches and copies; it also stores its owning room and the room on the other side (null for an exit), so the file records the map's structure | Claude Code, step 5 |
| 2026-11-29 | Schema version 3: doors gain wall attachment, type, requirement, one-way direction and connection; requirements gain a kind (key or ability); the project gains the door resize setting. Version 2 files upgrade (requirements become abilities; door lists were always empty) | Claude Code, step 5 |
| 2026-11-29 | After every edit, the editor brings doors up to date in the same undo step: doors follow their part's room, are refitted on resize, are deleted with their room or part, and have their connection worked out again. It runs in one place (the editor's dispatch and preview), so room commands do not need to know about doors | Claude Code, step 5 |
| 2026-11-29 | Two rooms are connected by a door when the other room's outer wall faces it on the same line and covers the whole door; only rooms on the same layer connect (as with overlaps) | Claude Code, step 5 |
| 2026-11-29 | A door whose wall is no longer an outer wall (another part now covers it) is kept, drawn dashed in the warning colour, flagged in its inspector and listed under Doors off their wall in the outliner | Claude Code, step 5 |
| 2026-11-29 | When a wall becomes shorter than its door, the door shrinks to fit; it does not grow back if the wall lengthens again | Claude Code, step 5 |
| 2026-11-29 | Doors are drawn as bars set into the wall (a narrow cut in the outline, then the bar). Shapes: open = bar, locked = bar with a padlock on a dark disc, breakable = jagged line, one-way = bar with an arrow showing the way through, secret = faint dotted bar, gate = bar with a diamond. Locked doors and gates take their requirement's colour; below 12 screen px doors are plain bars, below 2 px they are not drawn | Claude Code, step 5 |
| 2026-11-29 | Door tool: the door goes on the nearest outer wall within 10 screen px of the pointer, centred on it, its start snapped to the snap step, one cell wide, of the tool's current type; a door overlapping another door on the same line (either side of a shared wall) is refused. The new door is selected | Claude Code, step 5 |
| 2026-11-29 | Keys 1–6 choose the door type: in the Door tool they pick the type of the next door (shown in a bar at the top of the map); with the Select tool they change the selected doors | Claude Code, step 5 |
| 2026-11-29 | Doors are picked before the room behind them; the selection box picks rooms only. A selection can mix rooms and doors; the inspector shows rooms when any are selected, and the door inspector when only doors are | Claude Code, step 5 |
| 2026-11-29 | Dragging a door moves it along its wall or onto another outer wall (it keeps its width); if the spot under the pointer would overlap another door, it stays at the last good spot. Arrow keys slide selected doors along their wall (kept on it) | Claude Code, step 5 |
| 2026-11-29 | Copying rooms copies the doors on their walls (new ids, attached to the copied parts); copying doors on their own is not supported in v1 | Claude Code, step 5 |
| 2026-11-29 | Requirements are edited under Keys and abilities in Map settings, and from the door inspector (New key / New ability, then name and colour right there). Locked doors list keys first and gates abilities first; either kind can be used. New requirements take the next unused palette colour | Claude Code, step 5 |
| 2026-11-29 | Room inspector gains a Connections list (doors on the room's walls and leading into it); the outliner shows a door count on rooms and lists a room's doors when opened (closed by default) | Claude Code, step 5 |
| 2026-11-29 | The stress map gains one door per room (2,000; mixed types; three keys and three abilities) on outer walls; the frame budget still holds (dragging 200 rooms with their doors ~13 ms per frame including input) | Claude Code, step 5 |
| 2026-11-29 | Add requirement tethers (not in the design document): an icon can say which key or ability it gives, and a line, which can be turned on and off, runs from each locked door or gate to the icons that give what it needs. Tethers are worked out from the map, not stored, so they are separate from the Parking Lot's dashed long-distance links. Built in step 6 with icons | User (answered Claude Code question, after step 5) |

#### Step 6: icons, notes, tethers

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-29 | Deleting a room deletes the icons and notes in it (undo brings them back), as with doors | User (answered Claude Code question, step 6) |
| 2026-11-29 | Sticky notes are cards with their text showing; when the card is under 28 px on screen it is drawn as a small pin | User (answered Claude Code question, step 6) |
| 2026-11-29 | Tethers are straight dashed lines | User (answered Claude Code question, step 6) |
| 2026-11-29 | Schema version 4: icons gain kind, centre, size, colour, label, room and what they give; notes gain kind (label or sticky), top-left corner, text, text size, card size and colour, and room. Version 3 files upgrade (their icon and note lists were always empty) | Claude Code, step 6 |
| 2026-11-29 | 14 built-in icons (enemy, mini-boss, boss, upgrade, health, collectible, key, token, currency, save point, fast travel, shop, NPC, hazard), drawn as our own SVG path data in a 24-unit box, white with a dark halo. Icons are stored by name, so an unknown name from a newer file draws as a plain marker. Under 5 px on screen an icon is a dot | Claude Code, step 6 |
| 2026-11-29 | Icons and notes attach to a room by where they are, not by part: an item placed or moved by an edit attaches to the topmost shown room under its attach point (an icon's centre, a sticky note's centre, where a label's text starts), or to none. When its room moves, it moves; when its room is merged or split, it goes with the room holding that part of the map; when its room is resized, it stays put and stays attached. A room moved under a loose item does not take it. The editor does this in the same undo step as the edit | Claude Code, step 6 |
| 2026-11-29 | Icon tool (I): a bar at the top picks one of the 14 icons; a click places a one-cell icon in the middle of a cell (when snapping), on the Icons layer, selected; the tool stays on. Icons resize from corner handles only and stay square | Claude Code, step 6 |
| 2026-11-29 | Text tool (T): a bar picks Label or Sticky note; a click opens a text box on the map. Enter finishes a label (Shift+Enter for a new line); a sticky note keeps Enter for new lines and finishes with Mod+Enter; Esc or clicking elsewhere also finishes. A new note is added in one undo step only if it has text, and the tool then goes back to Select. Double-click any note to edit it; emptying an existing note deletes it. Notes go on the Annotations layer. Labels are half a cell high; sticky notes are 5 × 3 cells with text 0.4 cells high; sizes are in map units, so text zooms with the map | Claude Code, step 6 |
| 2026-11-29 | Picking order on the map: notes, then icons, then doors, then rooms. The selection box picks rooms and the icons and notes in no room; items in a room come with it. Select all (Mod+A) selects rooms, icons and notes | Claude Code, step 6 |
| 2026-11-29 | Icons and notes can be copied, cut, pasted and duplicated on their own or with their rooms; a copy of an item whose room is not copied lands loose and attaches where it lands | Claude Code, step 6 |
| 2026-11-29 | Tethers run from the middle of each locked door or gate to every icon on the sheet that gives its key or ability, drawn under icons in the requirement's colour with a dot at the icon end; tethers of selected doors and icons are drawn stronger. They are worked out from the map, never stored. Only the part of a tether in view is drawn | Claude Code, step 6 |
| 2026-11-29 | Show tethers (L, and a button on the left toolbar) switches between every tether and only those of the selected doors and icons. It is a preference on this computer (default: every tether), not part of the map, and not undoable | Claude Code, step 6 |
| 2026-11-29 | The door inspector says where its key or ability is found (click to select the icon); the icon inspector has a Gives field (keys first for key icons, abilities first otherwise, or make a new one) and lists the doors it opens. The outliner lists keys and abilities a door needs but no icon gives; clicking one selects those doors | Claude Code, step 6 |
| 2026-11-29 | The outliner lists a room's icons and notes with its doors when the room is opened (a star count shows how many), lists items in no room under Loose, and search also matches icon kinds, labels, what they give, and note text | Claude Code, step 6 |
| 2026-11-29 | Room names and area titles are drawn under icons, so an icon put on a name stays readable; notes are drawn on top of everything | Claude Code, step 6 |
| 2026-11-29 | The stress map gains 3,000 icons (12 of them give the six keys and abilities, so about 1,000 tethers), 200 sticky notes and 25 zone labels; the frame budget still holds | Claude Code, step 6 |

#### Step 7: presets, autosave, save and open, sheets

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-29 | The presets drawer is a strip along the bottom, above the sheet tabs, suited to a row of thumbnails | User (answered Claude Code question, step 7) |
| 2026-11-29 | Preset thumbnails are drawn live from the preset's own data (small files, and they follow the theme), not stored as images | User (answered Claude Code question, step 7) |
| 2026-11-29 | New and Open never ask before replacing the map; a recovery snapshot is always taken first, so nothing is lost and no dialog appears | User (answered Claude Code question, step 7) |
| 2026-11-29 | Autosave keeps one project, the last one open; a list of projects stored in the browser is not part of v1 | User (answered Claude Code question, step 7) |
| 2026-11-29 | Add Mod+O (Open) and Mod+Shift+S (Save As) to the keymap; the design lists only Mod+S | User (answered Claude Code question, step 7) |
| 2026-11-29 | Schema version 5: presets gain their contents (rooms with parts, groups, doors, icons, notes, and the regions and keys and abilities they use). Version 4 files upgrade with empty contents. Future migrations that change rooms, doors, icons or notes must change them inside presets too | Claude Code, step 7 |
| 2026-11-29 | Map sheets are tabs along the bottom of the map with a + button: click to show, double-click to rename, drag to reorder, right-click for Duplicate and Delete (the last sheet cannot be deleted). Adding, renaming, reordering, duplicating and deleting are undoable. A new or duplicated sheet goes after the shown one and is shown | Claude Code, step 7 |
| 2026-11-29 | Each sheet keeps its own camera, selection, editing context and active layer for the session (not saved). A sheet shown for the first time is fitted to its content, or centred on its screen frame if empty; a newly opened or recovered project is fitted to its content | Claude Code, step 7 |
| 2026-11-29 | Undo history covers every sheet. Undoing or redoing an edit that changed only other sheets shows the sheet it changed, so the change is never out of sight; deleting the shown sheet shows its neighbour | Claude Code, step 7 |
| 2026-11-29 | Duplicating a sheet gives every item on it a new id and keeps every link between them (layers, regions, groups, rooms, parts, door connections, attachments); unknown fields are kept | Claude Code, step 7 |
| 2026-11-29 | A preset is saved from the selection (Mod+Shift+P or Save selection in the drawer): the selected rooms with whole groups, their doors, the icons and notes in them plus any selected on their own, the regions they are in (with parent regions) and the keys and abilities they use. It is moved so its top-left is at (0, 0) by whole cells. Its default name is the room's or group's name, else "Preset N"; the new card opens with its name ready to type | Claude Code, step 7 |
| 2026-11-29 | Placing a preset: drag its card onto the map; a live copy follows the pointer, held by its middle and snapped (Mod flips snapping); letting go places it as one undo step and selects it; Esc or letting go off the map places nothing. Overlap blocking applies. Regions are matched on the sheet by id, then by name, and added if missing; keys and abilities by id, then by name and kind, and added if missing; layers the sheet lacks are replaced as when pasting | Claude Code, step 7 |
| 2026-11-29 | Preset library files (.omnia-presets.json) use the project's schema version and migrations. Importing gives presets new ids and adds "(2)", "(3)" ... to names already in the project; it is one undo step. Saving, renaming, deleting and importing presets are undoable because presets are part of the project | Claude Code, step 7 |
| 2026-11-29 | Autosave and recovery snapshots are kept in IndexedDB, not localStorage (which is capped at about 5 MB, too small for a large world with 20 snapshots). Both are this browser's own storage, so this is how the design's "browser's local storage" is met | Claude Code, step 7 |
| 2026-11-29 | Autosave writes the project as compact JSON to IndexedDB about a second after the last change, when the browser is idle, never during a drag (it waits until the gesture ends), and at once when the tab is hidden. The stored text goes through the same checks and migrations as a file when read back; an autosave that cannot be read is kept as a snapshot and a new project starts | Claude Code, step 7 |
| 2026-11-29 | The project menu (top of the left toolbar) shows the project's name (double-click to rename, undoable), its file and whether it is saved, the autosave state, and New, Open, Save, Save As, Recover, Import presets and Export presets. A yellow dot on it and a ● in the tab title mean changes not saved to a file. Closing the tab warns only when there are such changes and the map is not empty | Claude Code, step 7 |
| 2026-11-29 | Save keeps Chrome's handle to the file with the autosave, so Mod+S after a reload writes to the same file (Chrome may ask to allow it again). Without Chrome's file access, Save downloads the file and Open uses an upload box. A file that fails to open leaves the map untouched and says why in the status bar | Claude Code, step 7 |
| 2026-11-29 | Restoring a recovery snapshot counts as unsaved changes to the project's current file, since the snapshot is not what is on disk | Claude Code, step 7 |
| 2026-11-29 | The map view sizes itself and places its camera as soon as it is created, so nothing reads a camera that is about to move (this was a source of flaky browser tests once the app started after reading the autosave) | Claude Code, step 7 |
| 2026-11-29 | Fitting the map to the window keeps a 48 px margin, shrinking to a sixth of the view when the view is small, so a narrow map area still shows the map | Claude Code, step 7 |
| 2026-11-30 | Two tabs open on Omnia share one autosave and the tab that saves last wins (no locking or read-only mode in v1). Each tab shows a warning while Omnia is open in another tab | User (answered Claude Code question, step 7) |

#### Step 8: export, themes, minimap, stress test

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-30 | Tabs find each other over a BroadcastChannel named after the autosave store (so the ?stress map does not count), with a heartbeat every 5 seconds and a goodbye on close; a tab not heard from for 15 seconds is forgotten. The warning sits at the bottom left of the map, can be dismissed, and comes back when another tab opens | Claude Code, step 8 |
| 2026-11-30 | Exporting the selection gives only the selected rooms with their doors, and the icons and notes in them or selected on their own, cropped to them with a cell of margin | User (answered Claude Code question, step 8) |
| 2026-11-30 | Add Mod+Shift+E (Export image) to the keymap; the design does not list one, and Mod+E is already Merge | User (answered Claude Code question, step 8) |
| 2026-11-30 | Flat Blocks' "small coloured icons": each kind of icon has its own colour in the theme (enemies red, upgrades green, keys pink...), drawn at three-quarter size; an icon's own colour still wins | User (answered Claude Code question, step 8) |
| 2026-11-30 | The minimap sits in the bottom-right corner of the map, is shown by default, and M (or a toolbar button) shows or hides it; the choice is a preference on this computer, not saved in the project | User (answered Claude Code question, step 8) |
| 2026-11-30 | The stress-test map stays a development-only page (?stress), not a sample map in the app | User (answered Claude Code question, step 8) |
| 2026-11-30 | Add a fourth theme, Classic Draft: the look Omnia was built with in steps 1–7 (Neon Draft without the glow). It is the default for new projects and the fallback for unknown theme ids; Neon Draft stays as the glowing variant | User, step 8 |
| 2026-11-30 | Projects saved before step 8 store the theme id "neon-draft", so they now open in Neon Draft with its glow; switching them to Classic Draft is one click in Map settings. No migration, since the id they chose is still a valid theme | Claude Code, step 8 |
| 2026-11-30 | Themes gain the remaining fields the design lists: outline glow, fill and outline colour mixes (muted fills, pale outlines), walls between touching rooms, region title opacity, per-kind icon colours and icon size. Still data only; the project stores just the theme id, so the file format is unchanged (schema 5) | Claude Code, step 8 |
| 2026-11-30 | Glow is drawn as two wide, faint strokes under each outline rather than a canvas blur, which is far too slow for 2,000 rooms. It looks much the same, and panning the whole stress map still draws in under 5 ms a frame | Claude Code, step 8 |
| 2026-11-30 | SVG export draws glow with the same soft strokes as the screen, not an SVG filter as first planned, so the SVG matches the screen exactly and stays light to edit in design tools | Claude Code, step 8 |
| 2026-11-30 | Flat Blocks: solid fills muted slightly toward slate, thin darker outlines, square corners, 2.5 px white walls where rooms touch (thinner when zoomed out), dark room names on the fills, and its own palette for new regions. Outline: no fill, 1.25 px outlines mixed halfway to white, region titles at 70% opacity, smaller and lighter room names, icons at 85% size | Claude Code, step 8 |
| 2026-11-30 | Walls are drawn wherever an outer wall of one room lies on a facing outer wall of another (rooms meeting only at a corner do not touch), across layers, when both rooms are shown. The sheet index works them out only when a theme draws walls, and afterwards only for rooms that changed | Claude Code, step 8 |
| 2026-11-30 | A theme never changes stored colours: room and region colours stay as they are and the theme only mixes them for display. New regions take their colour from the current theme's palette | Claude Code, step 8 |
| 2026-11-30 | The theme picker is a row of four cards with small pictures drawn from each theme's data, at the top of Map settings. Changing theme is one undo step ("Change theme"). Panels stay dark in every theme | Claude Code, step 8 |
| 2026-11-30 | The Export dialog (Export image… in the project menu, Mod+Shift+E) offers format (PNG, SVG), area (whole map, selection, current view), theme (starts as the project's and does not change it), grid (starts as shown), and for PNG a scale of 1×, 2× or 4× (default 2×) and a transparent background. It shows the image size before exporting and remembers format, area, scale and background for the session | Claude Code, step 8 |
| 2026-11-30 | Whole map and selection exports are drawn at 100% zoom (one map unit per pixel), the whole map being the fixed map size if set, else everything on shown layers plus a cell of margin. A view export is exactly what is on screen. The PNG scale multiplies pixel density, so 2× looks the same as 1×, only sharper | Claude Code, step 8 |
| 2026-11-30 | PNG exports stay within 16,384 px a side and 134 million pixels (Chrome's canvas limits, with room for memory). If the chosen scale would go past them it is lowered to fit and the dialog says so; the whole stress map at 1× comes out at 0.41×. SVG has no such limit | Claude Code, step 8 |
| 2026-11-30 | Exports leave out editing aids: selection, handles, overlap marks, map-size shading and border, the screen frame, guides and tool previews. Hidden layers stay hidden, layer opacity is kept, room names follow the project setting, and tethers follow L (all of them, or none, since nothing is selected in an export) | Claude Code, step 8 |
| 2026-11-30 | The SVG is drawn by the map renderer through a recording stand-in for the canvas, so screen, PNG and SVG always match in every theme. It is plain SVG 1.1: colours as #rrggbb with separate opacity, text kept as text (halo and fill in one element), groups for background, grid, rooms, walls, doors, room names, region names, tethers, icons and text, each split by layer and labelled as Inkscape layers; empty groups are left out | Claude Code, step 8 |
| 2026-11-30 | An exported file is named after the project, plus " – sheet name" when the project has more than one sheet. Chrome remembers a separate folder for exports and for project files | Claude Code, step 8 |
| 2026-11-30 | A transparent PNG keeps door gaps in the theme's background colour (doors are drawn as a gap cut into the wall, then the door) | Claude Code, step 8 |
| 2026-11-30 | The minimap shows every room on shown layers as its parts in the theme's room colours, framed to the map size if set, else to everything on the sheet. It reads the saved map rather than drag previews, and reuses its picture until rooms, icons, layers, regions, map size, theme or its own size change, so it costs about 0.2 ms a frame. Click to centre the view there; drag the frame to move it from where it was grabbed; the wheel over it zooms about the middle of the view | Claude Code, step 8 |

#### v1 step 8, added after review

| Date | Decision | Source |
| --- | --- | --- |
| 2026-11-30 | A splash screen plays each time Omnia opens (about 2 seconds, while the map loads behind it) and flows into the start menu; a click or any key skips to the menu | User (answered Claude Code question, step 8) |
| 2026-11-30 | The tutorial is a Tour of Omnia organised by topic in chapters, not by build step | User (answered Claude Code question, step 8) |
| 2026-11-30 | The tour opens by itself once in each browser, the first time the map is shown (after the start menu, never over it); the ? button then offers it, the shortcut table and What's new. What's new entries no longer open by themselves | User (answered Claude Code question, step 8) |
| 2026-11-30 | The splash shows the white logo over a slow, soft cyan and green glow | User (answered Claude Code question, step 8) |
| 2026-11-30 | The logo keeps the draft's idea (the O as an L-shaped room with a square room in its corner, then MNIA) and is drawn as SVG shapes on a 100-unit cap height, so no font file is needed: the O is a square with a 6-unit wall between its rooms, the letters share a 22-unit stroke and flat ends (the A's apex is cut flat), and spacing is evened out by eye. The O alone is the browser-tab icon | Claude Code, step 8 |
| 2026-11-30 | Splash animation: a faint grid and the glow fade in, the O's two rooms trace their outlines and fill (as rooms are drawn in Omnia), MNIA rises in letter by letter, a light sweeps across, then the logo glides up into the start menu's header and the menu slides in. A key that skips it never reaches the map. With reduced motion turned on it is a plain fade. Tests and picture scripts turn it off | Claude Code, step 8 |
| 2026-11-30 | The Tour of Omnia has 8 chapters and 32 slides (the map, starting with the start menu; rooms; shapes, regions and groups; layers and selection; doors and keys; icons and text; sheets, presets and saving; looks and export), a chapter list down the side, and ends with a table of every shortcut built from the keymap (a test checks every keymap action is listed). Its first slide shows the logo | Claude Code, step 8 |
| 2026-11-30 | The ? button opens a small help menu: Tour of Omnia, Keyboard shortcuts (the tour's last slide) and What's new | Claude Code, step 8 |
| 2026-11-30 | Every What's new and tour picture is made by scripted scenes and was retaken with the finished v1 app (minimap hidden except where it is the subject). Picture scenes use original place names only | Claude Code, step 8 |
| 2026-11-30 | A start menu follows the splash every time Omnia opens: Continue (the autosaved world, picked first so Enter continues), New world, Load world…, Sample world, Recover…, Tour of Omnia, Keyboard shortcuts and Settings | User (answered Claude Code question, step 8) |
| 2026-11-30 | The interface says "world" instead of "project" (World menu, New world, Load world…, Rename world, file picker descriptions, file error messages, tour and What's new text). Files stay .omnia.json and nothing in them changes | User (answered Claude Code question, step 8) |
| 2026-11-30 | Settings holds this computer's preferences only: scroll and zoom input, minimap, all tethers, the splash animation, and showing the tour again. Map settings stay in the inspector | User (answered Claude Code question, step 8) |
| 2026-11-30 | Add a sample world, Lantern Hollow: hand-made (not random generation), 2 sheets, 27 rooms in four regions (one nested), every door type, two keys and two abilities each given by an icon on the same sheet, and notes; original names only. Opening it keeps the world open before it in Recover, like New and Load | User (answered Claude Code question, step 8) |
| 2026-11-30 | The start menu is a full-window modal over the map, so map shortcuts never fire while it is up. It sits over the same glow and grid as the splash; the logo glides up into its header and the items slide in one after another. Arrow keys move, Enter picks, Esc continues. A side card describes the item picked; for Continue it shows a picture of the world's sheet, its sheet and room counts, its file and when it was last saved | Claude Code, step 8 |
| 2026-11-30 | Continue is offered when the world has anything on it, or whenever the menu was opened from the map (World menu → Main menu), so there is always a way back. On a first visit with an empty world, New world comes first | Claude Code, step 8 |
| 2026-11-30 | With the splash animation turned off in Settings, the start menu appears at once; opening the menu from the map never replays the splash. Cancelling Load world's file picker stays on the menu quietly; a file that cannot be read says why on the menu | Claude Code, step 8 |
| 2026-11-30 | The Input section moves from Map settings in the inspector to Settings, since it is a preference for this computer, not part of the map | Claude Code, step 8 |
| 2026-11-30 | Small previews of a world or preset (the Continue card, preset thumbnails) leave out region titles and editing aids, which would crowd them | Claude Code, step 8 |

#### Hosting

| Date | Decision | Source |
| --- | --- | --- |
| 2026-12-01 | The app is hosted on GitHub Pages, built and published by a GitHub Actions workflow on every push to main (after the unit tests pass). It needs no server, is served over HTTPS (which Chrome's file access needs) and lives beside the code | Claude Code, hosting |
| 2026-12-01 | The build's base address comes from OMNIA_BASE (default '/'; the workflow sets '/<repository name>/'), and slide pictures written from the site root are prefixed with it, so the same code runs locally and under a sub-path | Claude Code, hosting |
| 2026-12-01 | Slideshow pictures get their own element per slide and fade in once loaded, and the tour fetches all its pictures when it opens, so a slow download never leaves the previous slide's picture on screen; a picture that cannot be fetched says so. Tour pictures are 16:9 to fill the frame | Claude Code, hosting |

#### v2 step 1: opening a level

| Date | Decision | Source |
| --- | --- | --- |
| 2026-12-24 | One world-map square is 4 level tiles by default, not the design's proposed 1: a typical room is 6 × 4 squares with 1-square doors, so at 1 there would be no space for a level; at 4, one tile is also the map's quarter-cell snap, so snapped rooms line up with the tile grid. The 16 × 9 screen frame covers 64 × 36 tiles | User (answered Claude Code question, v2 step 1) |
| 2026-12-24 | A level opens from the Open level button in the room inspector or with Enter, and is left with the Back button or with Esc once there is nothing left to cancel (as Esc already steps out of part editing and groups). Double-click stays part editing | User (answered Claude Code question, v2 step 1) |
| 2026-12-24 | Copying a room copies its level (paste, duplicate, Alt+drag, duplicated sheets and presets alike) as an independent copy; deleting a room deletes its level, without asking, and undo brings it back | User (answered Claude Code question, v2 step 1) |
| 2026-12-24 | Neighbouring rooms' outlines, names and doors show faintly around an open level from v2 step 1; their level contents and the connected view come with the neighbour view in step 7 | User (answered Claude Code question, v2 step 1) |
| 2026-12-24 | A room holds its level as an optional field that stays empty until something is drawn, so opening a level is never an edit; schema 6 adds it to rooms on sheets and in presets, with the tiles-per-cell setting. Elements are tagged by type and kept even when a build does not know the type | Claude Code, v2 step 1 |
| 2026-12-24 | A level's contents are measured from a map point that moves with its room and stays put when the room is resized; the tile grid starts at that point (at the room's top-left corner while the level is empty), so tiles stay lined up with what is drawn | Claude Code, v2 step 1 |
| 2026-12-24 | Tiles per map cell is a whole number from 1 to 16, set for the whole world, in Map settings and in an open level: whole tiles keep the map's cell lines on the tile grid | Claude Code, v2 step 1 |
| 2026-12-24 | An open level is view state, not saved: reloading opens on the map. A level is fitted to the window each time it opens, and leaving it brings back the map's view with the room selected | Claude Code, v2 step 1 |
| 2026-12-24 | Undoing or redoing something a level does not show (a map edit, a map-only setting) from inside a level returns to the map with a message, so no change happens out of sight; if the room itself goes, its level closes | Claude Code, v2 step 1 |
| 2026-12-24 | While a level is open the layers, outliner, presets, sheet tabs, minimap and map tools are hidden, and map shortcuts, copy, cut, paste and image export are off, because they act on a map that is out of sight. Enter on a focused button still presses that button | Claude Code, v2 step 1 |
| 2026-12-24 | Openings show even if the Doors layer is hidden, because they are part of the walls. A door on a neighbour's wall opens this room's wall too, and an incoming one-way door reads "from" its room | Claude Code, v2 step 1 |
| 2026-12-24 | Until merging and detaching are settled (open question, step 2), a merged room keeps the first level found among its rooms, and a detached part starts with no level | Claude Code, v2 step 1 |

#### v2 step 2: tiles and slopes

| Date | Decision | Source |
| --- | --- | --- |
| 2026-12-24 | When rooms merge or split, level contents follow the same rule as icons: everything stays where it is on the map and belongs to the room now holding that spot. Merging combines the levels; detaching a part takes the terrain inside it along. Replaces the step 1 stopgap | User (answered Claude Code, v2 step 2) |
| 2026-12-24 | In a level, dragging the Block tool fills a box, as the Room tool does on the map; holding Shift paints tile by tile, and a click places one tile | User (answered Claude Code, v2 step 2) |
| 2026-12-24 | Level terrain is made of pieces that fuse: touching pieces look like one solid mass, but each stroke stays a piece to click, move, resize, copy or delete, as room parts do. An eraser cuts through tile by tile | User (answered Claude Code, v2 step 2) |
| 2026-12-24 | Slopes are drawn by dragging from bottom to top, snapped to tiles, at any length and steepness; they are solid underneath, and a key flips one into a sloped ceiling | User (answered Claude Code, v2 step 2) |
| 2026-12-24 | Thin platforms (jump up through) arrive in v2 step 2 with blocks and slopes: the design lists them under Terrain and the build order does not say when | User (answered Claude Code, v2 step 2) |
| 2026-12-24 | Terrain is three new tagged element types, `block` (a list of boxes), `slope` (a box and its solid corner) and `platform` (a top edge), measured from the level's origin; the file stays at schema 6, which was made to hold them | Claude Code, v2 step 2 |
| 2026-12-24 | Touching blocks and slopes are drawn as one mass with one edge round it, in the room's colour, while staying separate pieces in the file; joining is only in the drawing, so nothing has to be split again to edit it | Claude Code, v2 step 2 |
| 2026-12-24 | Terrain tools always fit the tiles, even in Guide only mode, so ground lines up with doors and with other pieces; Guide only still applies on the map | Claude Code, v2 step 2 |
| 2026-12-24 | Blocks are trimmed to the room as they are drawn. Terrain that ends up outside later (room shrunk, piece moved) is kept, hatched in the overlap warning colour, counted in the inspector and selectable there | Claude Code, v2 step 2 |
| 2026-12-24 | The eraser cuts blocks (one cut right through becomes separate pieces), shortens or splits platforms, and takes a slope whole, because part of a slope is no longer a simple slope | Claude Code, v2 step 2 |
| 2026-12-24 | Boxes, slopes and platforms can be resized; painted or cut blocks of several boxes can be moved and erased but not resized, because stretching them has no clear meaning | Claude Code, v2 step 2 |
| 2026-12-24 | Detaching a part cuts blocks at the join so a floor through both rooms stays in both; slopes and platforms go whole to the room holding their middle. This goes a little further than the icon rule; approved with the step 2 plan | Claude Code, v2 step 2 |
| 2026-12-24 | Level keys: B block, S slope, P platform, E eraser, F flips a slope between floor and ceiling. They do nothing on the map | Claude Code, v2 step 2 |
| 2026-12-24 | The map and levels each have their own tools: a level opens with Select, and leaving it brings back the tool last used on the map | Claude Code, v2 step 2 |
| 2026-12-24 | Esc in a level steps back one thing at a time: cancel the stroke, put the tool down, clear the selection, return to the map; so it never leaves a level by surprise | Claude Code, v2 step 2 |
| 2026-12-24 | Copied terrain pastes at the same place in another level, moved inside if the room is smaller. Terrain pastes only in levels and rooms only on the map, with a notice otherwise | Claude Code, v2 step 2 |
| 2026-12-24 | A level whose last piece is removed becomes empty again, as if never drawn in, so opening and undoing leave no trace in the file | Claude Code, v2 step 2 |
| 2026-12-24 | What's New opens by itself again, once per new build step, after the start menu and never over the tour (asked for by the user; replaces the v1 step 8 decision that it only opens from the ? menu). It lists every v2 step as a chapter and starts at the first one not seen; someone new gets only the tour | Claude Code, v2 step 2 |
| 2026-12-24 | Slopes become free shapes edited by their points (drag, add, remove), as a small step of its own before step 3, because freehand needs the same shapes. Not in the design document's build order | User (accepted Claude Code's plan, v2 step 2b) |
| 2026-12-24 | One element type, `shape` (a ring of points), replaces `slope`; a slope is a shape with three points. The file goes to schema 7, and slopes in older worlds, presets and copied terrain are converted when opened or pasted | Claude Code, v2 step 2b |
| 2026-12-24 | The Select tool shows the points of a shape as soon as it is the only piece selected, with no separate mode to enter; points replace the resize box, so shapes are not stretched | Claude Code, v2 step 2b |
| 2026-12-24 | Dragging the small dot in the middle of an edge adds a point there (a click adds one without moving it); Delete removes selected points, never below three; Shift+click selects several, to drag or nudge together | Claude Code, v2 step 2b |
| 2026-12-24 | Points land on the tile grid; holding Mod while dragging places one anywhere in the room. This is the only way terrain leaves the grid until freehand (step 3) | Claude Code, v2 step 2b |
| 2026-12-24 | A shape may not cross, touch or fold back on itself: a dragged point stays at its last good spot, and a nudge or delete that would do it is refused with a notice. This keeps later cutting and joining reliable | Claude Code, v2 step 2b |
| 2026-12-24 | F turns a shape half round in its own box, which for a plain slope is the same floor and ceiling flip as before | Claude Code, v2 step 2b |
| 2026-12-24 | Edit points in the inspector turns a block into a shape, one way (undo brings the block back); not offered when the block has a hole or parts that only meet at a corner, because one ring of points cannot describe it | Claude Code, v2 step 2b |
| 2026-12-24 | The eraser still takes a shape whole, and detaching a part still sends it whole to the room holding its middle; cutting through shapes is left for step 3, where freehand needs it too | Claude Code, v2 step 2b |
| 2026-12-24 | Esc in a level lets go of selected points before the selection | Claude Code, v2 step 2b |

#### v2 step 3: freehand drawing

| Date | Decision | Source |
| --- | --- | --- |
| 2026-12-24 | With Freehand on, dragging with the ground tool draws the outline of a piece of ground, like a pencil; letting go joins the end to the start and fills it in | User (answered Claude Code, v2 step 3) |
| 2026-12-24 | Hand-drawn edges are tidied into a smooth line with few points, and each point can be rounded or sharp, on slopes and blocks turned into shapes too | User (answered Claude Code, v2 step 3) |
| 2026-12-24 | The Tiles / Freehand toggle changes every terrain tool: ground is drawn by hand, slopes, platforms and moved pieces ignore the grid, and the eraser is a round brush; holding Mod snaps to tiles for one drag | User (answered Claude Code, v2 step 3) |
| 2026-12-24 | The polygon-clipping library (MIT, with two small helper packages) does the cutting and trimming of shapes, which is easy to get subtly wrong by hand; it is used from one module only | User (accepted Claude Code's plan, v2 step 3) |
| 2026-12-24 | Shift+G switches Tiles / Freehand inside a level, in place of Guide only / Snap, which had almost no effect there; the map keeps its own setting | User (accepted Claude Code's plan, v2 step 3) |
| 2026-12-24 | The eraser cuts slopes and shapes instead of removing them whole, and detaching part of a room cuts them at the join like blocks (replaces the rules from v2 steps 2 and 2b) | User (accepted Claude Code's plan, v2 step 3) |
| 2026-12-24 | Shapes gain rounded points and holes and the file format moves to schema 8; both are optional, so older worlds open unchanged | Claude Code, v2 step 3 |
| 2026-12-24 | A rounded point curves the edges on both sides of it, following an arc; a flat edge runs on smoothly into a round end, and rounding one corner of a long wall does not bow the whole wall | Claude Code, v2 step 3 |
| 2026-12-24 | Hand-drawn lines are tidied by how they look on screen (to within 2 px), so zooming in gives finer shapes; clear corners stay sharp and long straight runs stay straight | Claude Code, v2 step 3 |
| 2026-12-24 | A stroke that crosses itself is filled without the crossing, and the parts that then only meet at a point become separate pieces, because one shape cannot touch itself | Claude Code, v2 step 3 |
| 2026-12-24 | The toggle and the eraser size are not saved with the world and are not undo steps, because they change how you draw and not what is drawn; each visit starts on Tiles with a 2-tile eraser | Claude Code, v2 step 3 |
| 2026-12-24 | The round eraser is 0.5 to 8 tiles wide, set at the top of the level; a block it cuts becomes a shape, because a block can only have square edges | Claude Code, v2 step 3 |
| 2026-12-24 | While dragging, nothing hand-drawn is added until the pointer is let go: only the line and a faint fill show, so long strokes stay quick | Claude Code, v2 step 3 |
| 2026-12-24 | Rounded points are drawn as circles and sharp ones as squares, so they can be told apart without selecting them | Claude Code, v2 step 3 |
| 2026-12-24 | If a cut cannot be worked out, the piece is left as it was and a notice says so; ground is never lost | Claude Code, v2 step 3 |
| 2026-12-24 | The Block tool is now called Ground, since it draws both blocks and freehand shapes; its key stays B | Claude Code, v2 step 3 |
| 2026-12-24 | The world map will show each room's level (its terrain), as its own small step 3b straight after step 3: it gives an overview of the whole world, and the neighbour view in step 7 can reuse it. This changes the design document's rule that only the open level is drawn | User (accepted Claude Code's recommendation, v2 step 3b) |
| 2026-12-24 | Show levels is switched with Shift+L, a toolbar button and Settings; it starts on and is remembered on this computer, not in the world, like tethers | User (accepted Claude Code's plan, v2 step 3b) |
| 2026-12-24 | Map image exports include levels when Show levels is on, so a picture matches the screen; in SVG they are shapes, not a picture | User (accepted Claude Code's plan, v2 step 3b) |
| 2026-12-24 | On the map, levels are for looking at only: clicks still pick the room and Enter opens its level. The minimap, preset thumbnails and the start menu's picture stay plain | User (accepted Claude Code's plan, v2 step 3b) |
| 2026-12-24 | Terrain left outside its room is not drawn on the map; the level still keeps and flags it | User (accepted Claude Code's plan, v2 step 3b) |
| 2026-12-24 | Terrain is drawn over the room's fill and under its outline, so walls, doors, names and icons stay clear, and a room lying over another hides its level too | Claude Code, v2 step 3b |
| 2026-12-24 | Levels fade out as a map cell goes from 3.2 to 1.6 px on screen (10% to 5% zoom at the usual cell size), and ground has an edge line from 16 px (50%): beyond that they are too small to read | Claude Code, v2 step 3b |
| 2026-12-24 | Each level's shapes are prepared once and reused until its contents change, so moving a room costs nothing extra; small pictures of levels were not needed, as 2,000 rooms with 40,000 pieces stay within the frame budget | Claude Code, v2 step 3b |
| 2026-12-24 | How levels look on the map is part of each theme: ground is the room's colour darkened, except in Flat Blocks, where it is lightened so it shows on solid rooms and dark names stay readable | Claude Code, v2 step 3b |

#### v2 step 4: surfaces, items, moving things

| Date | Decision | Source |
| --- | --- | --- |
| 2026-12-24 | A room's icon has its own place in the level: it is one icon (same kind, name and what it gives) that starts where it sits on the map, but moving it in the level does not move it on the map, so levels can be exact while the map stays tidy | User (answered Claude Code question, v2 step 4) |
| 2026-12-24 | Special surfaces are ground with a type (solid, kill, water, breakable, crumbling, bumper), picked in the Ground tool like door types: they draw as tiles or freehand, keep editable points, can be erased, and any piece can change type later | User (answered Claude Code question, v2 step 4) |
| 2026-12-24 | Moving things are shown still, with their path, arrows and a faint copy at every stop; nothing animates | User (answered Claude Code question, v2 step 4) |
| 2026-12-24 | An item placed in a level stays in the level unless its Show on the map switch is on, so small pickups do not crowd the map | User (answered Claude Code question, v2 step 4) |
| 2026-12-24 | The player figure starts 2 tiles tall; its height is one setting for the whole world | User (answered Claude Code question, v2 step 4) |
| 2026-12-24 | Step 4 is built in two parts, each reviewed and committed on its own: 4a (special surfaces, items, player figure) and 4b (moving things), because it is the largest step; the design's build order lists it as one | User (accepted Claude Code's plan, v2 step 4) |
| 2026-12-24 | Barrels in a level launch the player, with an arrow for the direction; the design only says barrels | User (accepted Claude Code's plan, v2 step 4) |
| 2026-12-24 | Deleting a room's map icon inside its level also deletes it from the map, because it is one icon | User (accepted Claude Code's plan, v2 step 4) |
| 2026-12-24 | Keys inside a level: I items, C player figure, M moving things, and 1 to 6 for the ground types; on the map M is still the minimap and 1 to 6 the door types | User (accepted Claude Code's plan, v2 step 4) |
| 2026-12-24 | A piece of ground stores its type as an optional `surface`, and water its current as `flow`; solid stores nothing, so ground drawn before this step reads the same. A type this build does not know is kept and drawn as solid | Claude Code, v2 step 4a |
| 2026-12-24 | Where types overlap they are drawn, and picked, in one fixed order from back to front: water, solid, breakable, crumbling, bumper, kill. Hazards and springs are never hidden behind plain ground | Claude Code, v2 step 4a |
| 2026-12-24 | Every type is told apart by a mark as well as a colour (spikes, waves or arrows, cracks, a broken outline, springs), so levels read without relying on colour; marks are left out once a tile is under 7 pixels | Claude Code, v2 step 4a |
| 2026-12-24 | 1 to 6 pick the type of the next piece with the Ground and Platform tools, and change the selected pieces with any other tool; one key does the obvious thing in each case. The Slope tool always draws solid | Claude Code, v2 step 4a |
| 2026-12-24 | A map icon that has not been moved in its level shows at its map spot, one tile large; its own place in the level is stored on the icon the first time it is moved or resized there, moves with the room, and is forgotten if the icon goes to another room | Claude Code, v2 step 4a |
| 2026-12-24 | Show on the map turns a level item into a real map icon (one cell large, on the Icons layer) and back, keeping its id, name and what it gives, so there is never a second copy to keep in step | Claude Code, v2 step 4a |
| 2026-12-24 | Items and player figures count as outside the room by their middle, and the eraser never touches them (Delete removes them); they are single things, not ground to be cut | Claude Code, v2 step 4a |
| 2026-12-24 | Icons on a hidden layer are hidden in the level too, and ones on a locked layer show but cannot be picked, so layers mean the same in both places | Claude Code, v2 step 4a |
| 2026-12-24 | An item in a level that gives a key or ability counts as a source of it: it clears the outliner warning, and a locked door's inspector links to that level | Claude Code, v2 step 4a |
| 2026-12-24 | Player figures are not shown on the world map; they are there to judge scale, which cannot be seen at map size | Claude Code, v2 step 4a |
| 2026-12-24 | I, C and 1 to 6 mean different things on the map and in a level: a key goes first to the action that works where the person is | Claude Code, v2 step 4a |
| 2026-12-24 | Only the selected pieces in view are outlined, because outlining every selected piece took moving 4,000 at once over one frame | Claude Code, v2 step 4a |
| 2026-12-24 | The barrel in levels becomes a Launch Pad: a pad with an arrow for where it launches the player. Replaces the barrel in the design's list of moving things | User (instruction, v2 step 4b) |
| 2026-12-24 | Moving things are four new element types (`mover`, `roller`, `trapDoor`, `launchPad`), and the file format moves to schema 10. Older worlds open unchanged; one that is not well formed is kept and left alone | Claude Code, v2 step 4b |
| 2026-12-24 | One drag draws a moving thing: from where it starts to its first stop, from a trap door's hinge to its other end, or from a launch pad to where it throws the player. More stops are added from the small dots, so the common case is one gesture | Claude Code, v2 step 4b |
| 2026-12-24 | Keys 1 to 4 pick the kind while the Moving things tool (M) is active; at other times 1 to 6 still set the type of ground | Claude Code, v2 step 4b |
| 2026-12-24 | A mover is a thin platform or a block, and can be switched in the inspector. It is drawn 3 tiles wide as a platform or 2 x 2 as a block, then resized | Claude Code, v2 step 4b |
| 2026-12-24 | A loop needs three stops; until then it goes back and forth, which would look the same. A rolling object only goes one way, first stop to last | Claude Code, v2 step 4b |
| 2026-12-24 | A selected path has a dot past its end to carry it on, as well as one on each leg. A thing with one stop shows no point, so dragging or deleting it acts on the whole thing | Claude Code, v2 step 4b |
| 2026-12-24 | Resizing changes the thing where it starts and moves its path along, so its stops keep their distances and stay on the tile lines | Claude Code, v2 step 4b |
| 2026-12-24 | Flip (F) also swaps a trap door's hinge, points a launch pad the other way and runs a path from its end | Claude Code, v2 step 4b |
| 2026-12-24 | A moving thing counts as outside the room when the middle of any stop is. A launch pad's arrow may leave the room, because it can throw the player through an opening | Claude Code, v2 step 4b |
| 2026-12-24 | Moving things go whole to the room holding where they start when rooms are merged or detached, and the eraser leaves them alone | Claude Code, v2 step 4b |
| 2026-12-24 | A box selection picks moving things where they start, not by their paths, so ground under a path can be selected without them | Claude Code, v2 step 4b |
| 2026-12-24 | All moving things share one theme colour (yellow), apart from the special surfaces' colours. They show the warning colour when outside the room | Claude Code, v2 step 4b |
| 2026-12-24 | On the world map moving things are outlines where they start, without paths, hidden once a tile is under 1.5 screen pixels | Claude Code, v2 step 4b |

#### v2 step 5: jump arcs, routes, callouts

| Date | Decision | Source |
| --- | --- | --- |
| 2026-12-24 | A jump arc is dragged from take-off to landing; a point at the top sets its height and lean, and it shows how far and high the jump is in tiles. Nothing checks whether it is possible | User (answered Claude Code question, v2 step 5) |
| 2026-12-24 | A route is drawn as one stroke, tidied into a smooth line with points to edit and arrows for its direction | User (answered Claude Code question, v2 step 5) |
| 2026-12-24 | Beats sit on a route and number themselves along it from 1, with an optional short text | User (answered Claude Code question, v2 step 5) |
| 2026-12-24 | An alternative idea is a kind of callout with its own look and an Idea tag, not a state any piece can have | User (answered Claude Code question, v2 step 5) |
| 2026-12-24 | Keys inside a level: J jump arc, R route, T callout, H hides or shows all markup, and 1 to 3 the kind of route. R and T stay Room and Text on the map | User (approved plan, v2 step 5) |
| 2026-12-24 | Markup (arcs, routes, beats, callouts) is not shown on the world map; routes across the map stay in the parking lot | User (approved plan, v2 step 5) |
| 2026-12-24 | Markup is flagged as outside only when all of it is outside its room, because routes and jumps often run out through a door | User (approved plan, v2 step 5) |
| 2026-12-24 | Whether markup is hidden is remembered on the computer, not saved in the world, like Show levels | User (approved plan, v2 step 5) |
| 2026-12-24 | Markup is three new element types in a level (jump arc, route, callout), and the file format moves to schema 11: older worlds open unchanged | Claude Code, v2 step 5 |
| 2026-12-24 | A jump arc is two half parabolas that meet at its top, so it can lean. Moving an end keeps its lean and height, and the top moves sideways in half tiles, since the middle of a jump is often between two tiles | Claude Code, v2 step 5 |
| 2026-12-24 | A beat stores how far along its route it is, never its number: numbers are worked out when shown, so they cannot go wrong | Claude Code, v2 step 5 |
| 2026-12-24 | Routes and callouts never keep to tiles, even with Tiles on: they show the way and are not built. The ends of a route are always sharp | Claude Code, v2 step 5 |
| 2026-12-24 | A route stroke is tidied into as few points as follow it closely, so it stays easy to edit | Claude Code, v2 step 5 |
| 2026-12-24 | Keys 1 to 3 also change the kind of selected routes, as 1 to 6 do for ground. F turns jumps and routes round | Claude Code, v2 step 5 |
| 2026-12-24 | Beat numbers and arrows keep their size on screen and shrink only when zoomed far out. The text of beats shows close up, so a level seen from afar is not covered in words | Claude Code, v2 step 5 |
| 2026-12-24 | Callout text is part of the level: it zooms with it and wraps, so a callout always covers the same place | Claude Code, v2 step 5 |
| 2026-12-24 | After typing a new callout the tool goes back to Select, and one left empty is not kept. A click without a drag puts the text beside the spot, and a double-click edits it | Claude Code, v2 step 5 |
| 2026-12-24 | Pasting or selecting markup while it is hidden shows it again, so nothing changes unseen | Claude Code, v2 step 5 |
| 2026-12-24 | The hide switch is also on the toolbar and in Settings | Claude Code, v2 step 5 |
| 2026-12-24 | Edits inside a level skip the checks that move doors with rooms, and what is outside a room is remembered as a list and not a map of pieces, which grew until Chrome paused to clean it up: needed to move 4,000 pieces at once smoothly | Claude Code, v2 step 5 |
| 2026-12-24 | Where a beat sits on a point of its route, the beat is shown and picked first; slide it along to reach the point, so its number is never covered | Claude Code, v2 step 5 |

#### v2 step 6: logic wires and camera zones

| Date | Decision | Source |
| --- | --- | --- |
| 2026-12-24 | Triggers are new pieces in a level (a lever, a pressure plate and an area to walk into), and a wire can also start from an item, such as a boss whose defeat opens a door | User (answered Claude Code question, v2 step 6) |
| 2026-12-24 | There is no spawner piece: a wire that ends on an item, such as an enemy or a key, means the trigger makes it appear, and the item gets a small mark | User (answered Claude Code question, v2 step 6) |
| 2026-12-24 | A camera zone is a box with a kind: Follow (the camera follows the player and never shows past the box) or Fixed (one still view). It can have a name, and nothing moves on screen | User (answered Claude Code question, v2 step 6) |
| 2026-12-24 | Levels have their own camera size, 32 × 18 tiles by default, as one setting for the whole world. The map's 16 × 9 cell screen frame stays as it is, since it covers 64 × 36 tiles and most rooms are smaller than that | User (answered Claude Code question, v2 step 6) |
| 2026-12-24 | Step 6 is built in two parts, 6a (triggers and wires) and 6b (camera zones), each with its own review, because they have little to do with each other | User (approved plan, v2 step 6) |
| 2026-12-24 | Wires stay in one level: they reach the doors in its room's own walls, but nothing inside other rooms | User (approved plan, v2 step 6) |
| 2026-12-24 | Ground cannot be wired; a trap door or a mover does that job | User (approved plan, v2 step 6) |
| 2026-12-24 | H also hides wires, trigger areas and camera zones. Levers and pressure plates stay, since they are real pieces | User (approved plan, v2 step 6) |
| 2026-12-24 | A wire to a door is only a note in the level and does not change the door on the map | User (approved plan, v2 step 6) |
| 2026-12-24 | Keys inside a level: W for triggers and wires and Z for camera zones, with 1 to 3 and 1 to 2 for the kind while the tool is active | User (approved plan, v2 step 6) |
| 2026-12-24 | There are two new level element types, `trigger` and `wire`, and the file format moves to schema 12. Older worlds open unchanged; a kind of trigger this build does not know is treated as an area | Claude Code, v2 step 6 |
| 2026-12-24 | A wire stores only the ids of its two ends and its text. Where it runs is worked out when it is drawn, so it always follows both ends, doors on the map included | Claude Code, v2 step 6 |
| 2026-12-24 | Deleting something deletes its wires in the same undo step, wherever it is deleted (level or map). A wire to something this build does not know is kept | Claude Code, v2 step 6 |
| 2026-12-24 | With the Logic tool, pressing on a trigger or an item starts a wire, a click on one selects it, and anywhere else places a trigger. A lever or plate can still be placed inside an area, since an area can cover a whole room | Claude Code, v2 step 6 |
| 2026-12-24 | A lever is 1 tile, and a pressure plate 2 tiles wide on the bottom of a tile. Freehand places them anywhere. Plates and areas can be resized, a lever cannot | Claude Code, v2 step 6 |
| 2026-12-24 | An area is picked by its edge, or by a click on nothing else inside it, so what is in it stays easy to pick. Once selected, dragging its inside moves it | Claude Code, v2 step 6 |
| 2026-12-24 | The same two things cannot be wired twice in the same direction; trying selects the wire that is there | Claude Code, v2 step 6 |
| 2026-12-24 | Wires hang a little and have their own dash, a plug where they start and an arrow where they end, so they can be told from routes and jumps without the colour. A loose wire is in the warning colour and ends in a cross | Claude Code, v2 step 6 |
| 2026-12-24 | What a wire says shows from 10 pixels a tile, or whenever the wire is selected, so a whole level stays readable from far out | Claude Code, v2 step 6 |
| 2026-12-24 | The plus on items that appear stays when H hides wires, because it says something about the item | Claude Code, v2 step 6 |
| 2026-12-24 | A trigger counts as outside the room by its middle, like items. Wires are never flagged as outside, only as loose | Claude Code, v2 step 6 |
| 2026-12-24 | Keys 1 to 3 pick the kind of trigger while the tool is active, and otherwise change selected triggers in place, keeping their wires | Claude Code, v2 step 6 |
| 2026-12-24 | Wires of an icon on a hidden layer are not drawn, but are kept and not called loose | Claude Code, v2 step 6 |
| 2026-12-24 | Wires are looked up by their own boxes instead of the level's spatial index, and their curves are worked out only when drawn or picked. A long wire crosses hundreds of index squares, which dropped frames when 600 of them moved | Claude Code, v2 step 6 |
| 2026-12-24 | A wire to something in an area starts from the area's top edge when the nearest edge is too close for the line to show, as for an enemy standing on its floor | Claude Code, v2 step 6 |
| 2026-12-24 | Camera zones are one new element type, `zone`, with a kind, a name and a box. The camera size is two numbers in the scale settings, 32 × 18 tiles to begin with and 4 to 256 allowed. The file format moves to schema 13, and older worlds gain only the camera size | Claude Code, v2 step 6 |
| 2026-12-24 | A zone is picked by its edge or by the tag in its corner, never by its inside, because a zone often covers the whole room and would get in the way of everything in it | Claude Code, v2 step 6 |
| 2026-12-24 | The tag shows the kind and name, keeps its size on screen, cuts long names short, and is left out when the zone is too small on screen | Claude Code, v2 step 6 |
| 2026-12-24 | Follow zones have a single line and Fixed zones a double one, so they can be told apart without reading or relying on colour. Zones have no fill, for the same reason they are not picked by their inside | Claude Code, v2 step 6 |
| 2026-12-24 | A click with the Camera tool places one screen round the pointer, kept inside the room where it fits and round the middle of the room where it does not. A dashed box shows it first. Clicking the edge or tag of a zone selects it instead | Claude Code, v2 step 6 |
| 2026-12-24 | The dashed one-screen box shows only while exactly one zone is selected, to keep the level calm. It turns to the warning colour when a Follow zone is smaller than one screen | Claude Code, v2 step 6 |
| 2026-12-24 | Only Follow zones are warned about as too small. A Fixed zone may be any size: its view is one screen on its middle, and the box is where the view applies | Claude Code, v2 step 6 |
| 2026-12-24 | Keys 1 and 2 also change selected zones, like the kinds of triggers. A kind of zone from a later version is treated as Fixed and kept as it is | Claude Code, v2 step 6 |
| 2026-12-24 | Detaching a room keeps each zone whole, in the room its middle is in, and pasting keeps only the middle inside the room, since zones may be larger than their room | Claude Code, v2 step 6 |
| 2026-12-24 | Wires cannot lead to camera zones, as the plan names only doors, moving things and items | Claude Code, v2 step 6 |

#### v2 step 7: trace photos, presets, neighbour view, export

| Date | Decision | Source |
| --- | --- | --- |
| 2026-12-24 | Trace photos are kept in the world file, shrunk to about 2,000 pixels on their longer side, so they are always there, on any computer | User (answered Claude Code question, v2 step 7) |
| 2026-12-24 | The neighbour view draws the levels of connected rooms in full but dimmed round the open one. One level is edited at a time, and double-clicking a neighbour opens it | User (answered Claude Code question, v2 step 7) |
| 2026-12-24 | Level presets have their own list in the same library: the Presets drawer lists level pieces inside levels and rooms on the map, and one library file shares both | User (answered Claude Code question, v2 step 7) |
| 2026-12-24 | Export image inside a level exports that level: all of it, the selected pieces or the current view, with switches for markup and wires, camera zones and neighbouring levels. One picture at a time | User (answered Claude Code question, v2 step 7) |
| 2026-12-24 | v2 step 7 is built in three parts, 7a (trace photos), 7b (level presets) and 7c (neighbour view, level export and the final speed check), each with its own review and commit | User (approved the v2 step 7 plan) |
| 2026-12-24 | U shows or hides trace photos and N the neighbour view, inside levels only | User (approved the v2 step 7 plan) |
| 2026-12-24 | Trace photos are only for the person drawing: they never show on the world map or in exported pictures | User (approved the v2 step 7 plan) |
| 2026-12-24 | Presets leave trace photos out, saved rooms too, so library files stay small. Copying or duplicating a room keeps its photos | User (approved the v2 step 7 plan) |
| 2026-12-24 | Trace photos turn in quarter turns only | User (approved the v2 step 7 plan) |
| 2026-12-24 | The neighbour view shows ground, items and moving things, but not the neighbours' markup, wires or camera zones | User (approved the v2 step 7 plan) |
| 2026-12-24 | Trace photos are a new element type, `trace`, that points at a picture in a new project list, `pictures`, so copies of a room or photo store the picture once. The file format moves to schema 14; older worlds gain only the empty list | Claude Code, v2 step 7 |
| 2026-12-24 | Photos are drawn again as WebP at 85% quality, at most 2,000 pixels on the longer side, which also leaves out details such as where they were taken. Chrome can't open iPhone HEIC files, so Omnia asks for a JPEG or PNG | Claude Code, v2 step 7 |
| 2026-12-24 | A photo is unlocked only while it is being adjusted, and the lock is not saved: clicks, selection boxes, Select all and the eraser always ignore the others. One rule covers every way of finishing (Done, Esc, clicking elsewhere) | Claude Code, v2 step 7 |
| 2026-12-24 | A new photo is as large as fits in the room, at 50% opacity, in the middle or where it was dropped. It never snaps to tiles, and arrows move it a quarter of a tile, because sketches rarely match the grid | Claude Code, v2 step 7 |
| 2026-12-24 | Photos sit behind the grid lines as well as the ground, so tiles can still be counted. They are cut off at the room's edge, except while being adjusted | Claude Code, v2 step 7 |
| 2026-12-24 | A picture no level shows is left out when saving, but kept until the world is closed so undo can bring its photo back | Claude Code, v2 step 7 |
| 2026-12-24 | Pasting a room or photo into another world brings its pictures along, in the same undo step | Claude Code, v2 step 7 |
| 2026-12-24 | Splitting a room keeps each photo whole, in the room its middle is in, and photos are never flagged as outside the room | Claude Code, v2 step 7 |
| 2026-12-24 | Dropping a file on Omnia never makes Chrome leave the page to show it. On the map, a dropped or pasted picture gets a message to open a level first | Claude Code, v2 step 7 |
| 2026-12-24 | Only pictures stored in the file are drawn, never links, so opening a world from someone else contacts no other site. A picture that can't be read shows as a dashed box | Claude Code, v2 step 7 |
| 2026-12-24 | Level presets are a list of their own in the world, `levelPresets`, beside the room presets. The file format moves to schema 15; older worlds and library files gain only the empty list | Claude Code, v2 step 7 |
| 2026-12-24 | ⌘⇧P works inside levels too, where it saves the selected pieces. With nothing selected it only says so | Claude Code, v2 step 7 |
| 2026-12-24 | A level preset keeps its pieces' place on the tiles: it is measured from its first whole tile, so what was drawn off the tiles stays off them by as much | Claude Code, v2 step 7 |
| 2026-12-24 | Dragged in, a level preset snaps by whole tiles, or goes anywhere in Freehand, with ⌘ swapping the two as for other pieces. It stays inside the room, except in a direction where it is larger than the room | Claude Code, v2 step 7 |
| 2026-12-24 | A map icon saved in a level preset becomes an item only in the level, so placing a preset never adds icons to the map | Claude Code, v2 step 7 |
| 2026-12-24 | Wires to doors are left out of level presets, because the doors belong to the room | Claude Code, v2 step 7 |
| 2026-12-24 | The drawer is open or closed for the map and levels together, as one setting. Its button is in the level's top bar, because the sheet tabs are hidden there | Claude Code, v2 step 7 |
| 2026-12-24 | Import and Export always act on both kinds of preset, and the message says how many of each, because the drawer lists one kind at a time | Claude Code, v2 step 7 |
| 2026-12-24 | Level presets keep their size in map cells when placed in a world with another tile size, as pasting already does | Claude Code, v2 step 7 |
| 2026-12-24 | Fix to step 7a: adding or adjusting a trace photo switches to the Select tool, and picking another tool finishes adjusting. Before, a photo added while drawing could not be moved until Select was chosen | Claude Code, v2 step 7 |
| 2026-12-24 | The neighbour view (N, or Neighbours in the level's top bar) is off at first and is remembered by the browser, not saved in the world, because it is a way of looking, not part of the design | Claude Code, v2 step 7 |
| 2026-12-24 | A neighbour is a room on a shown layer that a door on an outer wall leads to or from, wherever it is on the map. Rooms that only touch stay as faint outlines | Claude Code, v2 step 7 |
| 2026-12-24 | Neighbours show levers and pressure plates as well as ground, items and moving things, as those are things in the room. Player figures, trigger areas and pieces left outside their room are not shown | Claude Code, v2 step 7 |
| 2026-12-24 | Double-clicking a neighbour needs the Select tool, so drawing tools never change level by accident. Esc then goes to the map, not back through the levels visited | Claude Code, v2 step 7 |
| 2026-12-24 | Pictures of a level draw a tile at 32 px at 1×, and the whole level includes space for the labels at its doors. The file is named after the world and the room | Claude Code, v2 step 7 |
| 2026-12-24 | Pictures of a level leave out selections, warnings, pieces outside the room (ground is cut at the wall) and wires with an end missing, because they are for showing the design to others | Claude Code, v2 step 7 |
| 2026-12-24 | The markup, camera zone and neighbour switches in Export start as the level is shown on screen, so the picture matches what you see unless you change them | Claude Code, v2 step 7 |
| 2026-12-24 | With neighbours on, a picture of the whole level covers the whole of each neighbour beside it, but not one placed elsewhere on the map, which would make a mostly empty picture | Claude Code, v2 step 7 |
| 2026-12-24 | A picture of selected pieces has no room walls, neighbours or doors around them, only the pieces, the wires between them and a tile of margin | Claude Code, v2 step 7 |
| 2026-12-24 | Fix to step 3b: exporting the map as SVG failed when a level shown on it had rounded ground | Claude Code, v2 step 7 |
| 2026-12-24 | Fix to v1: PNG export sometimes stalled for one to seven seconds, because Chrome only makes PNGs in a page when nothing else is going on. A small background worker now makes the file, which does not wait | Claude Code, v2 step 7 |

### Open questions

- [x] Can rooms overlap, or should overlaps be blocked or flagged as likely mistakes?
- [x] Do regions nest (for example a Forest region containing an Upper Forest region)?
- [x] Which browser(s) will you use? This decides whether saving straight to a file on disk is available.
- [x] Is mouse and keyboard enough for v1, or do you also want tablet or pen support early?
- [x] Is "Omnia" the final name, and is `.omnia.json` an acceptable file extension?
- [x] Which of the *proposed* items in Features by area do you want in v1 versus later?

### Parking lot

Ideas that are not scheduled yet.

- Reachability checker: which rooms can be reached with a given set of abilities.
- Player-path overlay and progression order (show the intended route through the world).
- Engine data export for Godot and Unity; Tiled interop.
- Animated "map reveal" export for presentations.
- Auto-generated legend from icons and requirements.
- Sharing and multi-user editing.
- Tablet and pen support (touch gestures, on-screen tool access).
- Diagonal, curved and jagged room edges on the world map, per edge, on any part (the data model is built to allow this). Level terrain gets slopes and freehand shapes in v2.
- Corridor tool: click a path, set a width, and it generates the chain of rectangles; split and notch tools.
- Custom door types and styles.
- Dashed long-distance links between non-adjacent points (transit lines, elevators, teleporters), as on the Hollow Knight map.
- Custom icon upload and icon sets.
- Global preset library shared across all projects.
- Reference image layer and arrows and callouts on the world map (v2 adds a trace layer and callouts inside levels).
- Variants: snapshot a map state and compare it with another ("Layout A vs B"); version history.
- PDF export for printing.
- **Randomly generated maps (major feature):** generate a whole map with distinct regions, room shapes and connections, including randomly generated regions. The result opens as an ordinary map that can be edited like any other. Depends on the shape upgrade (diagonal, curved and jagged edges) for varied room shapes.
