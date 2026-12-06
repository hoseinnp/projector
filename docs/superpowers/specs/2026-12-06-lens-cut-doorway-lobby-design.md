# Lens room cut + doorway-strip lobby

Design for more cinematic room transitions and a lobby that feels like a cinema, not a gauge.

## Goal

Room changes should feel like a camera racking focus through a soft dark beat, not a website wipe. The lobby chooser should feel like a row of lit doorways, not a car dial with a needle.

## Decisions (locked)

| Topic | Choice |
| --- | --- |
| Cut style | Lens move: slight push-in / pull, soft blur (rack focus) |
| Forward vs back | Forward = full move; back = quicker and lighter |
| Framing | Whole frame — click / dial origin does not drive a circle wipe |
| Light | Dim through a soft black mid-beat, then brighten into the new room |
| Implementation | Full-screen lens layer over the stage (not animating each room’s filters alone) |
| Lobby chooser | Horizontal doorway strip replacing the round dial |
| Scope | Both the cut and the doorway strip in one pass |

## Out of scope

- Film-detail shared-element morph
- Era load-sequence redesign
- Shelf / button micro-motion polish
- New particle gimmicks or decorative overlays on hero media
- Keeping any form of the needle gauge

## Architecture

### Lens layer

- Add a single full-screen overlay above `#stage` rooms (for example `#lens`), owned by the room-navigation path in `projector-app/ui/js/app.js`.
- On `go()` when `prev !== next` and motion is on:
  1. Show the lens layer.
  2. Animate push-in + blur + exposure dip on the lens, with a slight scale on the stage beneath so the frame feels like one camera move.
  3. At the soft-black mid-beat, swap which room is visible (same enter/leave hooks as today; only the moment of visibility shifts under the lens).
  4. Animate the lens opening: blur clears, light returns, settle.
  5. Hide the lens layer; clear busy flag.
- Forward duration target: about **0.8–1.0s** total.
- Back duration target: about **half** of forward, gentler push, shorter dark beat.
- While busy, ignore further room changes (preserve today’s busy lock).
- Remove the current circle `clipPath` wipe and the prev-room scale/blur pair as the primary cut.

### Motion off

- When the existing motion setting is off: skip the lens layer entirely.
- Keep a short opacity fade (~180ms), same spirit as today, for speed and accessibility.

### Sound

- Retune `SFX.cut()` (and add a quieter back variant if needed) so the cue matches the dip: soft whoosh / low thump, not a sharp UI click.
- Forward plays the full cue; back plays a shorter, quieter version.
- Respect the existing sound toggle.

### Doorway-strip lobby

Replace the dial SVG + needle + circular stop buttons in `room('lobby')` with:

- **Kept:** light-field canvas, fanart wash, vignette, “Now showing”, hint row. Keep the Gate logo as a brand mark in the lobby (not as a clickable dial hub).
- **New:** a horizontal strip of seven doorways for the existing `STOPS` (Movies, TV, Moods, Eras and years, Continue, Surprise me, Booth).
- Selected doorway is brighter and slightly forward; neighbors stay quieter in the dark.
- Title + short supporting line under the strip (same copy sources as today’s label: name, line, count).
- Input unchanged in meaning: left/right (and wheel) move selection with detent sound; Enter / click on a doorway enters that stop and runs the forward lens cut; returning from a room restores the last selected stop.
- No card grid, no scrolling page of links, no needle.

Visual bar: cinema doorway / corridor light, not website navigation. Light and type do the hierarchy; avoid stickers, pills, and floating badges on the strip.

## Data flow

Unchanged library / room model. Only presentation of lobby selection and the `go()` / `back()` transition presentation change. Room `enter` / `leave` / `shown` hooks still run; timing of “visible” may align with the mid-beat swap under the lens.

## Error handling and edge cases

- If motion is interrupted or animation promise rejects, clear busy and leave a consistent room `on` state (one room visible, lens hidden).
- First load into lobby (no previous room): no lens cut.
- `go` to the same room id: no cut (same as skipping when `prev === next`).
- Modal open / loading sequence: existing guards stay; lens cut only for room navigation.

## Testing

- Motion on: lobby → Movies (full lens + dark beat); Esc back (short lens).
- Motion off: same path is a quick fade only.
- Sound on/off: cut cues respect the toggle.
- Keyboard, mouse, and gamepad still select stops and enter rooms.
- Capture before/after for lobby and for a forward + back cut (look review).
- `cargo test` in `projector-app/src-tauri` still expected before PR merge for any code change; this design doc alone does not require it.

## Follow-ups (not this pass)

- Detail-screen shared-element morph from poster
- Load-sequence and micro-motion realism passes
