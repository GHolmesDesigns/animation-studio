# Motion report

Video: `cut.mp4`

Blank runs: 0–9

| Scene | Drawing share | Hold (s) | Stall (s) | Hand on screen | Speed source | Result |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| scene | 65.6% | 0.67 | 0.97 | 0.0% | penTip | Fail |

## Scene scene

| Gate | Value | Result | Card |
| --- | --- | --- | --- |
| Drawing share | 65.6% | Pass | C036 |
| Hold on the finished picture | 0.67 | Fail | C036 |
| Longest stall while drawing | 0.97 | Pass | C035 |
| Pen or hand speed p50 | 150 (measured as penTip) | Pass | C036 |
| Pen or hand speed p90 | 1264 (measured as penTip) | Pass | C036 |
| Jumps > 150 px with a lift < 2 frames | 0 | Pass | C036 |
| Hand on screen while drawing | 0.0% | Fail | C039 |
| Median hand height | — | N/A | C039 |
| Character's first part starts first | yes | Pass | C038 |
| Final frame vs approved still (SSIM) | 0.9994 | Pass | all |

| Object | Hand frames | Median hand height |
| --- | ---: | ---: |
| Character | 0 | — |
| Prop | 0 | — |

Object starts: Pass when the video start is within 15 frames of the selected word's start (decision 0041). The approved-start columns are reference only and never set the result. Drift is video minus target, so + is late.

| Object | Selected word | Target: word start | Video start | Word drift | Result | Approved start (reference) | Approved drift (reference) | Timeline |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| Character | — | — | 10 | — | Fail (no selected word for "Character": the project has no narration words, so no object can be anchored. The approved start is not used in its place.) | 10 | 0 | 0 |
| Prop | — | — | 55 | — | Fail (no selected word for "Prop": the project has no narration words, so no object can be anchored. The approved start is not used in its place.) | 35 | +20 | 8 |

