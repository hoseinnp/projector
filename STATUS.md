# Status

What is built, what is next, and how we work on it. Update this file in the same PR whenever an item is
finished or a new one comes up.

## Done

- **Disc load.** A keep case opens on its hinge. The disc is a photograph of a real optical disc: the title's poster prints on the face and the center hole stays clear. It lowers onto the tray; a slot-loader takes it edge-on. The shelf beside it is other titles, then quiet cases, and the dust sits on the wood. LaserDisc slides out of its jacket the same way. Film and VHS keep their own plates.
- **App shell.** Full-screen rooms (Movies, TV, Moods, Eras and years, Continue, Surprise me, Booth), film detail
  screen, era load sequence (reel, VHS, LaserDisc, DVD, Blu-ray, 4K), UI sounds. The load is a camera move:
  the case comes off the shelf, a photographed cassette or disc (the disc is the same plate, graded per era) settles into the machine, a real shutter click plays, and the picture takes the frame. With Motion off it goes straight to playback. Works with mouse, keyboard and
  Xbox controller. Movies, the directory, the detail poster, and the Booth share that tungsten: a wood lip under the shelf and under the one-sheet, a warm pool on the focused title.
- **Lens room cut.** Rooms change with one camera move: the whole frame pushes in, blurs and dips through a soft
  black beat with a warm leak at the edges, then the next room clears as the light returns (0.92 s). Going back
  is the same move in 0.46 s, lighter. With Motion off it is a 180 ms fade.
- **House print.** A CC0 grain plate over the UI (paused with Motion off, while hidden, and during playback),
  dust on the load shelf, kraft paper on the Booth panels, Fraunces for titles and Newsreader for plots
  (self-hosted, OFL), and an 8-second CC0 projector recording under the film load. Files live in
  `projector-app/ui/print/`.
- **House print in the rooms.** Movies, the detail screen, the Booth, and the theater directory use that same
  warm leak and that same kraft, under a dark wash. The directory stays a light field with the program board.
  TV and the other rooms are unchanged. No new type, no photographs of rooms, no extra effect pack. The load
  sequence's photographs, shutter, and latch are unchanged.
- **Bringing print.** Agents that need a texture, a sound, a typeface, a photograph, or an effect follow
  `.cursor/skills/bringing-print/SKILL.md` (`/bringing-print`). They search the public web and file one CC0,
  public-domain, or SIL OFL piece the way the house print and the load recordings did, with the license note.
  The skill does not add files and does not restyle rooms.
- **No lobby room; theater directory.** The app opens on Continue if something is in progress, otherwise Movies
  (Booth when there is no library yet). Y / Start, or Esc from a root room, opens a full-screen directory overlay:
  Gate mark, light field, and a vertical program board of the seven stops. Choosing one lens-cuts into that room
  and clears the back stack so root rooms stay peers.
- **Package.** `projector-app/pack.ps1` builds the release and puts `Projector.exe` and `libmpv-2.dll` together in
  `projector-app/dist/Projector/` (`-Zip` adds `dist/Projector.zip`). Every pack refreshes `Desktop\Projector.lnk`
  to that folder, so the desktop shortcut always opens the latest pack. `-Install` (or `install.ps1`) copies that
  folder to `%LOCALAPPDATA%\Programs\Projector` and a Start Menu shortcut; `-Uninstall` removes them. The DLL
  comes from `vendor/` and stays out of git. Not a signed NSIS wizard or updater.
- **CI.** Every pull request and every push to `main` runs `cargo test --locked` in `projector-app/src-tauri`
  on a Windows GitHub runner (`.github/workflows/test.yml`). The link directory is `C:\t\projector` so a deep
  checkout path does not trip MSVC `LNK1104`. `libmpv-2.dll` is not required: it is loaded only when a film
  plays. This does not pack the app or exercise playback, HDR, or a large library.
- **Era covers.** The load sequence's box reads as the real packaging of its era, printed with the title's own
  poster: a 35 mm film can with a paper label, a worn card VHS sleeve, a 12-inch LaserDisc jacket with ring wear,
  a black DVD keep case with its clear sleeve, the blue Blu-ray case and the black 4K UHD case, each with its era
  badge. Neighbor spines are printed per title (poster strip or a house color, title, year, format mark), so the
  shelf reads as a row of real cases. The wear, plastic and gloss are original drawings in `projector-app/ui/era/`
  that can be replaced file for file (its README says how). **Default art, pending idinkhosravian's final pass.**
