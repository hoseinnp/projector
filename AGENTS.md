# Working on Projector

Read [STATUS.md](STATUS.md) first: it says what is built, what is next, and who is on what.

## Every task

1. **Claim it.** Find the item in STATUS.md's Next list. Open a GitHub issue for it, or assign yourself to the
   existing one, before writing code. If someone else is already on it, pick another item.
2. **One branch per task**, cut from an up-to-date `main`: `feat/...`, `fix/...` or `docs/...`.
3. **Update STATUS.md in the same PR.** Move the finished item to Done, and add anything new to Next. Record what
   you tested and what you could not test. Notes in the PR description alone are not enough.
4. **Open a PR against `main`** that links the issue and requests a review from the other person. Never merge your
   own PR. It is squash-merged, and the branch deleted, once the review approves.
5. **Don't rewrite shared history.** No force-push to `main` or to someone else's branch.

## Build and test

- Build steps, keys and the source layout are in [projector-app/README.md](projector-app/README.md).
- `libmpv-2.dll` lives in `projector-app/vendor/` and is git-ignored (large, GPL). Never commit it.
- For test runs, point `PROJECTOR_DATA` at a throwaway folder and use a small test library. Never run tests against
  a real library or real app data. `PROJECTOR_QUERY` (for example `play=1&diag=1`) starts the app in a given state.
- Run `cargo test` in `projector-app/src-tauri` before opening a PR.

## Keep out of the repo

API keys (TMDB, Trakt), tokens, personal email addresses, and machine-specific paths.

## Design bar

The app must feel like a cinema, not a web page: no scrolling pages and no website-style navigation. Rooms change
with a cinematic cut. New screens follow the look of the existing rooms in `projector-app/ui/`, not generic UI
defaults.
