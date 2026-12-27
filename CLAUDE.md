# Project Omnia

Omnia is a browser-based sketchpad for drafting 2D game world maps (Hollow Knight-style metroidvania layouts), the side-view levels inside their rooms and a play mode that tests those levels with a character. It is a tool for visual ideation: quick to draw in, reliable to save, and able to handle very large worlds.

The master design document is `docs/PJTOMNIA_DESIGN.md`. Read it before starting any task. If this file and the design document disagree, stop and ask me.

## Scope

- v1 (world maps), v2 (level design) and v3 (play mode) are built and live, and must keep working. Build **v3.1 (walking between levels)** now: the character walks through a door into the next level, as described under "Next update (v3.1)" in the design document. Items marked *proposed* there are suggestions: raise them in the plan for the step that needs them.
- Everything in the design document's Parking Lot is out of scope (shaped edges on the world map, corridor tool, links, variants, world map reference image, random map generation, reachability check, tablet/pen support, engine export, PDF export, and so on). **Combat** is not in v3.1 either (decided 2026-12-26, after the design document was written): do not build it, but do not block it. Enemy, mini-boss and boss icons stay harmless markers.
- Do not build Parking Lot features, but do not block them either. See "Architecture rules".
- Target browser: **Chrome**. Editing is mouse and keyboard only; play mode takes keyboard and gamepad.

## Architecture rules (do not break these)

1. **Rooms are made of parts.** A room is a set of parts. In v1 every part is a rectangle, stored as a tagged type (for example `type: "rect"`) so new part types can be added later without migrating old files. All geometry lives in parts. Parts of one room fuse into a single outline.
2. **One-way edits.** Tools issue commands, commands change the document model, and everything else (renderer, storage, export, UI) only reads the model. Never mutate the model directly from UI or tool code.
3. **Every edit is an undoable command.** One user gesture (a whole drag, a whole paste) is one command. Undo and redo must work from the very first feature.
4. **The model contains no drawing code.** It is plain, serialisable data.
5. **Stable ids.** Every item has a permanent id. Doors attach to wall segments of a room's outline by stable reference and follow when the room is resized.
6. **Versioned save format.** The project file is JSON with a `schemaVersion`. Older files are migrated forward on open. Unknown fields are preserved, never dropped.
7. **Canvas rendering, visible-only drawing.** Draw only what is in the current view, and use a spatial index for hit-testing and marquee selection. The app must stay smooth on a Hollow Knight-sized map (hundreds of rooms, thousands of parts).
8. **Themes are data.** The look (colours, outline weight, fill opacity, glow, wall, door and icon style) is a theme applied to the same map data.

## Data model (summary)

Project (one `.omnia.json` file) contains: settings (theme, grid, scale), requirements (named abilities and keys), a preset library, and one or more map sheets.

A map sheet contains: layers (every item sits on exactly one), groups (editing convenience only), regions, rooms, doors, icons and notes.

- **Regions** have a name and colour and **nest to any depth**. A child inherits its parent's colour unless overridden. Rooms inherit region colour and can override it.
- **Doors** attach to a wall and can connect two rooms or mark a single exit. Types: open, locked, breakable surface, one-way, secret, ability gate. Locked doors and gates can reference a named requirement.
- **Overlaps:** overlapping rooms are flagged on the map and listed in the outliner, with a setting to block overlaps entirely. Parts of the same room may overlap.
- **Grid:** the unit is abstract, with an optional project setting that maps one cell to game pixels. Two modes: guide only, or snap (full, half or quarter cell). A movable screen-frame overlay (default 16 x 9 cells) shows one camera view.

- **Levels (v2):** one side-view level per room, saved in the same project file. The room outline is the level boundary and its doors are openings. Content moves with its room; anything left outside after a resize is kept and flagged. Terrain is drawn as snapped tiles or freehand (a toggle), and both can share a level. New shapes are new tagged types. The world map also shows each room's ground (Show levels), and only what is in view is drawn.
- **Play mode (v3, v3.1):** runs a test character in a level and, from v3.1, through its doors into the next ones. It reads the model and keeps its own runtime state, so playing never changes the saved world and is not an undo step. The simulation uses a fixed time step and is kept separate from drawing. Character profiles are saved data with a schema migration. Gamepad bindings are keymap data too.

## Saving and export

- Autosave to browser storage within about a second of a change, with rolling recovery snapshots.
- Save and Open use Chrome's file-access API to write straight to a `.omnia.json` file on disk.
- Export PNG and SVG (whole map, selection or current view; grid on or off; theme applied). Preset libraries import and export as files.

## Way of working

- **Plan first.** Before writing code in a new session or a new step, state the plan and wait for my approval.
- **Follow the v3.1 build order below, one step at a time.** After each step: show it running, summarise what changed, and stop for my review before starting the next step.
- **Commit after every approved step** with a clear message, so any step can be rolled back.
- **Test the risky parts early:** going through doors in walls, floors and ceilings, what each room remembers, movement and collision (including freehand shapes), that playing leaves the world unchanged, command and undo/redo behaviour, save then reopen (including migration of older files), and a large-map performance test. A step is not done until its tests pass.
- **Keep it simple.** Prefer small, readable modules. Ask before adding a new dependency, and say why it is needed.
- **Keyboard shortcuts** are listed in the design document and are proposals; implement them as configurable keymap data, not scattered through the code.
- **Keep a decision log in `docs/PJTOMNIA_DECISIONS.md`.** It already has two tables, *Decisions* and *Open questions*; keep adding to them. Whenever you make or change a design decision while building (a technical choice, a behaviour the design document leaves open, or any departure from it), add a row immediately. Use this row format so I can paste it straight into the master design document's decision log: `| YYYY-MM-DD | Decision, with a one-line reason | Claude Code, v3.1 step N |`. Put anything you need me to answer in *Open questions*. At the end of every step, list the new rows in your summary. Never edit `docs/PJTOMNIA_DESIGN.md` itself; I update the master document.
- Do not silently diverge from the design document. If a decision contradicts it, flag it in your summary as well as logging it.
- If the design document is ambiguous or missing something, ask me rather than guessing.

## v3.1 build order

The design document gives no order for v3.1, so this one is *proposed*.

1. Walk through doors: into the next level through walls, floors and ceilings, with a short fade; rooms remember what was done in them; dying returns to the door last used or a save point touched since.
2. Try it on a whole world: run trails in every room visited, a sample world with levels to walk through, and a performance test on a very large world.
