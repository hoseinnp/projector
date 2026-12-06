# Lens room cut + doorway-strip lobby Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> This pass is being handed to another coding agent. The section **Prompt** below is the complete brief. Implement it. Do not expand scope.

**Goal:** Room changes feel like one camera racking focus through a soft black beat, and the lobby chooser is a row of lit doorways instead of a needle dial.

**Architecture:** A single `#lens` overlay above `#stage` owns the cut (push, blur, dip to black, swap rooms, open). The lobby `room('lobby')` replaces the dial SVG with a horizontal doorway strip. Library data, room ids, and Rust stay untouched.

**Tech Stack:** Vanilla JS (Web Animations API), CSS, synthesized Web Audio in `sound.js`. Tauri app; UI lives in `projector-app/ui/`. No new dependencies. No UI unit-test runner exists — verify in the browser. Do not add a test framework.

## Global Constraints

- Cinema, not a website: no scrolling page, no card grid, no pill nav, no stickers or particle gimmicks.
- Whole-frame lens cut. Ignore click origin. No circle `clipPath` wipe.
- Forward cut about 0.8–1.0s with a soft black mid-beat. Back cut about half as long, gentler.
- Motion off (`L.settings.motion === false`): skip the lens; 180ms opacity fade only.
- Sound off must stay silent (`SFX` already checks `setSound`).
- Keep the seven `STOPS` ids and copy. Keep light-field canvas, fanart wash, vignette, “Now showing”, Gate logo as a non-clickable brand mark.
- Do not touch Rust, playback, Trakt, metadata, the era load sequence, or the film-detail layout.
- Do not build a poster-to-detail morph. Detail uses the same lens cut as every other room.
- One room visible when idle. Lens hidden when idle. `busy` blocks stacked cuts.
- Update `STATUS.md` in the same PR: move this item to Done when the UI matches this plan, and note what you tested.

## Prompt

You are implementing a look-and-feel change in the Projector app (repo `hoseinnp/projector`). Read `AGENTS.md`, `STATUS.md`, and `docs/superpowers/specs/2026-12-06-lens-cut-doorway-lobby-design.md` first. This prompt is the build spec. If the spec and this prompt disagree, follow this prompt.

### Vision

The app should feel like a cinema, not a web page. Rooms change with a cinematic cut: a slight push-in, focus falling off (soft blur), light dipping through a soft black beat, then the new room resolving into focus as the light comes back. Going back is the same gesture, shorter and lighter, so leaving feels easy.

The lobby is a dark corridor of doorways. One doorway is lit and slightly forward. Neighbors sit quieter in the dark. Left and right walk the row. Enter walks through the lit doorway into that room, using the lens cut. There is no gauge, no needle, no spinning ring.

### Locked decisions

- Cut style: lens move (push + blur), not a fade and not a circle wipe.
- Framing: the whole frame moves. The place the user clicked does not matter.
- Light: dim through black in the middle, then brighten.
- Implementation: one full-screen lens layer. Do not drive the cut by blurring each room element on its own.
- Forward vs back: full vs about half duration.
- Lobby: horizontal doorway strip. Delete the dial.
- Both pieces ship in this same change.

### Out of scope (do not do these)

- Shared-element morph from a poster into the detail screen.
- Redesign of `projector-app/ui/js/load.js` or `scenes.js` era art (except you may keep importing `GATE`).
- Shelf, button, or player micro-motion polish.
- New particles, stickers, or decorative art on top of covers.
- Any form of the needle gauge, including a “lens you rotate.”
- Rust, `cargo` features, installer, Trakt, TMDB, playback.

### Files

- Modify: `projector-app/ui/index.html` — add `<div id="lens" aria-hidden="true"></div>` after `<main id="stage"></main>` and before `<div id="load">`.
- Modify: `projector-app/ui/css/app.css` — lens styles; delete dial/needle/hub/stop rules; add doorway styles.
- Modify: `projector-app/ui/js/app.js` — `go()`, lobby room, stop passing `origin`.
- Modify: `projector-app/ui/js/sound.js` — retune `SFX.cut`, add `SFX.cutBack`.
- Modify: `STATUS.md` when the work matches this plan.
- Do not create new JS modules. Do not add npm packages.

### How rooms work today (keep this model)

`projector-app/ui/js/app.js`:

