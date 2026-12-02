# Projector

Browse an offline film and series library and play it in your own player.

## Run

`dist/Projector.exe` (needs WebView2, which Windows 11 has).

First run: the lobby opens on **Booth**. Add your library folders there; it scans them, reads Kodi NFO files
and artwork already in the folders, and can fetch the rest from TMDB with your own key.

Keys: arrows move, Enter chooses, Space plays, Esc goes back, F11 full screen, letters jump in A to Z.
Xbox controller: A choose, B back, X play, Y lobby, bumpers page.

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

If the project sits in a very long folder path, MSVC fails with `LNK1104`. Set a short
`CARGO_TARGET_DIR` (for example `C:\b\projector`) or move the project.

`ui/` also runs in a browser (`python -m http.server` in `ui/`) on a built-in demo library, for design work.
URL options: `?room=movies|tv|moods|eras|continue|surprise|booth|detail`, `&item=<index>`, `&chip=<n>`, `&play=<index>`.

## Layout

- `src-tauri/src/library.rs`: folder scan, name parsing, NFO and artwork, tests (`cargo test`)
- `src-tauri/src/tmdb.rs`: details and artwork from TMDB, saved for offline use
- `src-tauri/src/trakt.rs`: Trakt sign-in, sync, ratings and "watching now" (`cargo test` covers the merge)
- `src-tauri/src/main.rs`: settings, library file, play and the "player closed" event
- `ui/js/app.js`: rooms, lobby dial, input (keys, mouse, gamepad)
- `ui/js/load.js`: the era load sequence
- `ui/js/scenes.js`: era rooms, era-true badges, Gate logo
- `ui/js/sound.js`: synthesized sounds
- `ui/js/data.js`: data access, demo library, genre moods