- **Library.** Kodi-style folders on several drives, NFO files and local artwork, messy file names cleaned up.
  The scan keeps the containers and elementary streams a home library actually uses (including disc images)
  and leaves out subtitles, pictures, playlists, archives, and audio-only files. A series sent to the screen
  carries counts and the next episode, not every episode body. The detail screen loads that list when it opens.
- **Metadata.** TMDB with the user's own key, cached locally so it shows offline.
- **Clear logos and Find cover.** With the user's own Fanart.tv personal key (Booth, Lens panel), Fetch details
  saves each title's clear logo and clear art (English first, then textless, then most liked; HD first) beside the
  other art. Films are looked up by TMDB or IMDb id, series by TheTVDB id, which TMDB supplies. The detail screen
  and the browse rooms' hero show the logo in place of the typeset title (alt text keeps the title; if the image
  fails to load the typeset title comes back); cards stay poster-first. A film's clear art stands in front of the
  foot of its poster on the detail screen, a quiet second mark (decorative, never focused; if it fails to load it
  is dropped). Series keep the episode list on the right and show clear art as a small mark under the plot on
  the left; browse cards, the hero and the load sequence never do. Fetch details prunes leftover files in the
  art folder that no title still points at.
  **Find cover** on the detail screen (needs a TMDB key, not Fanart.tv) opens a room in the Fix match style: the
  title's own TMDB posters (English and textless, by votes), then the main poster of each search result for the
  query, as a grid with a big preview. Picking one saves it locally and marks it hand-picked: it wins over the
  folder's poster, NFO art and TMDB on every rescan and fetch, until Fix match picks another title. A bad key,
  the limit or no network gives a calm Booth status and keeps what was saved.
- **Episodes: spoiler blur, missing and upcoming.** A series' season list shows each episode's still (a Kodi
  `-thumb` image beside the file, or TMDB's, saved locally), title and synopsis. With **Spoiler blur** on (Booth
  switch, on by default) an episode not watched yet keeps its still soft and dim, shows "Episode N" instead of its
  title and its air date instead of the synopsis; focus or hover clears the still a little. "Show unwatched" by
  the season chips reveals the season until you leave the series, and choosing an episode to play reveals that
  one. Watched episodes are clear. The end card's next episode keeps its title back too. TMDB's season lists
  (every season, specials only if some are on disk; refreshed weekly by Fetch details) give the empty seats,
  dim rows that can't be focused or played: an episode that has aired but isn't on disk reads **Not in your
  library**, one with a later air date reads **Coming** with the date. One with no date reads **Not in your library**
  (TMDB leaves dates off old episodes), unless it comes after every dated episode of a series that aired within
  the last year: then it reads **Coming, date not announced**. (PR #26 called every undated episode Coming.)
  Today's date decides which, each time the library is shown. A file that turns up drops its row on the next
  scan. Without TMDB only the files show; blur still follows watched state. Films are unchanged.
  The Booth's columns were rebalanced to fit the fifth switch.
- **Search.** `/` from any room (not the player or the load sequence), or Search in the theater directory,
  lens-cuts to a search room: one field, up to 12 library titles with poster, year, kind and plot, and the
  focused one's poster on the right. Enter searches, arrows move, Enter on a title opens its detail, Esc goes
  back (to the same results from a detail). Without an AI key it is a local text match on title, people, year
  or decade ("90s") and plot words. With the user's own key for an OpenAI-compatible chat endpoint (Booth: key,
  address, model; default api.openai.com and gpt-4.1-mini), a plain-words query ("the rainy one with the two
  sisters") is ranked by the model over a short catalog of the library (id, title, year, kind, genres, director,
  three cast, watched state, 140 characters of plot; at most 300 titles, the best local matches first). Only ids
  that are in the library are shown. A rejected key, an error or no network gives a calm note and the local
  matches. Letter jumps in the browse rooms are unchanged. The directory rows are a little tighter to fit the
  eighth stop.
