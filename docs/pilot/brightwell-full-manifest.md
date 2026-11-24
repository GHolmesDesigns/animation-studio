# Brightwell full production manifest

Card: [C086 - Prepare every Brightwell scene and its voiceover for production](https://github.com/GHolmesDesigns/animation-studio/issues/178). Recorded 2026-11-23.

This manifest lists the inputs the Brightwell production (C087) starts from: the layered PSD, the scene stills and per-scene exports, the supplied voiceover and the narration WAV, with their hashes. It also records the owner's answers about the thumbnail, closing scene and reference cut, and the owner's hands-on minutes. Status words follow [`baseline-manifest.md`](baseline-manifest.md). Brightwell replaces Week 2 of The Spine in Wave 8; this record does not change Week 1's inputs or evidence.

Paths are relative to the studio folder (`Documents/Animation Studio/`) unless they name the OneDrive Brightwell project folder. The `pilot-eval-c086/` evidence folder is in the studio folder, outside the repository. No Brightwell art or audio is committed.

## Inputs

| Input | Path | Status | SHA-256 and notes |
| --- | --- | --- | --- |
| Layered PSD | `Assets/Brightwell/16-9_1920x1080_Brightwell Rainbarrels -.psd` | Verified | C086: `89FF20EF66E3CF35B858896215668E7DA1AF5BE24A53CD1278AEC544505E494E` (31,398,316 bytes, saved by the owner 2026-11-23). C093, re-saved by the owner 2026-11-23 at 14:02: `2D3BD9B7D8297026133A6D25895A996463938B812C2E2CCB955F9A6117CF21EF` (29,881,194 bytes). Canvas 1920 × 1080. 8 scene groups, scene 001 at the top; every layer numbered. Document also holds `Background` and `00-logoSplash` outside the scene groups (not part of intake) |
| Scene stills | `Assets/Brightwell/stills/brightwell-NNN.png` | Verified | A stills-only folder (hashes below). Flattened scene composites were also kept beside the layer exports as `NNN/Scene NNN.png`; intake reads only the stills folder for the approved stills |
| Per-scene exports | `Assets/Brightwell/<scene>/NN-name.png` | Verified | Exported by the owner on 2026-11-23 (scene 006 from 2026-11-22). Each file is named after its PSD layer and trimmed to it |
| Supplied voiceover | `Assets/Brightwell/Brightwell Installation Voiceover.mp3` | Verified | `4C5577A5B83AE8000BCAD3769102EDBADD15A5D1D529C1F65D8E8DA49D2C4C9F` (640,950 bytes). mp3, 44.1 kHz, mono, 39.000813 s. Kept unchanged |
| Narration WAV | `Assets/Brightwell/brightwell-narration-full.wav` | Verified | `4E160ED22FDF1064875521A1AE0083386BEEFF8727F47671C5169513DE4AE9A0`. PCM 16-bit, 44.1 kHz, stereo (below) |
| Word timings | `pilot-eval-c086/narration/brightwell-narration-words.json` | Verified | `A0D485B9D4EBE5AEF4D846096841D9AD8D88F507BA14B13AC01AF44E087EA696`. whisper.cpp with `ggml-base.en.bin`: 120 spoken words. C087 may transcribe again inside its produce run |
| Reference cut | `Assets/Brightwell/16x9 - Brightwell Rainbarrels_video_1080-approved.mp4` | Verified | C086 recorded None. C093: `B149F246219C4605EED05231EEAA8313174A1D1DE7C72B90B2CA2849E47BA78E` (4,899,155 bytes). 1920 × 1080, H.264 + AAC, 30 fps, 1,372 frames, 45.733333 s (ffprobe). Maker and tool were not given by the owner. The file's encoder tag is `Lavf58.76.100`, which names the muxer. Hands-on time for this cut was not logged, and it is not estimated. Reference only: it sets no Pass or Fail |

### Stills

| Scene | SHA-256 | Source |
| --- | --- | --- |
| 000 | `2E93B00380D480FF420C80E2F92816BF15EC4F6CA00ACAFDC3A587A9D1D39274` | `Assets/Brightwell/Scene 000.png` (also copied to stills). Thumbnail; not part of the video (below) |
| 001 | `0BF760EB31E6EDAF96B59606F546E16C1E0D8346F27186B1F183FD9667DE8566` | Scene folder composite |
| 002 | `C4D9FAA9589054FA9553EF66C89BC9BE50DA8001BCF89A17D96C8149BC60A49B` | Scene folder composite |
| 003 | `2E50BEA11E2C7B4BF47091E1378DABA06FCB2819727F1B4866D702F096CDDBDB` | Scene folder composite |
| 004 | `10B2F484AC120C78179600212FBDDB21729D1F5BA31DE718B18215188607B716` | Scene folder composite |
| 005 | `C2253EABEC5F8233915968B2B8B87E26F4BD861E248745806913E0AD23F1366D` | Scene folder composite |
| 006 | `C66D8A4FF58CA0BCA2F033653B41CEDCB5CC32ED22035BE7BA88E412BB54CB2C` | Scene folder composite |
| 007 | `A4F324DFD78AE7E870010CFB19A42A693C7EB55A1315E32F34A3F02DFB412333` | Scene folder composite |
| 008 | `37AF0750993C67512C80289BF7E52BD9D25864EC4EDB245EBFF4BAA7D00289B0` | Scene folder composite. End card (below) |

C093 re-checked these stills and `brightwell-narration-full.wav` on 2026-11-23. Every hash above matches, and the WAV is still `4E160ED22FDF1064875521A1AE0083386BEEFF8727F47671C5169513DE4AE9A0`. The supplied MP3 is still `4C5577A5B83AE8000BCAD3769102EDBADD15A5D1D529C1F65D8E8DA49D2C4C9F`.

## Artwork intake

Every scene group in the PSD passes, at SSIM ≥ 0.99, with every layer numbered. Command, run from the repository at `22524ee` (output: `pilot-eval-c086/intake/all-scenes-rerun.out`, exit 0, "Artwork accepted"):

```text
node scripts/check-artwork-intake.mjs --psd "../Assets/Brightwell/16-9_1920x1080_Brightwell Rainbarrels -.psd" --cells "../Assets/Brightwell/stills" --components "../Assets/Brightwell" --scene 001 --scene 002 --scene 003 --scene 004 --scene 005 --scene 006 --scene 007 --scene 008
```

| Scene | Layers | SSIM | Pixels differing by more than 24 | Draw order |
| --- | ---: | ---: | ---: | --- |
| 001 | 4 | 0.99477 | 0.004% | `01-rain` → `02-roof-drain` → `03-house` → `04-sidwalk-flowers` |
| 002 | 3 | 0.99503 | 0.007% | `21-old-way` → `22-new-way` → `23-flowers` |
| 003 | 4 | 0.99298 | 0.000% | `31-logo` → `32-options` → `33-laptop` → `34-items` |
| 004 | 4 | 0.99512 | 0.001% | `41-logo` → `42-truck` → `43-install` → `44-raining` |
| 005 | 4 | 0.99351 | 0.001% | `51-logo` → `52-house` → `53-tech` → `54-services` |
| 006 | 4 | 0.99890 | 0.118% | `61-savings` → `62-home` → `63-logo` → `64-sidewalk` |
| 007 | 3 | 0.99583 | 0.000% | `71-logo` → `72-barrel` → `73-offer` |
| 008 | 4 | 0.99627 | 0.000% | `81-logo` → `82-url` → `83-offer` → `84-cta` |

An earlier intake on the first layer exports failed below 0.99 on seven scenes (`pilot-eval-c086/diagnosis.md`). The owner re-exported the layers on 2026-11-23; the stills were unchanged. Nothing in the art was edited by Claude.

## Scene 000

**Decided by the owner on 2026-11-23: scene 000 is the thumbnail, not part of the video.** It is not a scene group in the PSD, and intake does not check it.

## Scene 008 (end card)

**Decided by the owner on 2026-11-23, from the production outline:** scene 008 is the end card and **has words of its own** (Script v1.2 line 8: "Visit Brightwell today and make every drop count."), then holds on the logo. It is not a silent closing scene under [decision 0048](../decisions/0048-start-a-closing-scene-with-no-words-by-rule.md). Scene cues and object words are proposed by the produce command (decision 0047); the outline's timing map and line list are the cue source for C087, not set by hand here.

Narration cues (Script v1.2 / Production Outline v1.2, OneDrive Brightwell project folder):

| Scene | Outline label | Opening phrase |
| --- | --- | --- |
| 001 | The Lost Resource | "One inch of rain on an average roof" |
| 002 | A Better Route | "Brightwell Rain Barrels helps you" |
| 003 | Choose Your Barrel | "Just sign up online and choose" |
| 004 | Delivery and Installation | "Our team delivers and installs it" |
| 005 | Maintenance Included | "Then every season, our team cleans" |
| 006 | Benefits | "Your garden gets rainwater instead" |
| 007 | The Offer | "Plans start at just $12 a month" |
| 008 | End card | "Visit Brightwell today and make" |

## Narration

The supplied file is Bulb & Board's voiceover MP3. It is not PCM 16-bit 44.1 kHz WAV, so it was converted. Whisper's last word ended 0.06 s past the studio's frame-floored duration of the unpadded conversion, so the production WAV adds a short silence at the end (same class of pad as Week 1's narration), taking the track to 39.100000 s (1,173 frames at 30 fps).

