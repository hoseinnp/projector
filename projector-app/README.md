# Projector

Browse an offline film and series library and play it in your own player.

## Run

`dist/Projector/Projector.exe`, with `libmpv-2.dll` beside it (see **Pack** below). Needs WebView2, which Windows
11 has; on Windows 10 install the Evergreen WebView2 Runtime from Microsoft first.

First run opens on **Booth**. Add your library folders there; it scans them, reads Kodi NFO files and artwork
already in the folders, and can fetch the rest from TMDB with your own key. An OMDb key (free at omdbapi.com) adds
IMDb, Rotten Tomatoes and Metacritic scores to the detail screen; Fetch details gets them, and they are kept
for offline use. After that the app opens on
**Continue** if something is in progress, otherwise **Movies**. Esc from a root room (Y / Start on a controller)
opens the theater directory to switch rooms.

Keys: arrows move, Enter chooses, Space plays, Esc goes back (from a root room it opens the directory), F11
full screen, letters jump in A to Z, `/` opens search (also Search in the theater directory).

On a series, episodes you haven't watched keep their stills blurred and their titles back (Booth switch
**Spoiler blur**; "Show unwatched" reveals a season). With TMDB details, episodes that aren't on disk show as
empty seats: missing, or coming with their air date.

A Fanart.tv personal key (Booth, on your fanart.tv profile) adds clear logos, shown in place of the title on the
detail screen. **Find cover** on the detail screen picks a better poster from TMDB (needs the TMDB key); the one
you pick is saved locally and kept over folder and NFO art.

Search works offline on title, year, decade, director, cast and plot words. Add your own AI key in the Booth
(OpenAI, or any OpenAI-compatible server: set its address and model there) to describe a title in plain words
instead. The key stays in your settings; the request carries only a short catalog of your library, and only
titles you own come back. If the key is rejected or the server can't be reached, search falls back to the
local match and says so.
Xbox controller: A choose, B back, X play, Y directory, bumpers page. A on a search field (Search, Fix match, Find
cover) opens an on-screen keyboard: D-pad and A type, X deletes, Y searches, B closes it.

## Built-in player

Films play inside Projector. mpv draws the picture (`libmpv-2.dll` next to `Projector.exe`), so Dolby, DTS,
HEVC, 4K and HDR files play with sound, and subtitles inside MKV files show alongside subtitle files beside
the video. Disc images (`.iso`) open in your own player. The player remembers where you stopped (Resume on the
detail screen), counts 90% as watched, offers the next episode at the end, and reports real progress to Trakt.

Keys: Space or Enter pause, Left and Right 10 s, Page Up and Down 30 s, Up and Down volume, Home from the start,
S or A the audio and subtitle menu (opens on Subtitles or Audio; Enter picks, Esc closes), M mute, F full
screen, O open in your own player, Esc back. Controller: A pause, B back, bumpers 30 s; in the menu the D-pad
moves, A picks and B closes. The subtitle button on the control bar opens the menu too.

