# Test fixtures

Frozen sample project files. **Never edit a fixture after it is committed**:
each one stands for files people already have on disk.

- `v1-baseline.omnia.json`: the schema version 1 layout as first released (step 1).
- `v1-rooms.omnia.json`: version 1 with three rooms (one with two parts) and one overlap (step 2).
- `v2-baseline.omnia.json`: schema version 2 (step 3): nested regions, a group,
  a two-part room, tags and notes.
- `v2-requirements.omnia.json`: version 2 with two requirements (name and colour,
  no kind yet), saved before step 5 changed requirements and doors.
- `v3-doors.omnia.json`: schema version 3 (step 5): requirements with a kind, and
  three doors on one room: a locked exit needing a key, an ability gate, and an
  open door into the Corridor next to it.
- `v4-icons.omnia.json`: schema version 4 (step 6): the v3 doors sample plus three
  icons (a key in the Corridor that gives the Red Key, a recoloured boss in the
  arena, a loose save point with an unknown field) and two notes (a loose label
  and a green sticky note in the arena).
- `v5-presets.omnia.json`: schema version 5 (step 7): the v4 icons sample plus a
  second, empty sheet (Underground) and one preset, "Arena and corridor": both
  rooms (grouped, in nested regions) with their three doors, two icons, the
  sticky note, the two regions and both requirements, plus an unknown preset
  field.
- `v6-levels.omnia.json`: schema version 6 (v2 step 1): the v5 presets sample at
  8 level tiles per cell, with a level in the arena, both on the sheet and in the
  preset. Its elements are of a type no build knows, with unknown fields.
- `v6-slopes.omnia.json`: version 6 as written by v2 step 2: the v6 levels sample
  plus terrain on the sheet and in the preset: a block, a slope of each kind
  (one with an unknown field) and a platform.
- `v7-shapes.omnia.json`: schema version 7 (editable shapes): the same terrain with
  the slopes as shapes, plus a five-point hill with an unknown field.
- `v8-freehand.omnia.json`: schema version 8 (v2 step 3): the v7 shapes sample plus a
  shape with rounded points (one with an unknown field) and one with a hole.
- `v1-unknown-fields.omnia.json`: version 1 with extra fields at every level,
  including a part of a shape type this build does not know. All of them must
  survive opening, editing and saving.

When the schema version goes up, add `vN-baseline.omnia.json` saved by the
old build before changing the layout, and a migration in
`src/storage/migrate.ts`. `tests/unit/storage.test.ts` opens every fixture.
- `v9-surfaces.omnia.json`: schema version 9 (v2 step 4a): the v8 freehand sample plus
  every special surface (and one from a later version), items that give and need
  something, a player figure, a player height, and a map icon with its own place in
  its level.
- `v10-moving.omnia.json`: schema version 10 (v2 step 4b): the v9 surfaces sample plus
  a mover each way (back and forth, and in a loop), a rolling object, a trap door
  and a launch pad, on the sheet and in the preset, with unknown fields on a mover
  and on one of its stops.
- `v11-markup.omnia.json`: schema version 11 (v2 step 5): the v10 moving sample plus a jump arc,
  a secret route with two beats (saved out of order), a return route, a callout and
  an idea, with unknown fields on the arc, on a point and on a beat.
- `v12-logic.omnia.json`: schema version 12 (v2 step 6a): the v11 markup sample plus a lever, a
  pressure plate, an area and a kind of trigger from a later version, wires to a
  mover, an item and a door (one from a map icon), and a wired plate in the preset,
  with unknown fields on a trigger and on a wire.
- `v13-zones.omnia.json`: schema version 13 (v2 step 6b): the v12 logic sample plus a camera size,
  a follow zone, a named fixed zone with an unknown field, a kind of zone from a
  later version, and a zone in the preset.
- `v14-photos.omnia.json`: schema version 14 (v2 step 7a): the v13 zones sample plus two pictures
  (one with an unknown field) and two trace photos, one turned and in front of the ground.
- `v15-level-presets.omnia.json`: schema version 15 (v2 step 7b): the v14 photos sample plus two level
  presets, one with a wired lever, a key of its own and unknown fields.
- `v16-characters.omnia.json`: schema version 16 (v3 step 2): the v15 level presets sample plus a second
  character profile in use (other numbers, fall damage, Run switched off and linked to an ability the
  player lacks), with unknown fields on it, on an ability from a later version and on the play settings.
- `v17-moves.omnia.json`: schema version 17 (v3 step 3a): the v16 characters sample with wall slide, wall jump,
  double jump, dash and glide on both profiles, some switched on or off and one linked to an ability.
- `v18-climbing.omnia.json`: schema version 18 (v3 step 3b): the v17 moves sample with climbing and stamina on both
  profiles (one linked to an ability the player lacks), and climbable ground on tiles and freehand in a level.
- `v19-swimming.omnia.json`: schema version 19 (v3 step 4a): the v18 climbing sample with swimming and air on both
  profiles (the one in use sinks, and has Swim linked to an ability the player lacks).
- `v20-currents.omnia.json`: schema version 20 (v3 step 4b): the v19 swimming sample with the swim dash and water breath
  on both profiles (on in the one in use, which cannot swim), and a strong current in the level's water.
- `v21-weight.omnia.json`: schema version 21 (v3 step 5a): the v20 currents sample with a weight and a break height on both
  profiles (heavy, in the one in use).
- `v22-speeds.omnia.json`: schema version 22 (v3 step 5b): the v21 weight sample with speeds on some of its movers and
  rolling objects.
- `v23-obstacles.omnia.json`: schema version 23 (v3 step 6a): the v22 speeds sample with mines, patrol drones, wind and a wire to
  some of it.
- `v24-hunters.omnia.json`: schema version 24 (v3 step 6b): the v23 obstacles sample with crushers, chase drones and rocket
  turrets, some with their own range and speed.