```text
ffmpeg -i "Brightwell Installation Voiceover.mp3" -vn -af "apad=whole_len=1724310" -c:a pcm_s16le -ar 44100 -ac 2 -map_metadata -1 -fflags +bitexact -flags:a +bitexact brightwell-narration-full.wav
```

- **Supplied MP3 ffprobe:** `codec_name=mp3|sample_rate=44100|channels=1|duration=39.000813`.
- **Narration WAV ffprobe:** `codec_name=pcm_s16le|sample_rate=44100|channels=2|duration_ts=1724310|duration=39.100000`.
- **Frames at 30 fps:** 1,173.
- **The local transcriber** (`transcribe-narration.mjs` / `transcribeToFile`, ggml base.en) returns 120 spoken words (`WHISPER_MODEL` → studio `models/ggml-base.en.bin`).

## Hands-on time (decision 0002)

The PSD was built before the pilot saw it. That time was not logged, and it is not estimated or reconstructed. Brightwell's full-production time starts at this card's intake.

| Category | Work | Minutes | Entered by |
| --- | --- | ---: | --- |
| Artwork preparation | Photoshop: numbering, splitting, exports and the re-export that cleared intake (2026-11-23) | 30 | Owner, in chat |

**Export waits:** none reported separately.

From C087 on, `node scripts/log-time.mjs` records hands-on time in the production's output folder. These 30 minutes can be entered there as `--category artwork-preparation`.

