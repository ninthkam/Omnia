# Omnia

A browser-based sketchpad for drafting 2D game world maps, the side-view
levels inside their rooms (select a room and press Enter) and, from v3, a play
mode that tests a level with a character (press Enter again). See
`docs/PJTOMNIA_DESIGN.md` (design), `docs/PJTOMNIA_DECISIONS.md` (build
decisions) and `CLAUDE.md` (working rules).

## Setup

Needs Node.js 26 or later and Google Chrome. On this Mac Node is installed in
`~/.local/node`; add it to your shell with:

```bash
export PATH="$HOME/.local/node/bin:$PATH"
```

Then:

```bash
npm install
npm run dev          # http://localhost:5173
```

Open http://localhost:5173/?stress to load the seeded stress-test map
(2,000 rooms, 8,000 parts, 2,000 doors, 3,000 icons, 225 notes, about 1,000
tethers, 5 areas × 5 zones). Development builds only. It autosaves to a
browser store of its own, so it never replaces your own autosaved project.

## Saving

The project autosaves to this browser (IndexedDB) about a second after each
change and reopens on the next visit. Recovery snapshots are taken every 5
minutes of editing and before New, Open or Recover replace the map (the last
20 are kept; project menu → Recover). Mod+S saves a `.omnia.json` file with
Chrome's file access and writes to the same file afterwards; Mod+Shift+S is
Save As and Mod+O is Open. Preset libraries are `.omnia-presets.json` files.
Tabs share one autosave and the last to save wins, so each tab warns while
Omnia is open in another.

## Themes, export and the minimap

Four themes (Classic Draft, the default; Neon Draft; Flat Blocks; Outline) are picked in Map settings;
the theme is saved in the project and changing it is undoable. Mod+Shift+E
(or project menu → Export image…) exports the sheet being shown as PNG (1×,
2× or 4×, optional transparent background) or SVG: the whole map, the
selection or the current view, in any theme, grid on or off. Both formats
are drawn by the map renderer itself (SVG through a recording context in
`src/export/svgContext.ts`), so they match the screen. The minimap sits in
the bottom-right corner of the map; M shows or hides it.

## Tests

```bash
npm test             # unit tests (Vitest): undo/redo, save/reopen, migration, geometry, input
npm run test:e2e     # browser tests (Playwright, installed Chrome, own server on port 5174)
npm run test:perf    # frame-time tests in Chrome (each theme, minimap, export of the stress map)
npm run test:all     # type check + all of the above
npm run shots        # remake the "What's new" pictures (public/whats-new); add a file, e.g. tests/shots/step4.spec.ts, for one step
```

## Start menu, tour and What's new

Each time Omnia opens, a short splash flows into the start menu
(`src/ui/StartScreen.tsx`; the logo's shapes are in `src/ui/logo.ts`):
Continue, New world, Load world, Sample world (`src/samples/sampleWorld.ts`), Sample level (`sampleLevel.ts` beside it),
Recover, the tour, shortcuts and Settings (this computer's preferences). A
click or any key skips the splash; World menu → Main menu brings the menu
back. The Tour of Omnia (`src/tutorial/tour.ts`) walks through every feature
in chapters and ends with a table of every shortcut, built from the keymap.
It opens by itself the first time the map is shown in a browser. The **?** button at
the bottom of the toolbar reopens it, jumps to the shortcut table, or shows
What's new (`src/tutorial/whatsNew.ts`, one entry per build step). Their
pictures are made by scripted scenes in `tests/shots` (`npm run shots`).

## Hosting

Every push to `main` builds the app and publishes it to GitHub Pages
(`.github/workflows/pages.yml`), at `https://<user>.github.io/<repository>/`.
One-time setup on GitHub: Settings → Pages → Source: **GitHub Actions**. To
try a Pages-style build locally:

```bash
OMNIA_BASE=/Omnia/ npm run build
OMNIA_BASE=/Omnia/ npx vite preview   # http://localhost:4173/Omnia/
```

## Layout

| Folder | What lives there |
| --- | --- |
| `src/model` | Plain, serialisable document types and defaults. No drawing code. |
| `src/commands` | Undoable commands and the undo/redo history. The only way the document changes. |
| `src/editor` | The Editor (document, previews, dispatch, selection, the shown sheet), sheet index (drawing order, layers, overlaps), outliner rows, keymap actions, clipboard, paste, presets, the project's link to its file (New, Open, Save, Recover), app preferences. |
| `src/storage` | Save format (serialise, open, migrate older files, keep unknown fields), preset library files, file pickers with a download fallback, autosave and recovery snapshots in IndexedDB. |
| `src/geometry` | Grid snapping, snapping to rooms with guides and distances, rectangle maths, resize handles, the spatial index, outline fusing, walls shared by touching rooms, door placement, and keeping doors, icons and notes in step with rooms. |
| `src/view` | Camera (pan/zoom, one per sheet), the canvas view that turns input into camera moves and tool gestures, the in-place text box, dragging presets onto the map, play mode's loop, and the minimap. |
| `src/render` | Canvas renderer (also draws preset thumbnails and exports). Reads the model, never changes it. |
| `src/play` | Play mode's simulation: the ground as one outline, the character's body and movement, where it starts, the camera and the clock. In tiles and seconds; reads the level once and never changes the document. |
| `src/export` | PNG and SVG export: what an export covers and its size, and the SVG recording context the renderer draws into. |
| `src/tools` | Tools (Select, Room, Door, Icon, Text). Gestures preview live and commit one command. |
| `src/dev` | Development-only helpers: the seeded stress-map generator. |
| `src/samples` | The hand-made sample world and sample level offered on the start menu. |
| `src/icons` | The built-in icon glyphs, as SVG path data (canvas, panels and SVG export share them). |
| `src/input` | Keymap data, play mode's keyboard and gamepad controls, wheel/trackpad handling, platform helpers. |
| `src/themes` | Themes as data (Classic Draft, Neon Draft, Flat Blocks, Outline). |
| `src/ui` | Preact panels: toolbar with the project menu, layers, outliner, inspector (map with theme picker, room, region, door, icon, note, keys and abilities), tool option bars, sheet tabs, presets drawer, Recover list, Export dialog, minimap, other-tab warning, status bar, start screen (splash and menu) and logo, Settings, help menu, tour and What's new popups. |
| `src/tutorial` | The Tour of Omnia and What's new slides for each build step (content as data). |
| `tests/fixtures` | Frozen project files from each schema version. Never edit them. |
