# Week 2 full production manifest

Card: [C145 - Prepare Week 2's layered PSD and narration for the studio](https://github.com/GHolmesDesigns/animation-studio/issues/282). Recorded 2026-12-07.

**Status: WAITING.** The owner's layered PSD, narration WAV, and preparation minutes are not on disk. This file records the Week 2 stills that are present, and it leaves every PSD hash, WAV hash, layer count, SSIM, opening phrase, and minute unmarked. A `Pending` row is not a pass ([`baseline-manifest.md`](baseline-manifest.md)). Week 2 has no approved cut, so there is no `--reference` start.

Paths are relative to the studio folder (`Documents/Animation Studio/`) unless they name the OneDrive Week 2 folder. That folder is on the consumer OneDrive (`%USERPROFILE%\OneDrive`), under `_GHolmes Designs/_Projects/__GHD/2026/03 - October/01 - The Spine - From Artifact to Platform/Week 2/`. The `OneDrive` environment variable on this machine points at a different folder. Intake output, when the check runs, belongs in `pilot-eval-c145/` in the studio folder, outside the repository. That folder has no intake output yet.

## Inputs

| Input | Path | Status | SHA-256 and notes |
| --- | --- | --- | --- |
| Layered PSD | `Assets/The Spine Week 2/` | Pending | Folder absent on 2026-12-07. No file, hash, size, or duration |
| Narration WAV | Owner-supplied PCM WAV | Pending | No Week 2 WAV found (search below). No hash, size, duration, sample rate, or channel count |
| Scene stills | OneDrive `Week 2/1920x1080_The_Spine_Week_02-00N.png` | Verified | Seven PNGs, hashed below. Each IHDR is 1672×941 |
| Opening phrases | For C146 | Pending | No narration, so no phrase |
| Artwork minutes | Owner | Pending | Not supplied |
| Narration minutes | Owner | Pending | Not supplied |

### Stills

Hashed on 2026-12-07 with SHA-256. Dimensions are the PNG IHDR width and height.

| Scene | File | Bytes | SHA-256 | Pixels |
| --- | --- | ---: | --- | --- |
| 001 | `1920x1080_The_Spine_Week_02-001.png` | 989,185 | `C841668DDAE0C22F588AF86554245DEF511C1BA452B5AEB34FE0F0621DD5070A` | 1672×941 |
| 002 | `1920x1080_The_Spine_Week_02-002.png` | 847,293 | `ED72021A33610D5B1FAE002E39536DD5F8486F475725EFBDF68491F3708B90CA` | 1672×941 |
| 003 | `1920x1080_The_Spine_Week_02-003.png` | 1,315,548 | `4EEAB802947E25298A512FD97AB081C29E8B30DB596102200F0D45EF4ADAA0D7` | 1672×941 |
| 004 | `1920x1080_The_Spine_Week_02-004.png` | 1,516,538 | `BABBD2852F8C85F1A29D8FDA04193AA3F3B97E104AE8145A88270CD0A2CD4966` | 1672×941 |
| 005 | `1920x1080_The_Spine_Week_02-005.png` | 1,281,621 | `1B4ACDD9D6BD926BB374B3C220F717779AD6BAA19642C1E244FB72FB1D03B74E` | 1672×941 |
| 006 | `1920x1080_The_Spine_Week_02-006.png` | 1,259,597 | `F33AF56F1FA582F9DF8B3FA79E5E2C22617F3CD2BFC8DB7D183EA58A2F387C1C` | 1672×941 |
| 007 | `1920x1080_The_Spine_Week_02-007.png` | 455,924 | `52EFBB10F6405A030081DBDF67BBA20537C7C488D91EB149D10E3504294303DC` | 1672×941 |

The file names say 1920×1080. The pixels are 1672×941. C123 imports a PSD only when its canvas is the project canvas, 1920×1080 (`BLANK_SCENE_WIDTH` / `BLANK_SCENE_HEIGHT`). `meanSsim` compares two images of one stated size. These stills and a 1920×1080 composite are different sizes, so SSIM cannot be scored against them until the owner supplies stills and a PSD that share a size. This card does not resize the stills and does not change the importer.

## Search

Looked on 2026-12-07, before writing this file:

- `Assets/The Spine Week 2/` — absent. `Assets/` has `The Spine Week 1`, `Brightwell`, `Hands`, `Pilot Assets`, and `animation-studio-logo`.
- OneDrive Week 2 — the seven PNGs above, and no other files.
- OneDrive Spine tree (`Week 1` through `Week 4`, `Drafts`, `Cover Graphics`) for `.psd`, `.wav`, and `.mp3` — Week 1's PSD and `Narration handoff - 003.wav` only. Weeks 3 and 4 have still PNGs. They are out of scope here.
- `Drafts/16-9_1920x1080_.psd` (12,549,480 bytes) is in the Spine Drafts folder. It is outside `Assets/The Spine Week 2/` and was left unused.
- Cover graphics include `16x9_TheSpine_Week02.png` and `5x4_TheSpine_Week02.png`. They are covers, not the seven scene stills.
- Studio `pilot-eval-*` folders, Downloads, OneDrive Desktop, and OneDrive Documents — no Week 2 PSD and no Week 2 narration WAV.

## Artwork intake

**Not run.** There is no PSD to import.

When the owner puts the layered PSD in `Assets/The Spine Week 2/`, the check is C123's studio import into a scratch project under `pilot-eval-c145/` (outside this repository):

1. Create an empty studio project with `STUDIO_PROJECTS_DIR` pointed at `pilot-eval-c145/`, so the project is not inside the repo.
2. `POST /api/projects/:id/uploads/psd` with `Content-Type: application/octet-stream`.
3. For each top-level group `Group 1` through `Group 7`, `POST /api/projects/:id/scenes/scene-import-psd` with `{ sceneId, uploadId, group }` into an empty scene.
4. Compare that scene's `reference.png` (layers composited on white) with the matching still using `meanSsim`. The bar is SSIM ≥ 0.99.

The PSD needs one top-level group per scene, named `Group 1` to `Group 7`, with draw-numbered `NN-name` layers and no nested groups. A scene that fails is reported with the layers that differ. The owner fixes the PSD. Import code stays as it is.

| Scene | Layers | Numbered layers | SSIM | Pixels differing by more than 24 | Draw order |
| --- | ---: | ---: | --- | --- | --- |
| 001 | Pending | Pending | Pending | Pending | Pending |
| 002 | Pending | Pending | Pending | Pending | Pending |
| 003 | Pending | Pending | Pending | Pending | Pending |
| 004 | Pending | Pending | Pending | Pending | Pending |
| 005 | Pending | Pending | Pending | Pending | Pending |
| 006 | Pending | Pending | Pending | Pending | Pending |
| 007 | Pending | Pending | Pending | Pending | Pending |

## Narration

**Not run.** C127 is `POST /api/projects/:id/narration` with `Content-Type: audio/wav`. The studio accepts a RIFF/WAVE file of 16-bit PCM (format tag 1), mono or stereo, with a sample rate from 8,000 to 192,000 and at least one project frame of samples. A refusal leaves the project untouched.

| Scene | Opening phrase | Opening word at |
| --- | --- | --- |
| 001 | Pending | Pending |
| 002 | Pending | Pending |
| 003 | Pending | Pending |
| 004 | Pending | Pending |
| 005 | Pending | Pending |
| 006 | Pending | Pending |
| 007 | Pending | Pending |

## Hands-on time (decision 0002)

| Category | Work | Minutes | Entered by |
| --- | --- | --- | --- |
| Artwork preparation | Layered PSD for Groups 1–7 | Pending | Owner has not given a number |
| Narration | PCM WAV, however the owner makes it | Pending | Owner has not given a number |

No export wait is recorded, because no export ran.

## What the owner supplies before this can pass

1. The Week 2 layered PSD at `Assets/The Spine Week 2/`: Groups 1–7, draw-numbered layers, no nested groups. The canvas has to match the stills that SSIM will use. The stills on disk are 1672×941; C123's project canvas is 1920×1080.
2. A 16-bit PCM narration WAV (mono or stereo).
3. Preparation minutes for the artwork and for the narration.