- **On-screen keyboard.** On a controller, A on the query field of Search, Fix match or Find cover drops a
  keyboard panel under it (Search opens it by itself when reached on a controller): digits, QWERTY letters, a few
  marks, Space, Delete, Clear and Search. D-pad moves, A types, X deletes, Y or the Search key runs the field's own
  search and closes it; B closes only the keyboard, and a second B goes back as Esc does. A physical keyboard
  still types into the field while it is up, mouse clicks on keys type, and a click elsewhere closes it. Basic
  Latin only (no accents or other scripts). Booth key fields don't use it.
- **OMDb scores.** With the user's own free OMDb key (Booth, under the TMDB key), Fetch details adds IMDb, Rotten
  Tomatoes and Metacritic scores to each title, and the detail screen shows the ones OMDb has as quiet chips in
  the meta row (IMDb 7.8 · RT 92% · MC 74). Lookups go by IMDb id, else title, year and type, for films and series
  (series usually have IMDb only). Scores are saved on the item, so they show offline and without a key, survive a
  rescan, and are fetched again after Fix match picks another title. Each title is asked once; a bad key, the
  daily limit or no network stops the run with a message and keeps what was saved.
- **Fix match.** A Fix match button on the detail screen opens a search room (films for a film, series for a
  series). The query starts as the title and year and searches on entry; a year at the end narrows the search.
  Picking a result replaces every field (title, year, plot, people, ids, poster, backdrop, episode titles) and
  saves the new art under new file names, so it shows offline. The pick is marked `fixed`, so a rescan keeps it
  over NFO files and folder art. If anything fails, the old match stays. Without a TMDB key the button points to
  the Booth.
- **Trakt.** Device-code sign-in with your own Trakt API app; watched marks both ways, watchlist shelf, ratings on
  the detail screen, "watching now" scrobble. Changes made offline are queued and sent later.