How it's layered: mpv plays in a borderless window kept exactly behind the Projector window, which turns
see-through while a film plays, so the controls float over the picture. (A video window inside the Projector
window can't work: Windows treats the page's host window as solid and hides what's under it.)

Without the DLL the player falls back to WebView2, which plays MP4, MKV, WebM and MOV but plays Dolby and DTS
soundtracks silently (it offers to open those in your own player) and can't show subtitles inside MKV files.
Turn the player off in the Booth to send everything to your own player.

## Trakt

1. On trakt.tv, open Settings, Your API Apps, New Application. Any name works; set the redirect URI to
   `urn:ietf:wg:oauth:2.0:oob`.
2. In the Booth, paste its client ID and secret, press **Connect**, and enter the code on the page that opens.

Projector then syncs at startup and from **Sync now**:

- **Watched, both ways.** Watched on Trakt marks it here. Marking watched or unwatched here goes to Trakt; changes
  made offline wait in a queue. A title removed from your Trakt history since the last sync is unmarked here.
- **Watchlist.** A Watchlist shelf in Movies and TV, showing the titles you own.
- **Ratings.** Your rating sits on each detail screen. Choosing the same dot again clears it.
- **Watching now.** Shown on Trakt while your player is open. The default player can't report its position,
  so progress is estimated from how long it stayed open.

Titles match by the TMDB or IMDb id from NFO files or the Booth's details; titles with neither are looked up on
Trakt by name and year.

## Build

```
cd src-tauri
cargo build --release
```

The exe lands in `src-tauri/target/release/projector.exe`. The `custom-protocol` feature (on by default in
Cargo.toml) embeds `ui/` into the exe, so the Tauri CLI isn't needed.

`cargo test` in `src-tauri` is the check that runs before a PR. The same command runs on GitHub
(`.github/workflows/test.yml`) for every pull request and every push to `main`. It does not need
`libmpv-2.dll`.

### Get libmpv

The built-in player needs `libmpv-2.dll` (about 120 MB, GPL, never committed: `vendor/` is git-ignored). Download
the `mpv-dev-x86_64-*.7z` archive from the releases of
[shinchiro/mpv-winbuild-cmake](https://github.com/shinchiro/mpv-winbuild-cmake/releases), the Windows builds
mpv.io links to, unpack it (Windows' own `tar -xf` works) and put `libmpv-2.dll` in `projector-app/vendor/`.
mpv is GPL-licensed, which matters if you share the package.

### Pack

```
cd projector-app
powershell -ExecutionPolicy Bypass -File pack.ps1            # build release, then dist\Projector\ with the exe and DLL
powershell -ExecutionPolicy Bypass -File pack.ps1 -Zip       # the same, plus dist\Projector.zip for another PC
powershell -ExecutionPolicy Bypass -File pack.ps1 -Install   # then a per-user copy under %LOCALAPPDATA%\Programs\Projector and a Start Menu shortcut
powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall
```

Every pack refreshes `Desktop\Projector.lnk` so it always launches `dist\Projector\Projector.exe` (the build you just packed). `dist/Projector/` also runs as it is: unzip or copy the folder anywhere and start `Projector.exe`. `-Install` is a copy plus Start Menu shortcut, not a signed NSIS wizard. The pack script stops
before building, with a pointer to **Get libmpv**, if `vendor/libmpv-2.dll` is missing. Without the DLL next to the
exe, films play in the WebView2 fallback (no Dolby/DTS sound, no subtitles inside MKV files).

If the project sits in a very long folder path, MSVC fails with `LNK1104`. Set a short
`CARGO_TARGET_DIR` (for example `C:\b\projector`) or move the project. The GitHub workflow uses
`C:\t\projector`.

Test runs: `PROJECTOR_DATA=<folder>` keeps settings and the library in that folder instead of yours, and
`PROJECTOR_QUERY=play=0&diag=1` plays the first title on start and writes what the player saw to
`<folder>/diag.txt` (`diag=end` plays straight through instead of seeking and pausing).
`PROJECTOR_TMDB_URL=<url>` sends TMDB requests and images to a local stand-in server, and
`PROJECTOR_FANART_URL=<url>` does the same for Fanart.tv.
`PROJECTOR_OMDB_URL=<url>` sends OMDb lookups to a local stand-in server instead of omdbapi.com. For search,
point the Booth's AI address at a local stand-in instead (no extra setting needed).

`ui/` also runs in a browser (`python -m http.server` in `ui/`) on a built-in demo library, for design work.
URL options: `?room=movies|tv|moods|eras|continue|surprise|booth|detail`, `&item=<index>`, `&chip=<n>`, `&play=<index>`.

## Layout

- `src-tauri/src/library.rs`: folder scan, name parsing, NFO and artwork, tests (`cargo test`)
- `src-tauri/src/tmdb.rs`: details and artwork from TMDB, saved for offline use
- `src-tauri/src/omdb.rs`: IMDb, Rotten Tomatoes and Metacritic scores from OMDb, saved on the item
- `src-tauri/src/fanart.rs`: clear logos and clear art from Fanart.tv, saved for offline use
- `src-tauri/src/ask.rs`: search, a local text match or the user's AI ranking library titles
- `src-tauri/src/mpv.rs`: libmpv, loaded at run time, and the video window behind the app
- `src-tauri/src/trakt.rs`: Trakt sign-in, sync, ratings and "watching now" (`cargo test` covers the merge)
- `src-tauri/src/main.rs`: settings, library file, play and the "player closed" event
- `ui/js/app.js`: rooms, lens cut, theater directory overlay, input (keys, mouse, gamepad)
- `ui/js/load.js`: the era load sequence
- `ui/js/packaging.js` and `ui/era/`: each era's box and shelf spines; the drawings in `ui/era/` can be swapped (see its README)
- `ui/js/scenes.js`: era rooms, era-true badges, Gate logo
- `ui/js/sound.js`: synthesized sounds
- `ui/js/data.js`: data access, demo library, genre moods
