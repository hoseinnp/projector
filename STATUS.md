# Status

What is built, what is next, and how we work on it. Update this file in the same PR whenever an item is
finished or a new one comes up.

## Done

- **App shell.** Lobby dial, full-screen rooms (Movies, TV, Moods, Eras and years, Continue, Surprise me, Booth),
  film detail screen, era load sequence (reel, VHS, LaserDisc, DVD, Blu-ray, 4K), UI sounds. Works with mouse,
  keyboard and Xbox controller.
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

### Not tested yet

A real large library, the Xbox controller inside the player, multiple monitors, resizing the window by hand, a
live Trakt account, flicker when switching between apps.

## Next

None of these is started. Claim one before you begin (see below).

1. **Fix-match screen.** Correct a title that was matched to the wrong film: search TMDB by hand and pick.
2. **Installer.** Package `Projector.exe` together with `libmpv-2.dll`.
3. **Audio and subtitle menu** in the player, replacing the S/A cycling with a proper list.
4. **Real era covers** for the load sequence. The image source is still to be decided.

Later, from the original plan:

- Fanart.tv logos and clear art, OMDb ratings (IMDb, RT, MC), web cover search;
- plain-words search, using the user's own AI key;
- spoiler blur on episode stills, missing and upcoming episodes.

## How we work

The same rules, written for coding agents, are in [AGENTS.md](AGENTS.md).

- **Claim before you start.** Open an issue for the item, or comment on its issue, so two people don't build the
  same thing.
- **One branch per task** (`feat/...`, `fix/...`, `docs/...`), then a PR against `main` with the other person as
  reviewer. It is merged (squash, branch deleted) once the review approves.
- **Keep this file current.** Move items to Done, add new ones to Next, in the same PR.
- **Build and test.** See [projector-app/README.md](projector-app/README.md). `libmpv-2.dll` is not in git: the
  README says where to get it. For test runs, point `PROJECTOR_DATA` at a throwaway folder so your own library and
  settings stay untouched.
- **History rewrite.** `main` was rewritten on 2026-12-03. If you cloned before then, clone again, or run
  `git fetch` followed by `git reset --hard origin/main`.