- **Playback.**
  - Embedded mpv: `libmpv-2.dll` is loaded at run time. The video draws in its own window, kept right behind the
    app window, which turns transparent while playing (a child window under WebView2 can't show through).
    Picture path: `vo=gpu-next`, `gpu-api=d3d11`, `hwdec=d3d11va`, `video-sync=display-resample`,
    `target-colorspace-hint=yes` (HDR metadata when Windows HDR is on and the window is fullscreen; the
    overlay model cannot do exclusive-mode passthrough without breaking some GPUs).
  - Booth switches **Bitstream audio** (SPDIF/HDMI TrueHD/DTS-HD) and **Exclusive audio** (WASAPI exclusive).
    Both default off; they apply the next time you press Play.
  - With libmpv, Play opens every file the scan indexed, including `.iso` and `.img`. Without the DLL, the
    page player only tries mp4, m4v, mkv, webm, mov, and ogv; anything else goes to the user's own player.
    WebView2 video has no AC3/E-AC3 sound.
  - While a film is open, the video window is fitted again when the app is moved, resized, focused, or its
    DPI changes. A second monitor was not in the room to check that.
  - Or the user's own player, followed by a "Finished it?" prompt.
  - Resume, 90% counts as watched, next-episode card, sidecar and embedded subtitles.
  - Audio and subtitle menu: a dim panel over the picture with two columns, Audio and Subtitles (with Off).
    Rows show language, title, codec and channels (5.1, Stereo); the current pick has a lit dot. **S** opens
    it on Subtitles, **A** on Audio, as does the subtitle button; Enter or a click picks at once (no reload),
    Esc closes. While it is open no key reaches seek or volume. The WebView2 fallback lists subtitles; its
    Audio column says only the main soundtrack plays there.

### Tested

Tested on a throwaway test library:

- codecs, DTS sound, embedded MKV subtitles, two audio tracks;
- the video window following the app when it is moved, resized and minimized;
- end of file marks the title as watched;
- the fallback when the DLL is missing.

Disc load, in Edge on the demo library: a DVD shelf of different cases with the dust on the wood, the case facing you, the cover open and the disc on the hub, the disc lying in the tray, and a Blu-ray turned edge-on into the slot. A stand-in poster printed on the DVD face; a title with no poster shows the photograph alone. 4K uses the same tray move. No page errors. Not checked in the packed app.

House print in the rooms, in a browser on the built-in demo library (no posters, so the ground is the wash and the kraft): Movies, a film detail, a series detail, the Booth, and the directory opened with Esc. The warm leak sits low on the left and high on the right, the same pools as the lens cut. Kraft stays under the dark wash on the type side; it does not cover the right-hand picture. The directory is still the light field and the program board. Arrow keys move the Movies shelf and the directory. TV is unchanged. No page errors. Not checked in the packed app, or over a real library backdrop.

Bringing print: the skill's paths match `projector-app/ui/print/` (`README.md`, `LICENSE.txt`, `fonts/*-OFL.txt`, `media/README.txt`, `media/SOUND-LICENSE.txt`, `projector.ogg`). No screen changed. `cargo test` is the Windows run on the pull request; it was not run on this machine.

The lens cut and the theater directory, in a browser (Edge, the engine WebView2 uses) on the built-in demo library:

- cold start with titles in progress lands on Continue; with none, Movies; with an empty library, Booth (and
  `?room=lobby` lands on the same room);
- Y opens the directory over the current room; Esc closes it; choosing another stop lens-cuts there;
- Esc from a root room with an empty back stack opens the directory instead of doing nothing;
- motion on, frame by frame room to room: swap at the black beat, one room up, black layer gone when the cut ends;
- motion off: a 180 ms fade, and the black layer never shows;
- Enter or Esc pressed again during a cut: one cut only;
- keyboard, mouse (hover and click) and the wheel on the program board; a simulated controller (D-pad, A, B, Y).

Fix match, in a browser on the demo library (20 checks): no key gives the Booth pointer; Enter or A opens the
search with results; empty query and no hits show a calm line; Esc or B from the field or the results goes back
with nothing changed; Enter, A, or a click on a result applies it and the detail screen and library show the new
title, year and id; the current match is marked; a series searches series; keyboard, mouse and a simulated
controller. In the built app on throwaway data: no key gives the Booth pointer, a bad key shows "TMDB rejected
the key" in the search room, an unknown title is refused. `cargo test` covers a fixed match surviving a rescan.

The audio and subtitle menu, in the built app with mpv on a throwaway library (a file with an AAC mono and an
AC3 5.1 soundtrack, two embedded SRT subtitles and an `.en.srt` beside it), 15 checks: S and A open on the right
column at the current pick; picking changes mpv's `sid` and `aid` (`sub-text` and the audio codec and channel
count follow); arrows in the menu leave time and volume alone; Esc closes and stays in the player; Space still
pauses; the control-bar button opens it; a simulated controller (D-pad, A, B). The same 15 pass with Motion off.
The WebView2 fallback, in Edge on the demo: subtitles list and switch, Audio shows its note, Esc closes.

Era covers, in Edge on the demo library with original stand-in posters: stills of the shelf, the box facing you
and the media coming out for film, VHS, LaserDisc, DVD, Blu-ray and 4K, before and after; titles without a
poster (generated cover); Motion off still skips straight to play for every era; no page errors.

The package: a fresh `pack.ps1 -Zip` gives the exe and DLL side by side; the unzipped copy, run with
`PROJECTOR_DATA` on a throwaway folder and a one-film test library, played with mpv (`engine: mpv` in
`diag.txt`) and fell back to WebView2 once the DLL was removed; packing without `vendor/libmpv-2.dll` stops with
the README pointer; `cargo test` passes.

