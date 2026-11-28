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

## Open questions

Anything Claude Code needs the project owner to answer.

| Date | Question | Step |
| --- | --- | --- |