- `room(id, def)` creates `<section class="room">`, appends to `#stage`.
- `.room` is `display:none`; `.room.on` is `display:block` (`app.css`).
- `go(id, arg, { back, origin })` runs `prev.leave`, `next.enter`, adds `.on` to next, then animates. `busy` ignores re-entry. `next.shown(back)` runs after the cut.
- `back()` plays `SFX.back()` then `go(..., { back: true })`. Keep `SFX.back()`. It is the small acknowledge. The lens whoosh is separate.
- `motion()` is `L.settings.motion !== false`.
- `const hints = list => ...` builds the hint row. Lobby hints today: `[['◀ ▶', 'Turn'], ['Enter', 'Go'], ['F11', 'Full screen']]`. Change “Turn” to “Choose”.
- `STOPS` is the source of the seven rooms. Do not rename ids: `movies`, `tv`, `moods`, `eras`, `continue`, `surprise`, `booth`.
- Empty library: `enter()` sets `this.i` to the last stop (Booth). Keep that.
- `shown()` starts the light-field canvas (`this.draw`) and focuses a control. Focus the selected doorway, not a hub.
- Selection sound on move: `SFX.detent()`. Entering a stop: `SFX.select()` then `go`.
- Hover selects only when keyboard mode is off: `if (!kbd) this.set(+b.dataset.j)`.
- Lobby `key`: left/up previous, right/down next, ok enters, back/start swallowed. Keep that so the gamepad still works.
- `wheel(d)` moves the selection. Keep it.
- `feature()` / fanart / light-field blobs stay.

`origin` is only used to center the old circle wipe (`centre()` at the call sites in `enterStop`, browse `open`, and surprise “details”). Delete those `origin` arguments and delete `centre` if nothing else uses it. Do not replace them with a different position-based wipe.

### Task 1: Lens cut

- [ ] **Step 1.** Add the lens node in `index.html`.

- [ ] **Step 2.** Add CSS. The lens sits above rooms and below the load sequence, title bar, modal, and toast (those are z-index 60–90). Grain on `body::after` is z-index 90 and should stay above the lens.

```css
#lens {
  position: fixed; inset: 0; z-index: 50; display: none; pointer-events: none;
  background: #000; opacity: 0;
}
```

- [ ] **Step 3.** Replace the motion branch inside `go()` (the `clipPath` circle and the previous-room scale/blur). Desired function, adapted to the existing helpers (`$`, `rooms`, `cur`, `busy`, `motion`, `SFX`):

```javascript
const LENS = {
  forward: { dur: 920, scale: 1.045, blur: 14 },
  back: { dur: 460, scale: 1.02, blur: 7 },
};

async function lensCut(prev, next, back) {
  const spec = back ? LENS.back : LENS.forward;
  const lens = $('#lens');
  const stage = $('#stage');
  const ease = 'cubic-bezier(.65, 0, .35, 1)';
  const half = Math.round(spec.dur * 0.46);
  lens.style.display = 'block';
  try {
    await Promise.all([
      stage.animate(
        [{ transform: 'none', filter: 'blur(0px)' }, { transform: `scale(${spec.scale})`, filter: `blur(${spec.blur}px)` }],
        { duration: half, easing: ease, fill: 'forwards' }
      ).finished,
      lens.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: half, easing: ease, fill: 'forwards' }
      ).finished,
    ]);
    prev.el.classList.remove('on');
    next.el.classList.add('on');
    await Promise.all([
      stage.animate(
        [{ transform: `scale(${spec.scale})`, filter: `blur(${spec.blur}px)` }, { transform: 'none', filter: 'blur(0px)' }],
        { duration: spec.dur - half, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' }
      ).finished,
      lens.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        { duration: spec.dur - half, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' }
      ).finished,
    ]);
  } finally {
    stage.getAnimations().forEach(a => a.cancel());
    lens.getAnimations().forEach(a => a.cancel());
    stage.style.transform = '';
    stage.style.filter = '';
    lens.style.opacity = '0';
    lens.style.display = 'none';
  }
}
```

Wire `go()` like this:

