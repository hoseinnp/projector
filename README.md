# Projector

A Windows app for browsing an offline film and series library and playing it in your own player. It is built to
feel like walking into a cinema, not scrolling a web page.

- **Straight into the cinema.** Opens on Continue if something is in progress, otherwise Movies (Booth on first
  run). Esc from a root room (Y / Start on a controller) opens a theater directory: a program board over a soft
  light field for Movies, TV, Moods, Eras and years, Continue, Surprise me and the Booth.
- **Rooms.** Full-screen rooms, entered with a lens cut (a push-in through a soft black beat) and tinted by the
  mood and era of the title in focus.
- **Era load sequence.** Pressing Play pulls the title's box from a shelf of its era: film reel, VHS, LaserDisc,
  DVD, Blu-ray or 4K. The media goes into the machine, the camera flies into the screen, and your player opens the
  file.
- **Your library as it is.** Kodi-style folders, several drives, NFO files and the artwork already in your folders.
  Messy file names are cleaned up.
- **Details and artwork** from TMDB with your own free key, saved locally so they still show offline.
- **Trakt sync.** Watched marks go both ways, plus a watchlist shelf, ratings and "watching now".
- **Controls.** Mouse, keyboard and Xbox controller.

## Get started

Build it (Rust and WebView2 needed, no Tauri CLI):

```
cd projector-app/src-tauri
cargo build --release
```

Run `target/release/projector.exe` and add your folders in the Booth. For the built-in player and a folder you can
copy to another PC, run `projector-app/pack.ps1` instead: it builds and puts `Projector.exe` and `libmpv-2.dll`
together in `projector-app/dist/Projector/`. Setup, keys, Trakt and the source layout
are covered in [projector-app/README.md](projector-app/README.md). Pull requests run `cargo test` on Windows.

## In this repo

- [STATUS.md](STATUS.md): what is done, what is next, and how we work together
- `projector-app/`: the app (Rust backend in `src-tauri/`, interface in `ui/`)
- `projector-picks.html`, `projector-mood-engine.html`, `projector-screening-room.html`: design previews that
  open in any browser