OMDb scores, in the packed app on a throwaway `PROJECTOR_DATA` with a local stand-in for OMDb
(`PROJECTOR_OMDB_URL`): a key typed in the Booth is saved and Fetch details (no TMDB key) stores the scores and
IMDb id; a second fetch asks nothing more; relaunched with no key and OMDb unreachable, the detail screen still
shows IMDb, RT and MC; a bad key (stand-in and the real omdbapi.com) and no network give a calm message and keep
scores and poster. `cargo test` covers reading OMDb replies (N/A, Metacritic only in Ratings, errors), scores
surviving a rescan, and an old library without the new fields loading. The browser demo shows no errors
without OMDb.
Search, in the packed app on a throwaway `PROJECTOR_DATA` and a four-film test library with NFO plots, with the
Booth address pointed at a local stand-in for an OpenAI-compatible server: with no key, title, director and year
queries find the right titles, nonsense gives the empty state, and nothing is sent; with key, address and model
typed in the Booth, a plain-words query comes back ranked, an id not in the library is dropped, the request goes
to `<address>/chat/completions` with the model and all titles, and Enter opens the first hit's detail; a
rejected key and an unreachable server give the calm note with local matches. In the browser demo (headless
Edge): letter jump in Movies with search closed, `/`, Enter, arrows, Esc back to the same results, empty and
nonsense queries, and a simulated controller (Y → Search, A, D-pad, B). `cargo test` covers the local match,
reading AI replies (unknown and repeated ids, code fences, bare arrays, prose), the catalog cap, and old settings
without the AI fields.

On-screen keyboard, in the browser demo (headless Edge) with a simulated controller, 20 checks: Y → directory →
Search opens it with focus on Q; D-pad and A type "alien", X deletes a slip; Y closes it and searches with the
first hit focused; A opens the hit, B comes back to the same results; Up to the field and A brings it back;
digits and Clear; the first B closes only the keyboard, the second opens the directory as Esc does there;
keyboard only (`/`, typing, Enter, Esc) never shows it; physical keys and Backspace type while it is up; a mouse
click on a key types and a click elsewhere closes it; Fix match and Find cover open it from their fields and Y
searches "heat" there; no page errors.

Episodes, in the packed app on a throwaway `PROJECTOR_DATA` with a series of S01E01 and S01E03 on disk and a local
stand-in for TMDB (`PROJECTOR_TMDB_URL`): Fetch details saves stills, synopses and air dates, and lists S01E02 as
missing and S02E01 (2099) and S02E02 (no date) as upcoming, without asking for specials; with E01 watched, E01 is
clear with its title and synopsis, E02 shows "Not in your library", E03 is blurred with "Episode 3" and its air
date, Down skips the empty seat; relaunched with no key and TMDB unreachable, after a rescan, all of it stays; a
library never fetched shows only its files, blurred by watched state. In the browser demo (headless Edge, stand-in
stills): blur and the lighter focus blur, marking watched clears a row, Show and Hide unwatched, Severance's
announced season, The Wire's watched and next rows, D-pad and A to play, the Booth switch turning blur off, and
the five switches fitting. `cargo test` covers gap detection, upcoming against today, the date from the clock,
a `-thumb` still and a found episode on rescan, and old libraries and settings without the new fields.

Logos and covers, in the packed app on a throwaway `PROJECTOR_DATA` with a four-film library (one with a folder
`poster.jpg`) and one local stand-in for TMDB and Fanart.tv (`PROJECTOR_TMDB_URL`, `PROJECTOR_FANART_URL`): Fetch
details saves logo and clear art, a title Fanart.tv doesn't know is marked tried with nothing, the detail shows
the logo; Find cover lists two alternates then the search result, Down and Enter save the first and the detail
shows it; relaunch, rescan and fetch keep it over `poster.jpg`; a bad Fanart.tv key gives the Booth message and
keeps logo, clear art and cover; with no TMDB key Find cover points to the Booth; a path that isn't a TMDB file
name is refused. In the browser demo (headless Edge, a stand-in logo and stand-in covers): the logo on the
detail and the browse hero, no logo without one, the Booth field, and the Find cover room with a simulated
controller (A opens it, D-pad, up back to the field, A applies) and Esc. `cargo test` covers logo picking, which
titles are asked and none without a key, the key-rejected message, the cover path check, the hand cover and logo
surviving a rescan over `poster.jpg`, and old settings and libraries without the new fields.

Clear art on the detail screen, in the browser demo (headless Edge, a stand-in clear art image), 9 checks: a film
with clear art shows it under the logo-titled detail, decorative and not focusable; logo only or nothing gives
the detail as before; an image that fails to load is removed and the rest is unchanged; keyboard focus order is
the same with and without it; a series shows no clear art; browse rooms show none; a simulated controller (D-pad,
A) still works on the detail; no page errors.

