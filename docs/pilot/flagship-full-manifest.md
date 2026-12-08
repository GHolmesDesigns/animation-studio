# Bulb & Board Flagship Explainer input manifest

Card: [C145 - Prepare the Flagship Explainer's artwork and narration for the studio](https://github.com/GHolmesDesigns/animation-studio/issues/282). Recorded 2026-12-08.

The owner supplied the source inputs. Working copies, derived stills, the scratch studio project, and transcription evidence are outside the Git repository under `Documents/Animation Studio/Assets/Bulb and Board Flagship/`. No source in OneDrive was edited. Hashes below are SHA-256; sizes are bytes. The finished reference is read-only and does not set any production result.

## Inputs

| Input | Working-copy path from the studio folder | Bytes | SHA-256 | Duration / properties |
| --- | --- | ---: | --- | --- |
| Layered PSD | `Assets/Bulb and Board Flagship/16-9_1920x1080_BnB_Flagship_.psd` | 4,859,001 | `38418066131BB16A5E0ABF9C34F0EFCF8375D10BECDB95359C5D6C37BE5453B2` | 1920×1080 |
| Scene 001 voiceover | `Assets/Bulb and Board Flagship/Voiceover/BnB_FlagshipExplainer__01.mp3` | 134,063 | `5410F0485CE818471723E553B0CD2B54897EF1633DB77AC05DF83FFBDF598E15` | 5.347868 s |
| Scene 002 voiceover | `Assets/Bulb and Board Flagship/Voiceover/BnB_FlagshipExplainer__02.mp3` | 123,405 | `3A9FE6C151F03BD922AC6FC5277237BE43AD39FD5A1067D3D8CE0C35E5764570` | 4.901111 s |
| Scene 003 voiceover | `Assets/Bulb and Board Flagship/Voiceover/BnB_FlagshipExplainer__03.mp3` | 209,923 | `37C86AF932CFA8A6406AF9D1991483E901739F0A2283AF37BCEF9EC172C321E4` | 8.501406 s |
| Scene 004 voiceover | `Assets/Bulb and Board Flagship/Voiceover/BnB_FlagshipExplainer__04.mp3` | 323,301 | `39BF4DA1F91453F4C6E5C59FD42C7FDF63CB07524EB19E124D8F7F9716A99BC2` | 19.147750 s |
| Scene 005 voiceover | `Assets/Bulb and Board Flagship/Voiceover/BnB_FlagshipExplainer__05.mp3` | 167,291 | `4CA7D906575E21A36B8FFA8CB8284A7F592A22AD238E1C99AC217771EC20EAB6` | 6.737483 s |
| Scene 006 voiceover | `Assets/Bulb and Board Flagship/Voiceover/BnB_FlagshipExplainer__06.mp3` | 154,125 | `7B170923B23D13AC96D52439292495AA194C4CE1840B7003D9AF8826A52988E2` | 6.182313 s |
| Joined narration WAV | `Assets/Bulb and Board Flagship/Voiceover/flagship-narration.wav` | 10,141,722 | `CC2748B2855E9C2CE56DCE7B5945CBA9392D65ECA9DB6F5D644480700C95A430` | 57.492313 s; PCM signed 16-bit, 44.1 kHz, stereo |
| Finished video (reference) | `Assets/Bulb and Board Flagship/16x9_Bulb_Board_Services_Explainer_video_1080.mp4` | 9,630,323 | `FA9AAA1B073DEC0FE1DE9D7FC789742CD7F734240DEDEBC53FC94C8BE4DBF66F` | 59.133333 s; 1920×1080, 30 fps, 1,774 frames |

Each working copy of the PSD, six MP3 clips, and finished video was re-hashed against its OneDrive source on 2026-12-08; all eight source/copy pairs matched.

## PSD stills and C123 import

The six stills were generated from the imported PSD groups on a white canvas. The existing exported PNGs were not used. C123 imported each top-level group into the scratch studio project at `Assets/Bulb and Board Flagship/scratch-projects/flagship-intake/`. C123 returned success for all six groups. The repository's `check-artwork-intake.mjs` then recomposited the C123 layer rasters and compared them with the generated stills. Every scene passed SSIM ≥ 0.99.

| Scene | PSD group | Imported layers | Numbered | Import | SSIM | Still (1920×1080; bytes; SHA-256) |
| --- | --- | ---: | ---: | --- | ---: | --- |
| 001 | Group 1 | 3 | 3 | Pass | 1.00000 | `stills/scene-001.png`; 179,880; `75F657EA32EB7D5F4A108B71D8722C63E8F4CC389AA024A4A20A851DCB8D3F36` |
| 002 | Group 2 | 5 | 5 | Pass | 1.00000 | `stills/scene-002.png`; 346,291; `6E842D6ECBCCB2588D1634990DFF2CDF0EB45915794F715E230378C1A215D8EF` |
| 003 | Group 3 | 4 | 4 | Pass | 1.00000 | `stills/scene-003.png`; 241,804; `43A72A555EBFF7CC09C42063E42E1A8C9A37351159097C90824C2BDF88B0F8D5` |
| 004 | Group 4 | 5 | 5 | Pass | 1.00000 | `stills/scene-004.png`; 386,186; `B6AA41753EA3EB74A8B32AA7D9E02CC154F5C074FC8268A54C2B3FCA71CDBD79` |
| 005 | Group 5 | 4 | 4 | Pass | 1.00000 | `stills/scene-005.png`; 252,541; `32985215DCA766D11E3AF7CA21DDC89FAD24D182301946837F39174A8E9CD957` |
| 006 | Group 6 | 3 | 3 | Pass | 1.00000 | `stills/scene-006.png`; 393,930; `F7AD3B4400D8BBDB91D0FA25E71E1E39ABBE519509AF4A65E78C22FC017AEDF3` |

The intake check reported `Artwork accepted.` All layers had draw-order numbers; no pixel exceeded the 24-channel-difference threshold.

## Narration comparison and WAV

The six clips and the finished video's audio were transcribed locally with the repository's whisper.cpp adapter and the local `ggml-base.en.bin` model (SHA-256 `A03779C86DF3323075F5E796CB2CE5029F00EC8869EEE3FDFB897AFE36C6D002`). Their normalized word sequences match in order: 119 words in the six clips and 119 in the reference. No word differences were found. In scene 004, “One minute” describes Full Story and “Up to two minutes” describes Illustrated; both lines occur in both the supplied clip and the finished video. The full-length MP3 was not used.

The WAV places each clip so its opening word lands at the time measured in the finished video. Clip 001's 0.05 s of initial silence was trimmed. Clip 003 was made 5% faster with pitch preserved so its spoken line fits before scene 004 while retaining a short silent gap. The supplied clips were not changed. The WAV otherwise retains the six voice recordings with silence between scenes.

| Scene | Opening phrase | First word in the finished video |
| --- | --- | ---: |
| 001 | “Your idea makes sense to you.” | 0.060 s |
| 002 | “Bullet points list your idea.” | 6.320 s |
| 003 | “Send me your draft script or key messages.” | 12.880 s |
| 004 | “Choose your fit.” | 20.720 s |
| 005 | “Every package includes licensed music.” | 43.200 s |
| 006 | “Order your video on Fiverr.” | 51.570 s |

C127 saved the WAV in the scratch project and accepted its format: 16-bit PCM, 44.1 kHz, stereo. The endpoint's subsequent optional word-timing transcription did not attach timings: local whisper.cpp returned `transcription.malformed` at `/words/27` (“Word 27 ends before it starts”). The WAV itself remains saved and verified; the clip-to-reference word comparison above was completed separately. The scratch project stores no narration word timings.

## Hands-on time

| Category | Work | Minutes |
| --- | --- | --- |
| Artwork preparation | No new owner files were made; time not supplied | Not recorded |
| Narration | Six supplied clips; time not supplied | Not recorded |

## Scope and verification

- No files under OneDrive were changed.
- No artwork, audio, or video is committed to the repository.
- Working source copies, derived stills, PCM WAV, scratch project, and local transcription evidence are under `Documents/Animation Studio/Assets/Bulb and Board Flagship/`, outside the repository.
- C123 imports and the read-only SSIM intake passed for scenes 001–006.
- C127 saved and validated the WAV format. Its optional word-timing transcription limitation is recorded above.
