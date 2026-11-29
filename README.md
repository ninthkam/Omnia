# Omnia

A browser-based sketchpad for drafting 2D game world maps. See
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
(2,000 rooms, 8,000 parts, 2,000 doors, 5 areas × 5 zones). Development builds only.

## Tests

```bash
npm test             # unit tests (Vitest): undo/redo, save/reopen, migration, geometry, input
npm run test:e2e     # browser tests (Playwright, installed Chrome, own server on port 5174)
npm run test:perf    # frame-time tests in Chrome
npm run test:all     # type check + all of the above
npm run shots        # remake the "What's new" pictures (public/whats-new); add a file, e.g. tests/shots/step4.spec.ts, for one step
```

## What's new popup

After each build step, `src/tutorial/whatsNew.ts` gets a new entry: a few
slides on the new features and how to use them. The newest entry opens by
itself once (remembered in this browser) and can be reopened from the **?**
button at the bottom of the toolbar. Its pictures are made by scripted scenes
in `tests/shots`.

## Layout

| Folder | What lives there |
| --- | --- |
| `src/model` | Plain, serialisable document types and defaults. No drawing code. |
| `src/commands` | Undoable commands and the undo/redo history. The only way the document changes. |
| `src/editor` | The Editor (document, previews, dispatch, selection), sheet index (drawing order, layers, overlaps), outliner rows, keymap actions, clipboard, paste, app preferences. |
| `src/storage` | Save format: serialise, open, migrate older files, keep unknown fields. |
| `src/geometry` | Grid snapping, snapping to rooms with guides and distances, rectangle maths, resize handles, the spatial index, outline fusing, door placement and keeping doors in step with rooms. |
| `src/view` | Camera (pan/zoom) and the canvas view that turns input into camera moves and tool gestures. |
| `src/render` | Canvas renderer. Reads the model, never changes it. |
| `src/tools` | Tools (Select, Room, Door). Gestures preview live and commit one command. |
| `src/dev` | Development-only helpers: the seeded stress-map generator. |
| `src/input` | Keymap data, wheel/trackpad handling, platform helpers. |
| `src/themes` | Themes as data (Neon Draft). |
| `src/ui` | Preact panels: toolbar, layers, outliner, inspector (map, room, region, door, keys and abilities), status bar, What's new popup. |
| `src/tutorial` | What's new slides for each build step (content as data). |
| `tests/fixtures` | Frozen project files from each schema version. Never edit them. |
