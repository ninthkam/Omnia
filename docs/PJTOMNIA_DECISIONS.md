# Project Omnia: Build Decisions Log

Claude Code keeps this file during the build. Every design or technical decision made while building is added here as soon as it is made. Rows use the same format as the Decision log in the master design document, so they can be pasted straight in.

Row format: `| YYYY-MM-DD | Decision, with a one-line reason | Claude Code, step N |`

## Decisions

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

## Open questions

Anything Claude Code needs the project owner to answer.

| Date | Question | Step |
| --- | --- | --- |
