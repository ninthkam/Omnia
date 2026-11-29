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

v1 delivers a complete world-map sketching tool built on rectangle-based rooms, for visual ideation only. Ideas for later versions are in the parking lot.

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
| Merge parts into one room | Mod+M |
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

v1 is the only committed version; everything else sits in the parking lot until it is scheduled.

**Diagram (roadmap, text version):**

```
v1 Foundation  --[gate: core tools solid; big map stays smooth]-->  Parking lot (not scheduled)

v1 Foundation: rooms, grid, doors, icons, layers, undo, presets, saving, PNG and SVG export

Parking lot: diagonal/curved/jagged edges; corridor, split and notch tools;
custom door types and icons; dashed long-distance links; global presets, legend;
reference image, callouts; variants and version history; PDF export;
reachability check, random maps; other map types, engine export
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
| 2026-11-28 | Added randomly generated maps to the parking lot |
| 2026-11-28 | Moved every feature marked later to the parking lot; the roadmap now commits to v1 only |
| 2026-11-28 | First draft from the kickoff brief, the three reference maps and the answers to the first six questions |

## Decision log, open questions & parking lot

Eleven decisions are yours and two are Claude's proposals; the open questions below need an answer before development starts.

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
- Room interior and level-layout map types.
- Engine data export for Godot and Unity; Tiled interop.
- Animated "map reveal" export for presentations.
- Auto-generated legend from icons and requirements.
- Sharing and multi-user editing.
- Tablet and pen support (touch gestures, on-screen tool access).
- Diagonal, curved and jagged room edges, per edge, on any part (the data model is built to allow this).
- Corridor tool: click a path, set a width, and it generates the chain of rectangles; split and notch tools.
- Custom door types and styles.
- Dashed long-distance links between non-adjacent points (transit lines, elevators, teleporters), as on the Hollow Knight map.
- Custom icon upload and icon sets.
- Global preset library shared across all projects.
- Reference image layer for tracing over sketches; arrows and callouts.
- Variants: snapshot a map state and compare it with another ("Layout A vs B"); version history.
- PDF export for printing.
- **Randomly generated maps (major feature):** generate a whole map with distinct regions, room shapes and connections, including randomly generated regions. The result opens as an ordinary map that can be edited like any other. Depends on the shape upgrade (diagonal, curved and jagged edges) for varied room shapes.