1. If `busy`, return immediately.
2. Resolve `next` and `prev`. Push history when `prev && !back` (unchanged).
3. `prev?.leave?.()`; set `next.arg`; `next.enter?.(arg, back)`; `crumb(next.name)`.
4. Set `cur = next` before the animation so a rejected animation still knows the destination.
5. If there is no `prev` or `prev === next`: add `.on` to next and do not run a cut. (First paint of the lobby.)
6. Else set `busy = true`. If `motion()`, call `back ? SFX.cutBack() : SFX.cut()`, then `await lensCut(prev, next, back)`. Do not store the back flag on the room object.
7. If motion is off: add `.on` to next, `await next.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 }).finished`, then if `cur !== prev` remove `.on` from prev.
8. In a `finally` when a cut ran: if `cur !== prev` remove `.on` from prev; add `.on` to `cur.el`; force every other room `.on` off; lens hidden; `busy = false`. A thrown animation must not leave two rooms up or the lens stuck on screen.
9. Then `next.shown?.(back)`.

Do not start the lens before `next.enter` has run. The next room should be built before it is revealed. Do not add `.on` to next at the start of a motion cut; reveal it at the black mid-beat (step 6 / `lensCut`). Motion-off may show it immediately, as today.

Easing: the close is even (`--io` feel). The open settles (`--out`). No spring/bounce on the cut.

- [ ] **Step 4.** Sound in `projector-app/ui/js/sound.js`, same helpers (`hiss`, `tone`):

```javascript
cut() {
  hiss({ dur: .55, f: 180, f2: 900, q: .6, gain: .06, a: .08, send: .7 });
  tone({ f: 48, f2: 32, dur: .45, gain: .12, at: .12, send: .45 });
},
cutBack() {
  hiss({ dur: .28, f: 220, f2: 700, q: .7, gain: .035, a: .04, send: .4 });
  tone({ f: 42, f2: 34, dur: .22, gain: .05, at: .06, send: .25 });
},
```

Replace the current `cut()` body (today it is a brighter hiss up to 2600 Hz plus a tone). Keep every other `SFX` method.

- [ ] **Step 5.** Manual check before the lobby rewrite: with motion on, lobby → Movies is a push, blur, black, then Movies resolves. Esc back is shorter. With motion off (Booth switch “Motion”), the same path is a quick fade and the lens element stays `display:none`. Spam Enter during a cut: only one cut runs.

### Task 2: Doorway-strip lobby

- [ ] **Step 1.** Replace the dial markup in `room('lobby').build()`. Delete the tick loop, the `<div class="dial">` SVG (needle, arcs, circles), and the `.stop` buttons. Keep the two fanart images, the canvas, the vignette, the label, “Now showing”, and hints.

Structure:

```html
<img class="fan" alt=""><img class="fan" alt="">
<canvas class="lf"></canvas>
<div class="vig"></div>
<div class="gate-mark">${GATE}</div>
<div class="doors">
  <!-- one button per STOPS entry -->
  <button class="door" data-j="0" type="button"><span class="glow"></span><span class="name">Movies</span></button>
  <!-- ...all seven, names from STOPS[j][1] -->
</div>
<div class="label"><h2></h2><p></p></div>
<div class="showing"></div>
```

`GATE` is already imported from `./scenes.js`. It is an SVG string. The mark is not a button and must not receive clicks (`pointer-events: none`).

- [ ] **Step 2.** CSS. Delete `.dial`, `.dial > svg`, `.dial .needle`, `.dial .hub`, `.stop`, `.stop:hover`, `.stop.on`. Add:

```css
.lobby .gate-mark { position: absolute; left: 50%; top: 7.5%; width: 3.4rem; transform: translateX(-50%); color: var(--paper); opacity: .88; pointer-events: none; z-index: 2; }
.lobby .gate-mark svg { width: 100%; height: auto; display: block; }
.lobby .doors { position: absolute; left: 50%; top: 40%; transform: translate(-50%, -50%); display: flex; align-items: flex-end; gap: 1.15rem; z-index: 2; }
.lobby .door { position: relative; width: 9.6rem; height: 15.2rem; flex: none; border-radius: 4.8rem 4.8rem .15rem .15rem; background: #07060a; color: var(--faint); box-shadow: inset 0 0 0 1px rgba(243, 239, 230, .14); transform: scale(.94); filter: brightness(.5); transition: transform .45s var(--out), filter .35s, color .3s, box-shadow .35s; }
.lobby .door .glow { position: absolute; inset: 1.15rem 1.35rem 2.6rem; border-radius: 3rem 3rem .1rem .1rem; background: transparent; opacity: .35; }
.lobby .door .name { position: absolute; left: .35rem; right: .35rem; bottom: .7rem; text-align: center; font: 500 .68rem/1.15 var(--disp); letter-spacing: .12em; text-transform: uppercase; }
.lobby .door.on { transform: scale(1.05); filter: none; color: var(--paper); box-shadow: inset 0 0 0 1px rgba(255, 181, 71, .5), 0 0 2.2rem rgba(255, 181, 71, .16); }
.lobby .door.on .glow { opacity: 1; background: radial-gradient(80% 85% at 50% 100%, rgba(255, 181, 71, .62), rgba(255, 120, 40, .08) 58%, transparent 76%); }
.lobby .door:focus-visible, .lobby .door.kf { box-shadow: inset 0 0 0 1px rgba(255, 181, 71, .7), 0 0 0 .14rem rgba(255, 181, 71, .35); }
.lobby .label { position: absolute; left: 0; right: 0; top: 73%; text-align: center; z-index: 2; }
```

