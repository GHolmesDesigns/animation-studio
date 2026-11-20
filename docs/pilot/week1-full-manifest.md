# Week 1 full production manifest

Card: [C063 - Prepare every Week 1 scene and the full narration for production](https://github.com/GHolmesDesigns/animation-studio/issues/136). Recorded 2026-11-20.

This manifest lists the inputs the full Week 1 production (C070, [#143](https://github.com/GHolmesDesigns/animation-studio/issues/143)) starts from: the layered PSD, the scene stills and per-scene exports, the narration and its word timings, with their hashes. It also records the owner's answers about scenes 000 and 007, and the owner's hands-on minutes. It follows [`baseline-manifest.md`](baseline-manifest.md), which it does not change. Status words are the ones defined there.

Paths are relative to the studio folder (`Documents/Animation Studio/`) unless they name the OneDrive Week 1 folder (`…/01 - The Spine - From Artifact to Platform/Week 1/`). The `pilot-eval-c063/` evidence folder is in the studio folder, outside the repository.

## Inputs

| Input | Path | Status | SHA-256 and notes |
| --- | --- | --- | --- |
| Layered PSD | `Assets/The Spine Week 1/1920x1080_The_Spine_Week_01-.psd` | Verified | `F8BB498AC4BE4430A1505F916CA5D8D358A93AD00F010C9C45D93A3ECD6E9220` (17,322,434 bytes, saved by the owner 2026-11-20). A copy of the pilot PSD below with only the layers of groups 1, 2, 6 and 7 renamed: every layer's position is the same (see "How the PSD was prepared"). 7 scene groups, scene 001 at the top; every layer numbered |
| Pilot PSD (Waves 1–4) | `Assets/Pilot Assets/1920x1080_The_Spine_Week_01-.psd` | Verified | `66DC6FC35828B051A083A4C28F522C2DAE0DEA895963F2D3892D48B6091EA51C` (17,321,798 bytes, 2026-11-13). Unchanged; the earlier waves' plans still use it |
| Scene stills | `pilot-eval-c063/stills/1920x1080_The_Spine_Week_01-NNN.png` | Verified | A stills-only folder (hashes below). `Animation Cells` also holds the old lettered exports (`003a.png` …), which intake would read as components, so the production uses this folder |
| Per-scene exports | `Assets/Pilot Assets/<scene>/NN-name.png` | Verified | 003–005 from Wave 3, unchanged. 001, 002, 006 and 007 exported by the owner on 2026-11-20. Each file is named after its PSD layer and trimmed to it |
| Narration | `pilot-eval-c063/narration/week1-narration-full.wav` | Verified | `673074C2154D64507D9B8C512C7A740D48FF16AADE8D256F7E7A4B0CAA8B11F6`. PCM 16-bit, 44.1 kHz, stereo, 3,169,320 samples: 71.866667 s, 2,156 frames (below) |
| Word timings | `pilot-eval-c063/narration/week1-narration-words.json` | Verified | `774B74F91A7385C6BBC511A5F2C04718F303256067E4515ED43C710C9E23890B`. whisper.cpp with `ggml-base.en.bin`: 126 entries, 119 spoken words and 7 `[MUSIC]` markers, in 5.0 s. C070 may transcribe again inside its produce run |
| Approved cut (reference only) | Week 1 folder, `(16x9) Week 1 — The One Path I Never Tested - October 2026_video_1080.mp4` | Approved | `3BC8A06EBD1386A0A7BA825949AD33DE13C0D2CF393833585D5033FDA37DA1FB`, as in the baseline manifest. Read only: the narration's source and C069's `--reference` |

### Stills

| Scene | SHA-256 | Source |
| --- | --- | --- |
| 000 | `7F51CC6EE05643D5D3DDBD8F6267D3E2D610B7F5A26D820C688178E87FDE9C52` | `Animation Cells`. The cover; not part of the video (below) |
| 001 | `B47E2BAC90F00E2046AB87D40373CD8293F049CA7E9D8D075DFC6C6AF4B84DC5` | `Animation Cells` |
| 002 | `3385FE8EDA2B68CE43373E97D8C4684D2E691A1922F0DDC42D660EE8D6B0E405` | `Animation Cells` |
| 003 | `2183E30E9750CD851ACD9D75EFA8C9946512D8F728F34943B664014A5CE9A466` | `Animation Cells` |
| 004 | `CD62A4033577D2DAB29DF179DE96AD34FF5F8E7621BCDEE351E592AA59D4C66D` | `Animation Cells` |
| 005 | `795876219FBC2736CA8EFFF2AE53ECB3620CB02B0A92F7C8A0C2BF2D71647537` | `Animation Cells` |
| 006 | `9CD3C075E38F4B2F7A2EFA8346C9CEE6A89FB69F1ABE5F7AC547C41BECA7481E` | `Animation Cells` |
| 007 | `B3AF0D095BA4064A5E2BEFE24908BF3B768B012B8F9E246058AA56D825B073F3` | The owner's image of the correct scene 007, chosen as the still on 2026-11-20 (below). The `Animation Cells` still 007 (`E2967803…`, 2026-09-25) is wrong and is not used; it is kept in `pilot-eval-c063/stills-superseded/` |

## Artwork intake

Every scene group in the PSD passes, at SSIM ≥ 0.99, with every layer numbered. Command, run from the repository at `777e9f7` (output: `pilot-eval-c063/intake-2026-11-20/all-scenes-final-psd-f8bb498a.out`, exit 0, "Artwork accepted"):

```text
node scripts/check-artwork-intake.mjs --psd "../Assets/The Spine Week 1/1920x1080_The_Spine_Week_01-.psd" --cells ../pilot-eval-c063/stills --components "../Assets/Pilot Assets" --scene 001 --scene 002 --scene 003 --scene 004 --scene 005 --scene 006 --scene 007
```

| Scene | Layers | SSIM | Pixels differing by more than 24 | Draw order |
| --- | ---: | ---: | ---: | --- |
| 001 | 5 | 1.00000 | 0.000% | `01-character` → `02-whiteboard` → `10-desk-laptop` → `11-papers-phone` → `20-calendar-shelf` |
| 002 | 4 | 1.00000 | 0.000% | `01-character` → `10-desk-front` → `20-whiteboard` → `30-calendar-plant-shelf` |
| 003 | 8 | 0.99990 | 0.013% | `02-head` → `04-torso` → `05-arms-hands` → `06-screen-windows` → `07-laptop` → `10-chair-desk` → `20-shelf-plant-mug` → `30-whiteboard` |
| 004 | 8 | 0.99999 | 0.005% | `01-head` → `02-arm-mug` → `03-torso` → `04-legs` → `10-chair-desk-laptop` → `20-whiteboard` → `30-calendar-plant-files` → `31-window-plant-stack` |
| 005 | 10 | 0.99992 | 0.018% | `01-head` → `02-arms-mug` → `03-torso` → `10-chair` → `11-laptop` → `12-desk` → `13-desk-cards` → `20-window-stacks` → `30-calendar-plant-files` → `40-whiteboard` |
| 006 | 4 | 1.00000 | 0.000% | `01-character-desk` → `20-whiteboard` → `30-window` → `31-calendar-plant-shelf-chair` |
| 007 | 3 | 1.00000 | 0.000% | `10-whiteboard-chair` → `20-circles` → `30-title-words` |

Scenes 003–005 pass at exactly the SSIMs recorded in Wave 3 (0.99990 / 0.99999 / 0.99992).

The owner chose the new scenes' names and order, as 003–005 do: the character first, then furniture, then the room behind. Scenes 001, 002 and 006 keep each character as one layer; none was split.

### How the PSD was prepared

Before the owner's step, scenes 001, 002 and 006 already stacked back to their stills at SSIM 1.00000, but their layers were lettered (`A`–`E`), with no draw number. Scene 007 failed (below). The owner then:
1. **Numbered the new scenes' layers and exported them.** The first edited PSD was an older copy of the pilot PSD, from before scene 003's layers were renumbered and scene 005's torso was split out on 2026-11-12/13 (`comparison-scorecard.md`, "Re-score after C047"; the old exports are in `Assets/Pilot Assets/003/_superseded/` and `005/_superseded/`). So 003 and 005 no longer matched their exports.
2. **Copied groups 3–5 in from the pilot PSD.** Dragging a group between documents re-centred it 1 px lower, because each of those groups has a layer 1 px larger than the canvas. A later save moved every group.
3. **Started again from a copy of the pilot PSD and only renamed** the lettered layers of groups 1, 2, 6 and 7, with the names the owner had chosen. Each name was matched to its letter by the layer's exact rectangle.

The intake output of each attempt and the layer-by-layer comparisons are in `pilot-eval-c063/intake-2026-11-20/` and `pilot-eval-c063/psd-compare/`.

## Scene 007

**Decided by the owner on 2026-11-20: the PSD is right, and the old still 007 is wrong.** The old still placed the three circles 154 px right and 71 px below the PSD's, and had no title. Moving the circles and leaving out the title stacked back to it exactly, which is how the difference was found (`pilot-eval-c063/scene-007/`).

The owner first answered that the still was right, then corrected it the same day with an image of the correct scene 007: the whiteboard, the circles where the PSD has them, and the title "The Spine — Week 1 / From Proof of Concept to Proof of Work". That image matches the PSD's group 7 stacked as it is at SSIM 1.00000, with no pixel differing by more than 24. The owner chose it as still 007.

**Decided by the owner on 2026-11-20: scene 007 is in the Week 1 video**, as its last scene, after 006. It is not in the approved cut, so it has no approved start for reference.

**Its start.** The narration has no words for 007. Scene 006's two sentences run from word 108 ("A prototype proves the idea works.", 56.72 s) to word 124 ("…prove you can run on it.", ending 63.32 s, frame 1899.6); only music plays after that. C071 ([#150](https://github.com/GHolmesDesigns/animation-studio/issues/150)) and [decision 0048](../decisions/0048-start-a-closing-scene-with-no-words-by-rule.md) settle it: the Week 1 plan gives 007 `"phrase": null`, and it starts by rule at frame 1899, where the last spoken word ends. No cue is set by hand.

## Scene 000

**Decided by the owner on 2026-11-20: scene 000 is the cover image, not part of the video.** It is not a scene group in the PSD, and intake does not check it.

The approved cut opens on a dark title card that matches still 000 (frames 0–132, music only) and closes on a matching end card after scene 006 (frames 1965–2120). The produced video has neither:
- scene 001 starts at frame 0 (decision 0047), so it is drawn over the music before its first words at 4.76 s;
- the video ends on scene 007, where the approved cut shows the end card.

## Narration

The owner chose on 2026-11-19 to extract the approved cut's audio rather than supply a WAV.

```text
ffmpeg -i <approved.mp4> -map 0:a:0 -vn -c:a pcm_s16le -ar 44100 -ac 2 -map_metadata -1 -fflags +bitexact -flags:a +bitexact week1-audio-raw.wav
ffmpeg -i week1-audio-raw.wav -af apad=whole_len=3169320 -c:a pcm_s16le -map_metadata -1 -fflags +bitexact -flags:a +bitexact week1-narration-full.wav
```

- **The raw track** is 71.796009 s (`49952DE3571D56C11E6CDF8D7E05FB4E7B8557E62472F78C57C19E70D2B85DF1`). It ends 70.7 ms before the video, so the narration adds that much silence at the end. The track starts at 0, so no word moves.
- **ffprobe:** `codec_name=pcm_s16le|sample_rate=44100|channels=2|duration_ts=3169320|duration=71.866667`.
- **The studio's WAV reader** reads 43,120 ticks (2,156 frames), within one frame of the video's 71.866667 s.
- **The local transcriber** (`transcribe-narration.mjs`, ggml base.en) returns 119 spoken words.

### Each scene's opening words

| Scene | Opening phrase | Opening word at | Approved page clear (reference) |
| --- | --- | ---: | ---: |
| 001 | "The work outgrew the tools" | 4.76 s | frame 133 |
| 002 | "So I built my way out" | 13.92 s | 403 |
| 003 | "The problem was neither one" | 25.12 s | 738 |
| 004 | "So I built the real thing" | 37.00 s | 1092 |
| 005 | "On first run, every new task" | 47.68 s | 1413 |
| 006 | "A prototype proves the idea works" | 56.72 s | 1682 |
| 007 | none (`"phrase": null`) | | not in the approved cut |

With these phrases and the full words, decision 0047's cue E and decision 0048 give scene starts at frames 0, 402, 738, 1095, 1415, 1686 and 1899, with no cue set by hand. Scenes 002–006 start 1, 0, 3, 2 and 4 frames from the approved cut's page clears (reference only, decision 0041).

### A finding about the excerpt narration

The excerpt WAV used since Wave 1 (`Narration handoff - 003.wav`) is **the first 32.87 s of this narration**: sample correlation 0.99995, and every word within 0.01 s. It is not source 23.7–56.6 s, which is where `baseline-manifest.md` places its in-point (correlation there is 0.005). In the approved cut, those words play over scenes 001–003, so the pilot drew scenes 003–005 to the narration of approved scenes 001–003.
- **What this does not change:** each pilot cut's sync results, which were scored against that WAV's own words. The approved-start columns are reference only (decision 0041).
- **What it explains:** why C064 found the baseline manifest's ear notes (frames 396 and 690) on the WAV's timeline rather than the cut's.

`baseline-manifest.md` is not changed here; whether it gets a correction note is the owner's call.

## Hands-on time (decision 0002)

| Category | Work | Minutes | Entered by |
| --- | --- | ---: | --- |
| Artwork preparation | Photoshop: numbering the new scenes' layers, exports, the PSD fixes and renames (2026-11-20) | 15 | Owner, in chat |
| Artwork preparation | Narration: extracted by Claude, no owner time | 0 | |

**Export waits:** none reported separately.

The owner's answers about scenes 000 and 007, given in chat, are not counted. From C070 on, `node scripts/log-time.mjs` records hands-on time in the production's output folder (C068). These 15 minutes can be entered there as `--category artwork-preparation`.
