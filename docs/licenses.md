# License register

Every dependency, font, asset, and music track is recorded here before it is added (PRD risks R10 and R12).

| Item | Type | License | Commercial use | Deployment notes | Approved by / date |
|---|---|---|---|---|---|
| FFmpeg (system binary) | Runtime tool | LGPL 2.1+ and/or GPL 2+ depending on build | Yes, subject to the binary's license | Not bundled in npm. Local/CI export shells out to `ffmpeg`/`ffprobe` on PATH (decision 0011). Pilot and CI may use a GPL-enabled build; production worker images must pin a documented LGPL-compatible build before deploy. | Owner / 2026-11-10 |
| Animation Studio wordmark (`studio/logo.svg`) | Brand asset | Proprietary — G.Holmes Designs LLC | Internal product use | Copied into the repo for the local studio page; do not recolor or redraw. System fonts only (Helvetica Neue / Arial); no font files shipped. | Owner / 2026-11-10 |
| Animation Studio app icon (`studio/logo-icon.svg`, `studio/logo-icon.ico`) | Brand asset | Proprietary — G.Holmes Designs LLC | Internal product use | Design-system icon SVG kept unaltered; ICO holds 32, 48 and 256 px only (brand minimum 32 px). Used by the Windows desktop shortcut; do not recolor or redraw. | Owner / 2026-11-10 |
| Placeholder drawing pen (`assets/pen/placeholder-marker.png`, `assets/pen/placeholder-marker.json`) | Raster asset | Original work — G.Holmes Designs LLC | Internal product use | Built by `scripts/build-pen-placeholder.mjs` for tests and the repository default. Not copied from any reference product. | Owner / 2026-11-11 |
| Production drawing pen (`assets/pen/production-marker.png`, when supplied) | Raster asset | Original work — G.Holmes Designs LLC | Internal product use | Owner-supplied marker for production cuts. Slot reserved by C024; file is not committed until the owner provides it. Not copied from any reference product. | Owner / 2026-11-11 |
