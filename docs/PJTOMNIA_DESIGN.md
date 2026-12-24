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

v1 delivers a complete world-map sketching tool built on rectangle-based rooms, for visual ideation only. v2 adds level design inside world rooms. Ideas for later are in the parking lot.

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

v1 (world maps) and v2 (level design) are committed; everything else sits in the parking lot until it is scheduled.

**Diagram (roadmap, text version):**

```
v1 Foundation  --[gate: core tools solid; big map stays smooth]-->  v2 Level design   |   Parking lot (not scheduled)

v1 Foundation: rooms, grid, doors, icons, layers, undo, presets, saving, PNG and SVG export

v2 Level design: levels inside rooms, tiles and freehand, jump arcs, routes, logic wires, tracing

Parking lot: shaped edges on the world map; corridor, split and notch tools;
custom door types and icons; dashed long-distance links; global presets, legend;
world map reference image; variants and version history; PDF and engine export;
reachability check, random maps; jump checks, play mode
```

The gate is a proposal and nothing is dated. The dashed box holds the parking-lot ideas, including those once planned as v1.1, v1.2 and v2.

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
| 2026-12-24 | Added the Level design (v2) section; moved level layouts out of the parking lot; parked jump checks and play mode |
| 2026-11-30 | Added the build decisions from steps 1 to 8 to the decision log; the shortcut for Merge is now Mod+E; added Open, Save As, Export, search, minimap, tether and door-type shortcuts, the Classic Draft theme, and requirement tethers |
| 2026-11-29 | Added room labels with an overlay option to the parking lot |
| 2026-11-28 | Added randomly generated maps to the parking lot |
| 2026-11-28 | Moved every feature marked later to the parking lot; the roadmap now commits to v1 only |
| 2026-11-28 | First draft from the kickoff brief, the three reference maps and the answers to the first six questions |

## Level design (v2)

Level design is a second workspace in Omnia for sketching the inside of a world-map room as a side-view platformer level. Items marked *proposed* are Claude's suggestions.

### How it connects to the world map

- A level is the inside of one world room, saved in the same project file.
- *Proposed:* select a room and choose **Open level** in the inspector (double-click stays part editing). A Back button returns to the map.
- The room's outline is the level boundary. Its doors appear as openings in the walls, with their type and requirement.
- Keys, abilities and icons are shared. Icons in the room appear in its level as starting markers.
- Neighbouring rooms show faintly so passages line up, and a neighbour view shows connected rooms and their levels together.
- Changes flow both ways. Level content moves with its room. If a room shrinks, anything left outside is kept and flagged, never deleted.
- *Proposed:* copying a room copies its level, and deleting a room deletes it (undo brings it back).

### Scale and screen

- A project setting fixes how many level tiles make one world-map square. *Proposed* default: 1, so the 16 × 9 screen frame is 16 × 9 tiles.
- Changing the setting re-grids levels without moving anything drawn.

### Drawing terrain

A toggle switches between two ways of drawing. It changes how you draw, not what is already there, so one level can use both.

- **Tiles:** paint or drag solid blocks snapped to the grid, with slope pieces.
- **Freehand:** draw any shape, such as ramps and rounded ledges, ignoring the grid.

### Elements and tools

| Group | What it includes |
| --- | --- |
| Terrain | Solid ground, slopes, thin platforms, walls |
| Special surfaces | Kill floors, water and currents, breakable or crumbling blocks, bumpers |
| Moving things | Movers and their paths, rolling objects, trap doors, barrels |
| Items and doors | Pickups, save points, locks, exits |
| Player | Stick figure for scale, jump arcs drawn by hand |
| Logic wires | Triggers linked to the doors, movers or spawners they set off |
| Routes | Intended, secret and return paths with numbered beats |
| Camera | Screen frames and camera zones |
| Notes | Callouts with leader lines, alternative ideas |
| Trace layer | A photo of a paper sketch to draw over |
| Level presets | A jump puzzle or trap saved for reuse |

### Build rules

v2 follows the v1 rules: every edit is an undoable command, older project files are migrated on open, themes apply to levels, and only the open level is drawn (plus its neighbours in the neighbour view).

### Proposed v2 build order

1. Open a level from a room and return; level grid, scale setting, boundary and door openings.
2. Tile terrain and slopes.
3. Freehand drawing and the toggle.
4. Special surfaces, moving things, items and the player figure.
5. Jump arcs, routes, numbered beats and callouts.
6. Logic wires and camera zones.
7. Trace layer, level presets, neighbour view, level export and a performance test.

## Decision log, open questions & parking lot

Sixteen decisions are yours and two are Claude's proposals in the first table, which covers the design phase. All open questions are answered. The build decisions made by Claude Code during v1 follow in the second set of tables.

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
- Jump checks: set the player's size and jump distance, and flag jumps that cannot be made.
- Play mode: run a figure around a level to feel the jumps.