## Intake re-run (C093)

The owner re-saved the PSD on 2026-11-23 at 14:02 and re-exported scene 008's `82-cta` and `84-url`. Those two names are the ones C086 recorded as `82-url` and `84-cta`. The stills were not replaced. The re-save and the re-export were not given as artwork-preparation minutes, and those minutes are not estimated.

Intake passes on all 8 scenes at SSIM ≥ 0.99. Command, run from the repository at `caa0191` (output: `pilot-eval-c093/intake/all-scenes.out`, exit 0, "Artwork accepted"):

```text
node scripts/check-artwork-intake.mjs --psd "../Assets/Brightwell/16-9_1920x1080_Brightwell Rainbarrels -.psd" --cells "../Assets/Brightwell/stills" --components "../Assets/Brightwell" --scene 001 --scene 002 --scene 003 --scene 004 --scene 005 --scene 006 --scene 007 --scene 008
```

| Scene | Layers | SSIM | Pixels differing by more than 24 | Draw order |
| --- | ---: | ---: | ---: | --- |
| 001 | 4 | 0.99477 | 0.004% | `01-rain` → `02-roof-drain` → `03-house` → `04-sidwalk-flowers` |
| 002 | 3 | 0.99503 | 0.007% | `21-old-way` → `22-new-way` → `23-flowers` |
| 003 | 4 | 0.99298 | 0.000% | `31-logo` → `32-options` → `33-laptop` → `34-items` |
| 004 | 4 | 0.99512 | 0.001% | `41-logo` → `42-truck` → `43-install` → `44-raining` |
| 005 | 4 | 0.99351 | 0.001% | `51-logo` → `52-house` → `53-tech` → `54-services` |
| 006 | 4 | 0.99890 | 0.118% | `61-savings` → `62-home` → `63-logo` → `64-sidewalk` |
| 007 | 3 | 0.99583 | 0.000% | `71-logo` → `72-barrel` → `73-offer` |
| 008 | 4 | 0.99627 | 0.000% | `81-logo` → `82-cta` → `83-offer` → `84-url` |

