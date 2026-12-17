---
name: bringing-print
description: Use when Projector needs a texture, sound, typeface, photograph, or effect from the internet, or when a download's license is unclear (CC0, public domain, OFL, Freesound, Commons, stock).
---

# Bringing print

Search the public web for one license-safe piece that fills a named gap, then file it the way the house print and the load plates did. The cinema in [AGENTS.md](../../../AGENTS.md) stays. Fetching a file does not restyle a room.

## When to use

A claimed task needs grain, paper, dust, a machine recording, a photograph of a blank object, or a face of type the house faces cannot serve. Or a page says "free" and the license is not on the file.

Do not use this to restyle Movies, the detail screen, the Booth, the directory, or any other room. Do not open a texture pack, a font family, or an effects library as a haul.

## What may enter the repo

| Bring | Leave |
|---|---|
| CC0, or a public-domain dedication you can quote | CC BY-NC, CC BY-ND, "personal use", "editorial only", no license on the file |
| SIL Open Font License 1.1, full text next to the font | A new face while Fraunces and Newsreader can do the job |
| One file for one gap | A zip, a wav master, a preview, or `libmpv` (that DLL stays out of git) |

Clicks and cuts stay synthesized (`projector-app/ui/js/sound.js`). A recording is for a real machine the synth is not.

## Steps

1. Name the gap in one sentence, and why a drawing or the synth cannot do it.
2. Search with the license in the query (`CC0`, `public domain`, `OFL`). Open the file's own page: Wikimedia Commons, Freesound with the CC0 filter, OpenGameArt CC0, or the font's own repo. A roundup is not a license.
3. If that page is not CC0, public domain, or SIL OFL, stop. Do not download.
4. Keep the smallest piece. The projector bed is eight seconds, faded (`projector.ogg`). The shutter is the Commons file, copied as-is.
5. Save pictures as `.webp` and sound as `.ogg`. Do not commit the archive.
6. Write the license note beside the file. Add a row to `projector-app/ui/print/README.md` when the file is house print.
7. Wire only the surface the task named. Leave the load photographs, shutter, and latch alone unless that task is the load.

## Where it lives

| Kind | Path | Note |
|---|---|---|
| Grain, paper, dust, projector bed, type | `projector-app/ui/print/` | Row in `README.md`. Textures in `LICENSE.txt`. Fonts in `fonts/*-OFL.txt`. |
| Load plates and their sounds | `projector-app/ui/print/media/` | `README.txt` for plates (no third-party picture, no titles, no logos). `SOUND-LICENSE.txt` for recordings. |

## License note

Required, in the voice of `media/SOUND-LICENSE.txt`:

```
file.ext
What it is, and the duration or the crop.
Source: page URL
Direct file: file URL
Original filename:
Author:
License: CC0 1.0 or Public domain or SIL OFL 1.1, and the license URL
What changed: copied as-is, or trimmed, faded, saved as ogg or webp

Not kept: the near miss, and why it was the wrong thing
```

## Cinema

Read the Design bar in AGENTS.md before keeping a file. Mood comes from light, grade, type, motion, and sound. If the file looks like a sticker, a prop, or flat generated art, do not commit it. Settled picks stay: Gate logo, light-field directory, era-true badges.

## Red flags

| Excuse | Reality |
|---|---|
| "The blog said it was free" | The file's own page has to say CC0, public domain, or SIL OFL. |
| "We might need the rest of the pack" | One gap, one file. Name what you did not keep. |
| "A new font would look richer" | Fraunces and Newsreader are the house faces. |
| "While the file is here, restyle the room" | Wire the claimed surface only. Other rooms stay. |
