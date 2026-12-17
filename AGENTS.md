# Working on Projector

Read [STATUS.md](STATUS.md) first: it says what is built, what is next, and who is on what.

## Who does what

- **hoseinnp builds.** Code, the Rust backend in `projector-app/src-tauri/`, playback, Trakt, metadata, the build.
- **idinkhosravian owns the look and is not a developer.** When working for idinkhosravian, explain things in
  plain words, without jargon.
  - Help turn ideas into clear issues, with references and a description of what it should look and feel like.
  - Purely visual changes (colors, type, spacing, motion in `projector-app/ui/css/` and the visual parts of
    `projector-app/ui/`) are fine to make, as a PR with screenshots.
  - Anything that needs Rust, the build, or new app logic goes into an issue for hoseinnp instead of code.

## Every task

1. **Claim it.** Find the item in STATUS.md's Next list. Open a GitHub issue for it, or assign yourself to the
   existing one, before changing anything. If someone else is already on it, pick another item.
2. **One branch per task**, cut from an up-to-date `main`: `feat/...`, `fix/...` or `docs/...`.
3. **Update STATUS.md in the same PR.** Move the finished item to Done, and add anything new to Next. Record what
   you tested and what you could not test. Notes in the PR description alone are not enough.
4. **Open a PR against `main`** that links the issue. If it changes what the app looks like, add before and after
   screenshots, and request idinkhosravian's review. Technical-only changes are reviewed by hoseinnp. Never merge a
   PR yourself: a person merges it after approval.
5. **Don't rewrite shared history.** No force-push to `main` or to someone else's branch.

## Build and test

- Build steps, keys and the source layout are in [projector-app/README.md](projector-app/README.md).
- `libmpv-2.dll` lives in `projector-app/vendor/` and is git-ignored (large, GPL). Never commit it.
- For test runs, point `PROJECTOR_DATA` at a throwaway folder and use a small test library. Never run tests against
  a real library or real app data. `PROJECTOR_QUERY` (for example `play=1&diag=1`) starts the app in a given state.
- Run `cargo test` in `projector-app/src-tauri` before opening a PR.

## Keep out of the repo

API keys (TMDB, Trakt), tokens, personal email addresses, and machine-specific paths.

## Print

When a task needs a texture, a sound, a typeface, a photograph, or an effect, follow
[`.cursor/skills/bringing-print/SKILL.md`](.cursor/skills/bringing-print/SKILL.md) (in chat, `/bringing-print`).
Search the public web. Bring in one CC0, public-domain, or SIL OFL piece, with the license note the house print
and the load recordings use. Fetching a file does not restyle a room.

## Design bar

The app must feel like a cinema, not a web page: no scrolling pages and no website-style navigation. Rooms change
with a cinematic cut. New screens follow the look of the existing rooms in `projector-app/ui/`, not generic UI
defaults.

- Carry mood through light, color grade, type, motion and sound. Props, stickers, particle gimmicks and flat generated
  art look cheap.
- Transitions are showcase-grade: shader cuts, shared-element morphs, choreographed type. Check them in captures
  before showing them.
- Settled picks: Gate logo, Light field theater directory (no lobby room), Era-true badges. The release year picks
  the media era and its load sequence (`projector-app/ui/js/scenes.js`). Covers should look like the real release.
- Improve the existing app; don't restart it.