Scenes 001–007 keep C086's draw order and the same SSIM. Scene 008's SSIM is unchanged; its draw order uses the re-exported names.

`pilot-eval-c086/` is not on this machine. The word-timings file C093 used was written from the ticks stored in C087's run 3 project. Its SHA-256 is `A0D485B9D4EBE5AEF4D846096841D9AD8D88F507BA14B13AC01AF44E087EA696`, the same digest this manifest recorded for `pilot-eval-c086/narration/brightwell-narration-words.json`. It is kept at `pilot-eval-c093/narration/brightwell-narration-words.json`.

## Approved cut and voiceover offset (C093)

The approved cut is reference only. It is 45.733333 s (1,372 frames) against the narration's 39.100000 s (1,173 frames). It opens on a logo splash and ends on a held end card. The voice is the same recording with longer pauses, so the lag is not one number.

The offset was measured read-only, outside the repository, by `pilot-eval-c093/offset/measure-voiceover-offset.mjs` (SHA-256 `C946A4C4C5337DB00CC9728BE56EFF5B7DF510B2721619C54F057D2B59792200`). Nothing was written back to the cut or the WAV.

- ffmpeg reads each track as mono float PCM at 8,000 Hz. The cut is read from its audio stream only.
- Each track becomes a 10 ms RMS envelope. At each scene's opening word, a 3.5 s narration window (3.43 s for scene 008, where the narration runs out) slides across the approved envelope from 0.50 s to 7.00 s later, in 10 ms steps. The lag with the highest normalized correlation is kept, then refined by the same window of raw samples across ±40 ms when that correlation is higher.
- Offset is approved time minus narration time at that opening word. An approved-cut frame converts to narration time as the frame divided by 30, minus the offset measured at that scene.
- A correlation under 0.30 would not be used. Every scene here is 0.949 or higher.

The opening of the approved track has energy at 0.04 s. That is the logo splash, not the voice. The voice alignment is the scene 001 row: the word "One" at 0.07 s in the narration sits at 2.08 s in the cut.

| Scene | Narration | Offset | Approved | Correlation |
| --- | ---: | ---: | ---: | ---: |
| 001 | 0.07 s | 2.01 s | 2.08 s | 0.980 |
| 002 | 6.26 s | 2.06 s | 8.32 s | 0.973 |
| 003 | 10.94 s | 2.00 s | 12.94 s | 0.972 |
| 004 | 15.28 s | 2.23 s | 17.51 s | 0.965 |
| 005 | 19.52 s | 2.73 s | 22.25 s | 0.949 |
| 006 | 24.85 s | 2.68 s | 27.53 s | 0.972 |
| 007 | 31.58 s | 2.98 s | 34.56 s | 0.958 |
| 008 | 35.62 s | 3.18 s | 38.80 s | 0.979 |

The offset is about 2.0 s at the start and about 3.0 s by narration 30–35 s. Scene 006 is 0.05 s shorter than scene 005; both correlations are above 0.94, so the row is the measurement and not a smoothed line. The result file is `pilot-eval-c093/offset/voiceover-offset.json` (SHA-256 `ACF48F42385E55202DDDB841FDE0A9606DBAA08094F7F12AA92FE8BB32D631A8`).
