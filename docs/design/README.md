# Design

Versioned brand baseline and static screen layouts for Animation Studio. The colors, type, logo rules, and four app screens live here so they are not private files outside the repository.

| Path | Contents |
|---|---|
| [`system/`](system/README.md) | Brand book, [`tokens.json`](system/tokens.json), and the logo SVGs. |
| [`ui/`](ui/) | Four static reference layouts at 1440×900. Open each HTML file in a browser. They do not need a server or a runtime script. |

`tokens.json` is documentation. Application code does not read it. `studio/studio.css`, `studio/studio.js`, and `studio/index.html` are unchanged.

## Screens built today

The local studio page (`npm run serve`) is the operator surface for the internal pilot. It is not the editor in PRD section 8. What that page does today:

- Project list.
- Path proposals and region review.
- Preview.
- Narrated 1080p30 MP4 export.

PRD section 15 places the editor shell in Stage 1 and the full canvas, inspector, and timeline in Stage 2. Those stages are not what the local page implements.

## Screens in later stages

The four comps show the product screens from PRD section 8.2. They are reference layouts, not a working editor.

| Comp | PRD screen | Later stage (section 15) |
|---|---|---|
| [`ui/workspace-home.html`](ui/workspace-home.html) | Workspace home | Stage 1 workspace and project list in the product shell |
| [`ui/compose.html`](ui/compose.html) | Editor — Compose, including the asset dock | Stage 2 core scene editor. The AI dock on that screen is Stage 4 |
| [`ui/animate.html`](ui/animate.html) | Animate: selected-scene layers, preview and time-based timeline | Wave 21 builds the Animate layout and timing controls. The full pro timeline remains Stage 5 and the stroke editor Stage 6 |
| [`ui/deliver.html`](ui/deliver.html) | Deliver | Narrated export grows in Stage 5 (4K and other formats) and Stage 6 (multi-aspect output) |

Compose as an editor, the AI dock, 4K and other formats, and multi-aspect output are later stages. The comps draw them so the layout is on record. They do not mean those capabilities ship in the pilot.

Wave 21 builds Animate to the reference in decision [0105](../decisions/0105-editor-time-names-and-animate-layout.md). The reference shows the selected scene’s layers, the picture and Play, and a full-width timeline with a time ruler and Scenes, Layers, Voice and Music rows. Ink, Fill and Shading remain a later stage and are omitted from this reference.

## Provisional values

Signed-off brand values are Studio Violet `#6C3BFF`, Charcoal `#141820`, and White `#FFFFFF`, plus the type family and the six style sizes and weights. The brand book names these values as provisional:

- Corner radius: 4 px.
- Spacing scale: 4 / 8 / 12 / 16 / 24 / 32 / 48 px.
- Type line heights on the six styles.

Spacing, radius, and shadow are not tokens. Reversed and one-color logo files are not in this folder.
