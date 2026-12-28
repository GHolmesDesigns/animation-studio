# Design

Versioned brand baseline and static screen layouts for Animation Studio. The colors, type, logo rules, and four app screens live here so they are not private files outside the repository.

| Path | Contents |
|---|---|
| [`system/`](system/README.md) | Brand book, [`tokens.json`](system/tokens.json), and the logo SVGs. |
| [`ui/`](ui/) | Four static reference layouts at 1440×900. Open each HTML file in a browser. They do not need a server or a runtime script. |

`tokens.json` is documentation. Application code does not read it.

## Screens built today

The local studio page (`npm run serve`) is the operator surface for the internal pilot. It follows the four reference layouts in part, and is not the full editor in PRD section 8. What that page does today:

| Screen | Built | Differs from the reference |
|---|---|---|
| Workspace home | Project list, New project with a choice of five frame sizes, recent exports, path proposals and region review | Templates, Library, Brand kits and Settings are marked Later. Renders jumps to recent exports on the same page |
| Compose | Scene strip with add, move, duplicate, trace and delete; PSD scene import; layer order, hide and lock; canvas selection and dragging; position, size, rotation, opacity and flip | Assets, Text and AI are marked Later. No aspect buttons, zoom level, Preview button, Simple/Pro switch, or Style and Animate inspector sections |
| Animate | Layer and scene timing, opening words, Match to narration, preview with Play and stepping, zoomable timeline with end pause, narration and music | Adds the opening words column and word list |
| Deliver | Preflight, narrated 30 fps MP4 export at the project's frame size, progress and cancel | Preflight also lists music and hand. No "Preflight clear" message in the top bar |

Undo and Redo work across the three project modes.

## Reference layouts and later stages

The four comps show the product screens from PRD section 8.2. They are static reference layouts, and the Later stage column says what each still leaves to the product in PRD section 15.

| Comp | PRD screen | Later stage (section 15) |
|---|---|---|
| [`ui/workspace-home.html`](ui/workspace-home.html) | Workspace home | Stage 1 workspace and project list in the product shell |
| [`ui/compose.html`](ui/compose.html) | Editor — Compose, including the asset dock | Stage 2 core scene editor. The AI dock on that screen is Stage 4 |
| [`ui/animate.html`](ui/animate.html) | Animate: selected-scene layers, preview and time-based timeline | Wave 21 builds the Animate layout and timing controls. The full pro timeline remains Stage 5 and the stroke editor Stage 6 |
| [`ui/deliver.html`](ui/deliver.html) | Deliver | Narrated export grows in Stage 5 (4K and other formats) and Stage 6 (multi-aspect output) |

The full scene editor, the AI dock, 4K and other formats, and multi-aspect output are later stages. The comps draw them so the layout is on record. They do not mean those capabilities ship in the pilot.

Wave 21 builds Animate to the reference in decision [0105](../decisions/0105-editor-time-names-and-animate-layout.md). The reference shows the selected scene’s layers, the picture and Play, and a full-width timeline with a time ruler and Scenes, Layers, Voice and Music rows. Ink, Fill and Shading remain a later stage and are omitted from this reference.

## Provisional values

Signed-off brand values are Studio Violet `#6C3BFF`, Charcoal `#141820`, and White `#FFFFFF`, plus the type family and the six style sizes and weights. The brand book names these values as provisional:

- Corner radius: 4 px.
- Spacing scale: 4 / 8 / 12 / 16 / 24 / 32 / 48 px.
- Type line heights on the six styles.

Spacing, radius, and shadow are not tokens. Reversed and one-color logo files are not in this folder.
