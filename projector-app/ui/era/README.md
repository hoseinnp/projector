# Era packaging art

The load sequence (`ui/js/load.js`, packaging in `ui/js/packaging.js`) draws each era's box from the title's own
poster plus the files here. They are original drawings, safe to replace: keep the file name and the canvas size
(the `viewBox`), and the choreography, timings and sizes stay as they are.

| File | Laid over | Canvas |
| --- | --- | --- |
| `film-can.svg` | the film can lid | 300 × 300 |
| `vhs-sleeve.svg` | the VHS sleeve front | 200 × 350 |
| `ld-jacket.svg` | the LaserDisc jacket front | 330 × 330 |
| `dvd-case.svg` | the DVD keep case (rim, clear sleeve) | 200 × 280 |
| `br-case.svg` | the Blu-ray case | 200 × 250 |
| `k-case.svg` | the 4K UHD case | 200 × 250 |
| `grain.svg` | every printed face and spine, as print grain | tiles |

The poster shows through wherever a file is transparent. A case file's open middle is where the printed insert
(poster and format band) sits. PNG works too: change the file name in `ui/css/app.css` (`#load .pk-*`).
Nothing here may be scraped retail box art.
