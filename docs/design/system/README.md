# Animation Studio brand book

This folder is the brand baseline for Animation Studio. It restates the November 2026 brand style sheet so a reader can use the colors, type, and logo without a private file. Machine-readable values are in [`tokens.json`](tokens.json). The application does not read that file yet.

The system is Animation Studio’s own. It is independent of the G.Holmes Designs system.

## Color

| Name | Hex | RGB | CMYK (approximate) |
|---|---|---|---|
| Studio Violet | `#6C3BFF` | 108 / 59 / 255 | 58 / 77 / 0 / 0 |
| Charcoal | `#141820` | 20 / 24 / 32 | 38 / 25 / 0 / 87 |
| White | `#FFFFFF` | 255 / 255 / 255 | Main canvas |

Proof CMYK values before printing. The conversions above are approximate.

### Primary theme

White canvas, Charcoal ink and rules, Studio Violet for the mark and the primary action, White on Violet.

| Role | Hex |
|---|---|
| Canvas | `#FFFFFF` |
| Ink | `#141820` |
| Brand | `#6C3BFF` |
| On brand | `#FFFFFF` |
| Rule | `#141820` |

### Reversed theme

Charcoal field with the mark and ink in White. This matches the reversed app icon and the reversed background on the style sheet.

| Role | Hex |
|---|---|
| Canvas | `#141820` |
| Ink | `#FFFFFF` |
| Brand | `#FFFFFF` |
| On brand | `#141820` |
| Rule | `#FFFFFF` |

One-color use is the same geometry in Studio Violet on White. Reversed and one-color logo files are not in this folder. The owner supplies those files later. Do not recolor these SVGs to invent them.

## Type

Family: Helvetica Neue, then Arial, then a generic sans-serif. Use Arial Regular and Bold for app and marketing text. Use sentence case.

The wordmark sets **Animation** in Bold and **Studio** in Regular.

The style sheet states the ranges: headings 28–40 px, body 16 px, labels 12–14 px. The six named styles below are the app scale. Their line heights are provisional until the owner signs them off.

| Style | Size | Weight | Line height (provisional) |
|---|---|---|---|
| Display | 40 px | 700 | 48 px |
| Title | 28 px | 700 | 36 px |
| Heading | 20 px | 700 | 24 px |
| Body | 16 px | 400 | 24 px |
| Label | 14 px | 500 | 20 px |
| Caption | 12 px | 400 | 16 px |

## Logo

The mark is layered frames plus an open play symbol. Keep the proportions, the spacing, and the open play symbol.

| File | Use |
|---|---|
| [`logo.svg`](logo.svg) | Full wordmark. Source copy of `studio/logo.svg`. |
| [`logo-icon.svg`](logo-icon.svg) | App icon. Source copy of `studio/logo-icon.svg`. |

Both files are unaltered copies. Do not redraw them.

Clear space: keep at least one sixth of the visible mark width empty on every side.

Minimum width: full logo 220 px (50 mm); icon 32 px (8 mm).

Use SVG when the mark must scale. Use PNG for everyday raster placements. Do not stretch the mark, and do not add gradients, shadows, or extra details.

## Provisional values

These are named so layouts can stay consistent. They are not tokens in `tokens.json`, and they are not signed off.

- Corner radius: 4 px.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48 px.
- Type line heights: the six values in the table above.