#### Live checks

In the packed app on a throwaway `PROJECTOR_DATA`, against real services (14 checks):

- **Search with a real local model** (Ollama, qwen2.5:7b, through its OpenAI-compatible `/v1`, about 2 s a
  query): "the rainy one with the two sisters" → My Neighbor Totoro first; "a hitman makes a taxi driver take him
  around LA all night" → Collateral; "detectives and the seven deadly sins" → Se7en; a film not in the library
  brings back nothing that isn't owned.
- **Real TMDB with a made-up key:** Fix match says "TMDB rejected the key"; Fetch details with made-up TMDB and
  Fanart.tv keys reports TMDB first.
- **Real Fanart.tv with a made-up key:** "Fanart.tv rejected the key"; NFO plots and ids stay.
- **ASS subtitles in mpv:** an embedded styled ASS track shows as "Spanish · Styled · ASS"; picking it switches
  mpv to it and the styled line draws on the picture.
- **Directory over the player:** controller Y and Start during playback leave the player up and the directory
  shut.
- **Air dates:** an episode with no air date in a series whose last episode aired more than a year ago was
  shown as upcoming; it now reads Not in your library. Fixed, and covered by `cargo test`. Tightened after: an
  undated episode before the latest dated one (an old season, a special) of a running show is not on disk
  either. `cargo test` covers a dated future and past episode, an undated old-season episode and special of a
  running show, an undated episode after a future-dated sibling, an ended series, and no dates at all.

### Not tested yet

- **Needs real keys** (not entered in testing): TMDB fix and fetch, live TMDB images and stills, Find cover from
  live TMDB, OMDb scores, Fanart.tv logos and clear art, and how real logos and clear art of different shapes sit
  in the title area and at the poster's foot. The air-date fix in the app with a real ended series.
- **Needs a person:** hearing the audio switch (checked through mpv's reported track), a real Xbox controller
  (only a simulated one), PGS subtitles (no way to make a test file), and a live Trakt account.
- **Needs other hardware or setup:** a real large library (hundreds of titles, dozens of seasons), multiple
  monitors, resizing the window by hand, flicker when switching apps, a PC that never had the app or Rust,
  Windows 10 without WebView2, the WebView2 fallback inside the built app.
- **Edge cases:** the on-screen keyboard with a real controller and in the packed app (simulated controller in a
  browser only), a series lookup for OMDb in the app (unit test only). Multi-episode files (`S01E01E02`,
  `S01E01-E02`, `S01E01-02`) and absolute-numbered episodes in `tvshow.nfo` folders are parsed and covered in
  `gaps()` (tested by `cargo test`). Bitstream/exclusive audio and `gpu-next` on a real HDR display are not
  live-checked; `cargo test` covers art-cache prune, which extensions count as video, and old settings without
  the new audio fields. A real disc image and the load move on a packed build are not live-checked.

## Roles

- **hoseinnp: build.** All code: the Rust backend, playback, Trakt, metadata, build and installer. Merges PRs.
- **idinkhosravian: look and ideas.** How the app looks and feels: layouts, colors, type, motion, sounds, cover
  art, and new feature ideas. Approves every PR that changes what the app looks like.

## Next

Phase 2 is done for this machine. Nothing in it is waiting on code.

Later, when there is a 4K/HDR display: a playback baseline (idle versus playing RAM, GPU, and dropped frames;
`diag.txt` already records `current-vo`, `hwdec-current`, `dropped-frames`, `video-sync`), then true exclusive
fullscreen HDR only if that measurement shows the overlay still tone-maps. There is no such display here, so
neither was started. Also later: a signed NSIS wizard / updater, and the final era-cover art pass in
`projector-app/ui/era/`. A second monitor was not available to watch a move or resize during playback.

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
  README says where to get it. `cargo test` in `projector-app/src-tauri` also runs on GitHub for every pull
  request and every push to `main`. For local app runs, point `PROJECTOR_DATA` at a throwaway folder so your own
  library and settings stay untouched.
- **History rewrite.** `main` was rewritten on 2026-12-03. If you cloned before then, clone again, or run
  `git fetch` followed by `git reset --hard origin/main`.
