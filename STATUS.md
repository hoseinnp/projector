# Status

What is built, what is next, and how we work on it. Update this file in the same PR whenever an item is
finished or a new one comes up.

## Done

- **App shell.** Lobby doorways, full-screen rooms (Movies, TV, Moods, Eras and years, Continue, Surprise me, Booth),
  film detail screen, era load sequence (reel, VHS, LaserDisc, DVD, Blu-ray, 4K), UI sounds. Works with mouse,
  keyboard and Xbox controller.
- **Lens room cut + doorway-strip lobby.** Rooms change with one camera move: the whole frame pushes in, blurs and
  dips through a soft black beat, then the next room clears as the light returns (0.92 s). Going back is the same
  move in 0.46 s, lighter. With Motion off it is a 180 ms fade. The lobby dial is now a dark row of seven arched
  doorways; the chosen one is lit warm and sits forward. The lobby's light field starts drawing before the cut
  reveals it, so it no longer jumps when a cut back ends (checked frame by frame in the browser).
- **Library.** Kodi-style folders on several drives, NFO files and local artwork, messy file names cleaned up.
- **Metadata.** TMDB with the user's own key, cached locally so it shows offline.
- **Trakt.** Device-code sign-in with your own Trakt API app; watched marks both ways, watchlist shelf, ratings on
  the detail screen, "watching now" scrobble. Changes made offline are queued and sent later.
- **Playback.**
  - Embedded mpv: `libmpv-2.dll` is loaded at run time. The video draws in its own window, kept right behind the
    app window, which turns transparent while playing (a child window under WebView2 can't show through).
  - If the DLL is missing, it falls back to WebView2 video, which has no AC3/E-AC3 sound.
  - Or the user's own player, followed by a "Finished it?" prompt.
  - Resume, 90% counts as watched, next-episode card, sidecar and embedded subtitles. **S** cycles the
    subtitles and **A** the audio tracks.

### Tested

Tested on a throwaway test library:

- codecs, DTS sound, embedded MKV subtitles, two audio tracks;
- the video window following the app when it is moved, resized and minimized;
- end of file marks the title as watched;
- the fallback when the DLL is missing.

The lens cut and the doorway lobby, in a browser (Edge, the engine WebView2 uses) on the built-in demo library:

- motion on, frame by frame from lobby to Movies and back: the rooms swap at the black beat, only one room is ever
  up, and the black layer is gone when the cut ends; Detail, Surprise me and Booth use the same cut;
- motion off: a 180 ms fade, and the black layer never shows;
- Enter or Esc pressed again during a cut: one cut only;
- keyboard, mouse (hover and click) and the wheel on the doorways; a simulated controller (D-pad, A, B, Y).

### Not tested yet

A real large library, the Xbox controller inside the player, multiple monitors, resizing the window by hand, a
live Trakt account, flicker when switching between apps. For the lens cut and the doorway lobby: a real Xbox
controller (only a simulated one) and the built app (only a browser).

## Roles

- **hoseinnp: build.** All code: the Rust backend, playback, Trakt, metadata, build and installer. Merges PRs.
- **idinkhosravian: look and ideas.** How the app looks and feels: layouts, colors, type, motion, sounds, cover
  art, and new feature ideas. Approves every PR that changes what the app looks like.

## Next

None of these is started.

1. **Fix-match screen.** Correct a title that was matched to the wrong film: search TMDB by hand and pick.
   Build: hoseinnp. Look: idinkhosravian.
2. **Installer.** Package `Projector.exe` together with `libmpv-2.dll`. Build: hoseinnp.
3. **Audio and subtitle menu** in the player, replacing the S/A cycling with a proper list. Build: hoseinnp.
   Look: idinkhosravian.
4. **Real era covers** for the load sequence. idinkhosravian picks the style and the image source; hoseinnp wires
   them in.

Later, from the original plan:

- Fanart.tv logos and clear art, OMDb ratings (IMDb, RT, MC), web cover search;
- plain-words search, using the user's own AI key;
- spoiler blur on episode stills, missing and upcoming episodes.

## How we work

The same rules, written for coding agents, are in [AGENTS.md](AGENTS.md).

- **Ideas and design requests go in issues.** One issue per idea. Describe what you want to see or feel, and
  attach references: screenshots of other apps, sketches, film stills, colors. Rough is fine.
- **Claim before you start.** Assign yourself to the issue, so no one else picks up the same thing.
- **One branch per task** (`feat/...`, `fix/...`, `docs/...`), then a PR against `main`.
  - **PRs that change the look** include before and after screenshots, and wait for idinkhosravian's approval.
  - **Technical-only PRs** are approved by hoseinnp.
  - PRs are squash-merged, and their branch deleted, after approval.
- **Keep this file current.** Move items to Done, add new ones to Next, in the same PR.
- **Build and test.** See [projector-app/README.md](projector-app/README.md). `libmpv-2.dll` is not in git: the
  README says where to get it. For test runs, point `PROJECTOR_DATA` at a throwaway folder so your own library and
  settings stay untouched.
- **History rewrite.** `main` was rewritten on 2026-12-03. If you cloned before then, clone again, or run
  `git fetch` followed by `git reset --hard origin/main`.