Keep the existing `.lobby .label h2`, `p`, `b`, and `.lobby .showing` rules. The label sits under the doors, not under a 36rem dial (`top: calc(44% + 20.2rem)` is the old dial math — replace it with `top: 73%`).

Look bar: a dark arched doorway with warm light in the chosen one. Hierarchy comes from light and scale. No rounded pill chips, no icons inside the doors, no counts painted on the doors (counts stay in the label line, as today).

- [ ] **Step 3.** Behavior in the lobby room object.

- Delete `rot` and all needle transform math.
- `build()`: query `.door` buttons. `mouseenter` → `if (!kbd) this.set(+dataset.j)`. `click` → `this.set(+dataset.j, true); this.enterStop();`.
- `set(j, quiet)`: wrap index with `STOPS.length`, play `SFX.detent()` when the index changes and `quiet` is not set, toggle `.on` on the matching `.door`, write the label from `STOPS[j]` exactly as now (`name`, `line`, `count()`), call `reveal` on the label.
- `enterStop()`: `SFX.select(); go(STOPS[this.i][0]);` — no `origin`.
- `shown(back)`: keep the canvas loop and `SFX.open()` on first arrival (`!back && motion()`). Replace the dial SVG rotate-in and `.stop` fade with a short settle on `.doors`: opacity 0 → 1 and blur 6px → 0 over about 700ms, easing `cubic-bezier(.16, 1, .3, 1)`. Focus `.door.on`.
- `leave()`: keep clearing the feature interval.

- [ ] **Step 4.** Keyboard, mouse, wheel, and gamepad still change doorway and enter a room. Returning with Esc leaves the same index selected. Booth still opens when the library is empty.

### Task 3: Finish

- [ ] **Step 1.** Search the UI for `clipPath`, `needle`, `.dial`, `.stop`, `origin:`. Room navigation must not use them. `clipPath` inside unrelated SVG scenes is fine.

- [ ] **Step 2.** Update `STATUS.md`. Move item 1 to Done. Under Done, add a short “Tested” note for this change: motion on forward and back, motion off fade, doorway keyboard/mouse. Say you could not test Xbox hardware if you did not. Do not claim a real library or a live Trakt account.

- [ ] **Step 3.** Branch and PR. Cut from up-to-date `main`: `feat/lens-cut-doorway-lobby`. PR against `main`. Body links the design spec and this plan. Look change: include before/after captures of the lobby and of lobby → Movies → back. Do not merge. Do not force-push `main`.

- [ ] **Step 4.** Do not run tests against a real library. If you need the UI in a browser, serve `projector-app/ui` statically. Rust tests are unchanged; run `cargo test` in `projector-app/src-tauri` only if you touched Rust (you should not).

### Acceptance

- Lobby shows seven arched doorways on the light field. One is warm and forward. Gate mark is visible and not a button. “Now showing” still updates.
- No needle, no tick ring, no circular stop labels.
- Entering a room: whole frame pushes slightly, blurs, goes soft-black, then the new room clears. About one second.
- Back: same idea, clearly shorter and lighter.
- Motion off: ~180ms fade, no lens flash.
- Sound on: forward whoosh/thump, quieter on back. Sound off: silence.
- Cutting again while busy does nothing.
- A thrown or cancelled animation cannot leave the black lens on screen or two rooms visible.
- Detail, browse, and surprise still open their rooms. They use this same cut. No poster morph.

### If something looks cheap

Prefer less motion over more decoration. If the doorway reads as a row of buttons, darken the idle doors and let only the selected one carry light. If the cut reads as a crossfade, the black mid-beat is too short or the blur is missing — lengthen the dip, do not add a wipe.
