# AI Whiteboard Animation Studio — Product Requirements Document and Technical Implementation Blueprint

**Prepared for:** G.Holmes Designs LLC
**Document status:** v1.0 — discovery and planning complete; awaiting review before any implementation
**Research date:** 10 November 2026
**Reference platform:** InstaDoodle (instadoodle.com marketing site; instadoodle.app application)
**Working title for the new product:** "the Studio" (placeholder; naming is an open question)

**Evidence labels used throughout**

| Label | Meaning |
|---|---|
| **OBS** | Directly observed in the authenticated application on the research date |
| **OBS-DOM** | Present in the rendered page of the authenticated session (dialog text, option lists) but the flow was not executed |
| **DOC** | Stated by the vendor on its public site or in in-app promotional or tutorial material; not tested |
| **INF** | Inferred from observed behavior; not confirmed |
| **UNV** | Unverified — no reliable evidence either way |

Statements in sections 6 onward are **recommendations** or **assumptions** unless an evidence label is attached.

---

## 1. Executive Summary

You are planning an original, cloud-based whiteboard animation studio that matches the reference platform's full capability set and exceeds it where professional production work demands more control. This document records what the reference platform does, converts each capability into a requirement, and specifies the architecture, data model, roadmap, QA strategy, and cost model needed to start engineering.

**What the audit established**

- The reference product is a slide-based editor, not a timeline editor. A project is an ordered list of slides. Each slide holds layered objects (library or AI-generated images, uploaded images, text). Each object carries one reveal animation, a duration, and an end delay. Slide duration is the computed sum of its objects' durations plus transition time; it cannot be set directly. (OBS)
- Drawing order equals layer order. There is no per-object start time, no overlap, no keyframes, and no audio waveform. (OBS)
- Artwork is raster. The "draw" effect is a hand-following reveal of a bitmap, with a mask toggle per object, not a stroke-by-stroke rendering of editable vector paths. (OBS for the controls; INF for the internal method)
- Generative AI covers elements, backgrounds, consistent-character variations, prompt enhancement, text-to-speech, and — through a paid add-on — script-to-project automation. (OBS, OBS-DOM)
- Audio is limited to one voiceover per slide and one project soundtrack. No trimming, mixing, fades, or sound effects were found in the interface. (OBS for presence; UNV for absent controls)
- Rendering is an asynchronous cloud job per resolution (720p, 1080p, 2K, 4K) with email notification. A 9-second test project rendered at 720p in under 30 seconds. (OBS)
- Entitlements are a base license plus add-ons (Pro, ColorSplash, AI Voices, InMotion, AI Wizard) and a metered AI credit balance. (OBS)

**Where the Studio wins**

The reference platform optimizes for speed to a first video. It gives up precision to get there. The Studio's differentiation is precision without losing that speed:

1. A true vector stroke model — every drawable asset resolves to ordered, editable stroke paths with separate ink, fill, and shading passes.
2. A real timeline — per-object start times, overlap, easing, and audio-locked markers, layered on top of a simple slide mode for newcomers.
3. One deterministic engine for preview and export, so what plays in the editor is frame-identical to the rendered file.
4. Production tooling the reference lacks: brand kits, persistent characters, composition-preserving multi-aspect output, batch rendering, revision history, and preflight QA.

**Feasibility**

The product is buildable with mainstream web technology. Two components carry most of the technical risk: (a) converting raster and AI-generated artwork into clean, well-ordered stroke paths, and (b) deterministic, scalable cloud rendering. Both are scoped as early spikes in the roadmap. The planning estimate for full parity plus the P2 differentiators is **16–22 months for a team of five to six engineers plus design and QA** (assumptions in section 15). A usable P0 product is reachable in **6–8 months** on the same team.

**Recommendation**

Approve this document as the requirements baseline, resolve the open questions in section 19, and begin with the two risk spikes before committing to the full Stage 1 build.

---

## 2. Product Vision and Goals

**Vision.** A professional whiteboard animation studio in the browser: fast enough for a first-time user to produce a narrated explainer in one sitting, precise enough for a studio to deliver client work without leaving the tool.

**Target users**

| Segment | Need | Implication |
|---|---|---|
| Design studios and freelancers | Client-ready output, brand consistency, revision control | Brand kits, stroke-level control, version history, batch export |
| Marketers and small businesses | A finished explainer quickly | Script-to-video automation, templates, guided mode |
| Educators and trainers | Clear step-by-step visuals, multilingual narration | Multilingual TTS and fonts, math and diagram assets |
| Agencies | Volume and multi-format delivery | Multi-aspect composition, render queue, workspaces |

**Product goals**

| ID | Goal | Measure |
|---|---|---|
| G1 | Functional parity with the reference platform, including its add-on tiers | 100% of P0 and P1 rows in the parity matrix pass acceptance |
| G2 | Stroke-accurate animation | Every drawable asset has an editable stroke plan; preview and export match frame for frame |
| G3 | Audio-accurate timing | Narration-to-visual drift ≤ 1 frame at 30 fps across a 10-minute project |
| G4 | Reliable rendering | ≥ 99% of render jobs complete without manual intervention; failed jobs retry automatically |
| G5 | Provider independence | Any AI provider can be replaced by configuration without a project-format change |
| G6 | Efficient operation | Cost per rendered minute and per AI generation is metered and visible per workspace |

**Non-goals for the first release:** native mobile editing, real-time multi-user co-editing, character rigging or skeletal animation, a public asset marketplace.

---

## 3. Reference Platform Research Methodology

**Access.** The audit used your authenticated InstaDoodle session in Chrome on 10 November 2026. The account holds four licenses: **Basic, Pro, ColorSplash, and AI Voices**. It does **not** hold **InMotion** or **AI Wizard**; the application offers both as upgrades. Findings for those two add-ons come from dialog content present in the session (OBS-DOM) and vendor material (DOC), and are labeled accordingly.

**Method**

1. Walked the dashboard, project creation flow, editor panels, property inspectors, context menus, AI dialogs, voiceover dialog, export dialog, tutorial index, settings, billing, and support.
2. Created one blank 16:9 test project and exercised it: added a library character and a text object, ran one AI element generation, played the preview, and rendered at 720p.
3. Read option lists and numeric ranges from the rendered interface where controls did not expose them visually.
4. Reviewed the vendor's public marketing page for tier and feature claims.

**Boundaries observed.** No access controls were bypassed. No application source, private endpoints, or protected assets were extracted. Your existing client and studio projects were not opened or modified. Library artwork was viewed only as presented in the interface.

**Test artifacts left in your account**

| Artifact | Detail | Action for you |
|---|---|---|
| Test project | "ZZ Audit Test - safe to delete" (one slide, ~9 s) | Delete when convenient |
| Generated doodle | One AI element ("A simple watering can with a flower") saved to your Custom library | Delete if unwanted |
| Render | One 720p render attached to the test project | Removed with the project |
| AI credits | One single-image generation consumed credits; 958 credits remained afterward | None |

**Limitations**

- InMotion and AI Wizard flows were not executed (not licensed).
- Image and video upload was not executed; the upload dialog and its stated limits were recorded, but the post-upload conversion step was not seen.
- Font upload and soundtrack upload were not executed.
- The in-app tutorial library is video. Titles and descriptions were recorded; video content was not transcribed.
- The vendor support site is a ticket form with no public knowledge base, so no long-form documentation exists to cross-check against.
- The vendor's public page is internally inconsistent on pricing model (monthly and one-time), voice counts, and animation-type counts. Those claims are recorded as DOC and not relied on.

---

## 4. Platform Capability Inventory

Interface locations are given in brackets. "Proposed" notes preview the requirement; full requirements are in sections 5 and 6.

### 4.A Project Management

| Capability | Reference behavior | Evidence |
|---|---|---|
| Dashboard | Greeting, license badges, upgrade prompts, project grid. Each card: thumbnail, title, slide count, creation date, duration, aspect-ratio badge. [Dashboard] | OBS |
| Views | Grid and table. Table columns: thumbnail, name, creation date (sortable), slide count, duration. | OBS |
| Find | Text search; filter by project format. No folders, tags, or favorites found. | OBS |
| Card actions | Edit, Export, Rename, Duplicate, Resize and duplicate, Delete. [card menu] | OBS |
| Create | "New project" → Manual Mode or AI Wizard (add-on). | OBS |
| Formats | Presentation 16:9, Instagram Story 9:16, Instagram Post 4:5, Instagram Feed 5:4, Square 1:1. Chosen at creation. | OBS |
| Templates | Gallery with two tabs. Templates: Empty Project plus 14 styled templates (Halloween, Teaching, Business, Funky, Scribble, Stickman, Minimal Pastel, Tom, Paper Plane, Fun Doodle, Minimalist, Text Holders, Romantic, School). Sample Projects: 6 complete examples. | OBS |
| Rename | Inline in the editor breadcrumb, or from the card menu. | OBS |
| Save | Manual Save button. A save indicator also spins after edits, which suggests background saving. | OBS / INF |
| Recovery | No version history, restore, or trash found. Undo history is lost on page reload. | OBS |
| Slide limit | A "100 Slides/Project limit reached" message exists; Pro is advertised as unlimited slides. | OBS-DOM / DOC |
| Resize | "Resize and duplicate" creates a copy in another format with a new title. How objects are repositioned is not verified. | OBS-DOM / UNV |

**Limitations noted:** no folders or workspaces, no sharing or collaboration, no version history, format fixed per project.

### 4.B Canvas and Scene Editor

| Capability | Reference behavior | Evidence |
|---|---|---|
| Layout | Top bar (breadcrumb, Tutorials, Save, Export, notifications, profile). Left panel: Doodles, Text, Layers. Center: canvas and transport. Right panel: Properties, Project. Bottom: slide strip with time ruler and playhead. | OBS |
| Transport | Undo, redo, Snap Align toggle, previous slide, play/stop, next slide, zoom out, zoom percentage, zoom in, fullscreen. | OBS |
| Slides | Add (Blank Slide or From template), Duplicate, Delete. Reordering by drag is expected but was not exercised. | OBS / UNV |
| Selection | Click to select; bounding box with corner scale handles and a rotation handle. Multi-select produces a combined box that moves as one. | OBS |
| Floating toolbar | AI variations, Edit image, Duplicate, Delete, More. | OBS |
| Context menu | Bring forward, Send backward, Flip horizontal, Flip vertical, Edit Image, Duplicate on all slides, Copy (Ctrl+C), Paste (Ctrl+V), Duplicate, Delete. | OBS |
| Layers panel | One row per object: drag handle, visibility, lock, duplicate, delete. Background row with picker and "Apply to all slides". | OBS |
| Alignment | Snap Align only. No align or distribute commands, rulers, guides, or grid found. | OBS |
| Grouping | Not found. | OBS |
| Text | Content box with bold, italic, strikethrough, and left/center/right alignment. Font, size (px), letter spacing (0–99), line height (0–200), color, line weight (1–5), fill mode. | OBS |
| Fonts | 39 built-in fonts including Chinese, Japanese, Korean, Arabic, Hebrew, Hindi, Tamil, Thai, Kannada, and Russian faces. Custom font upload (Pro). | OBS |
| Backgrounds | No Background, Custom Color, BlackBoard 1–3, GreenBoard 1–2, Frame, MathPaper 1–2. Apply to one or all slides. AI backgrounds via generation. | OBS |
| Shortcuts | Copy and paste shown. No shortcut reference found. | OBS / UNV |

**Defects observed during testing** (useful as QA targets for the Studio):

- After a multi-selection, the Properties panel continued to show a previous object's properties until the page was reloaded.
- A new text object is placed at the top-left with the font's name as its content.
- The add-slide control and some menu items intermittently needed a second click.
- Reloading the editor cleared undo history.

### 4.C Illustration and Asset Tools

| Capability | Reference behavior | Evidence |
|---|---|---|
| Library tabs | Custom (your uploads and generations), Characters, Props. | OBS |
| Characters | 27 categories: 19 named recurring characters across age and style (for example a business man, a business woman, children, older adults), plus Professions, Leisure or Hobbies, Superheroes, Historical Figures, Sports, Misc, Stickman, Bonus Characters. Each appears in color and black-and-white variants. | OBS |
| Props | 18 categories: InMotion (animated, add-on), Nature & Animals, Home & Lifestyle, Business & Office, Shapes, Travel & Exploration, Food & Beverages, Technology & Science, Building & Construction, Entertainment & Celebration, Education & Literature, Kids & Fantasy, Sports & Recreation, Law Enforcement & Security, Music & Art, Religion & Spirituality, Smiley Faces, Math. | OBS |
| Search and filter | Search field per tab; category filter with its own search; premium items badged. | OBS |
| Custom library | Account-wide. Filter by All Projects, This Project, or any single project. | OBS |
| Upload | PNG, JPG, MP4, MOV, WMV, AVI, WEBM. Images up to 4000×4000 px. Videos up to 30 seconds. | OBS |
| Image-to-sketch | Photo-to-doodle conversion in black-and-white, color, and other styles. | DOC |
| Doodle Editor | Free Draw, Line Draw, Fill, Transparent Fill, Eraser; color with eyedropper; line width; Automatic Background Removal with tolerance; zoom, fit, pan, undo, redo; Cancel or Apply. | OBS |
| Object style | Line weight 1–10, line color, opacity 0.1–1.0, blur 0–15, Disable mask toggle. | OBS |
| Library size | 1,000+ elements standard; 3,000+ with Pro; 1,000+ color items with ColorSplash. | DOC |

### 4.D Generative AI

| Capability | Reference behavior | Evidence |
|---|---|---|
| Generate with AI | One dialog: asset type (Element or Background), engine (DoodleAI 1.0 or 2.0), style, prompt, Generate. | OBS |
| Element styles | Engine 2.0: 3D Pixar, Color Charcoal, Doodle, Color Caricature, Caricature, Color Cartoon, Cartoon, Realistic (color), Realistic (B&W), Mixed. Engine 1.0: Color Caricature, Caricature, Color Cartoon, Cartoon, Color Realistic, Realistic, Mixed. Filter: All, Black And White, Color. Color styles are add-on gated. | OBS |
| Background styles | Engine 2.0: 3D Pixar, Color Charcoal, Doodle, Color Doodle, Cartoon, Color Cartoon, Realistic, Mixed. | OBS |
| Variations | Toggle: 4 variations per prompt for elements, 3 for backgrounds, otherwise 1. | OBS |
| Prompt enhancer | While typing, a panel proposes three expanded prompts selectable by keyboard. | OBS |
| Job behavior | One element took about 20 seconds. The dialog can be minimized while generating. | OBS |
| Results | Each result offers Add and Edit. Add saves to the Custom library; it does not place the image on the canvas. | OBS |
| History | "Recently generated" list in the dialog. | OBS |
| Consistent characters | "Consistent Character Variations": reference image plus prompt yields new poses of the same character. | OBS (dialog); generation not run |
| Script to video | AI Wizard: four steps — Script (Idea to video or Script to video; title; 1,200-character script; Generate script; suggested ideas) → Review and edit (per-slide text; credits charged per slide) → Style and size (engine, style, format, template style) → AI Voiceover (toggle and voice) → Create project. | OBS-DOM |
| Credits | Balance in the profile menu and billing page. Top-ups offered as monthly packs, including an unlimited option. | OBS |
| Error recovery | Not observed. | UNV |

### 4.E Animation Engine

| Capability | Reference behavior | Evidence |
|---|---|---|
| Object animation types | None, Draw, Wipe, Slide, Fade, Pop In. One per object. | OBS |
| Object timing | Animation speed 0.5–30 s (0.1 s steps). End delay 0–99 s. No start offset. | OBS |
| Default durations | Library character 4.4 s; text 3 s. | OBS |
| Sequence | Objects animate one after another in layer order. | OBS |
| Text drawing | Draw animation supported; "Draw text right to left" toggle. | OBS |
| Hands | 25 options: male and female photographic hands, cartoon hands, chalk hands, seasonal hands, No Hand. Project-level setting. "Disable Erasing Hand" toggle. | OBS |
| Slide drawing speed | 0.5×, 1×, 2×, 3×, 4×, 5×. | OBS |
| Slide transitions | None, Fade, Wipe, Push left, Push right, Iris. Selecting a transition added 1.5 s to the test slide. No duration control found. | OBS |
| Exit effects | None found. An erasing hand exists, so some erase behavior exists; its trigger is not verified. | OBS / UNV |
| Easing, motion paths, keyframes | Not found. | OBS |
| Preview | Plays in the canvas with a moving playhead on the slide strip. | OBS |

### 4.F Timeline and Audio

| Capability | Reference behavior | Evidence |
|---|---|---|
| Timeline | Slide strip with a time ruler. No object tracks, no audio track, no waveform. | OBS |
| Voiceover | Per slide: Generate or Upload. | OBS |
| TTS | Script up to 400 characters per generation. Twelve voices in two engine generations (six each), each with a preview and a two-word character description. No language, speed, pitch, or emotion controls found. | OBS |
| TTS history | "Recently generated" list across projects, split into Manual and AI Wizard; copy text, preview, Add to slide. | OBS |
| Sync | "Sync slide with voice" toggle per slide. | OBS |
| Soundtrack | Project level: Upload Soundtrack or Select from Library. | OBS |
| Mixing | No volume, trim, fade, ducking, or sound-effect controls found. | UNV |
| Languages | "30+ languages" and multilingual voices. | DOC |

### 4.G Advanced Creation Features

| Capability | Reference behavior | Evidence |
|---|---|---|
| AI Wizard | See 4.D. Add-on. | OBS-DOM |
| InMotion | Upload video and mix with doodles; video ↔ sketch transitions; library of animated effects, arrows, signs, and motion presets. Add-on. | DOC (in-app offer); upload formats OBS |
| ColorSplash | Color AI styles, colored backgrounds, color and black-and-white layers, color library. Add-on (licensed on this account). | OBS |
| Higher-resolution export | 2K and 4K with Pro. | OBS |
| Priority AI queue | "Turbocharged AI speed & priority queue access" with Pro. | DOC |

### 4.H Rendering and Export

| Capability | Reference behavior | Evidence |
|---|---|---|
| Export dialog | One row per resolution — 720p, 1080p, 2K, 4K — each with Render, Play, Download. | OBS |
| Job model | Asynchronous cloud render. Notice states it may take minutes, the window can be closed, and an email is sent on completion. | OBS |
| Staleness | An "Outdated" label exists per resolution, shown when the project changed after a render. | OBS-DOM / INF |
| Speed | 9 s project at 720p completed in under 30 s. | OBS |
| Format and codec | Not shown in the interface. | UNV |
| Sharing | No share link or publish destination found. | OBS |
| Failure handling | Not observed. | UNV |

### 4.I Account and Platform Services

| Capability | Reference behavior | Evidence |
|---|---|---|
| Profile | First name, last name, email, profile picture, password change. | OBS |
| Entitlements | License badges: Basic, Pro, ColorSplash, AI Voices; upgrade offers for InMotion and AI Wizard. Gated items carry a badge and open an upgrade dialog. | OBS |
| Billing | Plan summary, credits remaining, buy credits, invoice history. | OBS |
| Credits | Metered AI usage with paid top-ups. | OBS |
| Notifications | In-app message list, used for product announcements and offers. Email on render completion. | OBS |
| Support | External ticket form with attachments. In-app tutorial library of 18 videos. | OBS |
| Teams | No organizations, seats, or roles found. | OBS |

---

## 5. Complete Feature-Parity Matrix

Priority: **P0** essential for a usable product · **P1** required for full parity · **P2** differentiating. Complexity: L, M, H. Evidence labels as defined above; "—" marks a new capability with no reference equivalent.

### 5.1 Project Management

| ID | Feature | Reference behavior | Ev. | Proposed behavior | Pri | Cx | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| PM-01 | Project dashboard | Grid and table of projects with thumbnail, slide count, date, duration, format | OBS | Same, plus last-edited date, render status, and owner | P0 | M | Auth, project store | Lists 500 projects in < 1.5 s; thumbnails reflect the latest save |
| PM-02 | Search and filter | Text search; format filter | OBS | Search by name and tag; filter by format, status, date | P0 | L | PM-01 | Results update within 300 ms of input |
| PM-03 | Create blank project | Manual mode → format → empty template | OBS | One dialog: name, format, optional brand kit | P0 | L | Project schema | New project opens in editor in < 3 s |
| PM-04 | Templates and samples | 14 templates, 6 sample projects | OBS | Original template set; user-saved templates | P1 | M | PM-03, asset library | Template instantiation preserves all object and timing data |
| PM-05 | Rename, duplicate, delete | Card menu and inline rename | OBS | Same; delete moves to a 30-day trash | P0 | L | PM-01 | Deleted project is restorable for 30 days |
| PM-06 | Autosave | Manual Save; background save indicated | OBS/INF | Continuous autosave with visible state; offline queue | P0 | M | Sync service | No edit older than 5 s is lost on tab close |
| PM-07 | Formats | Five fixed formats at creation | OBS | Same five as presets plus custom dimensions | P0 | L | Project schema | Canvas and export honor the format exactly |
| PM-08 | Resize and duplicate | Copy into another format | OBS-DOM | Superseded by MA-01; keep one-click "copy to format" | P1 | M | MA-01 | Copy opens with every object inside the safe area |
| PM-09 | Folders and tags | Not present | OBS | Folders, tags, favorites | P2 | L | PM-01 | Project can be moved between folders without reload |
| PM-10 | Version history | Not present | OBS | Named versions and automatic checkpoints; restore | P2 | M | PM-06 | Restoring a version reproduces identical render output |
| PM-11 | Workspaces and roles | Not present | OBS | Organizations with Owner, Editor, Viewer | P2 | M | Auth | A Viewer cannot modify or export |

### 5.2 Canvas and Scene Editor

| ID | Feature | Reference behavior | Ev. | Proposed behavior | Pri | Cx | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| CE-01 | Editor layout | Three panels plus slide strip | OBS | Original layout (section 8); resizable, collapsible panels | P0 | M | — | Layout persists per user |
| CE-02 | Scene management | Add blank or from template; duplicate; delete | OBS | Same plus drag reorder and multi-select | P0 | M | Project schema | Reorder updates timeline and autosaves |
| CE-03 | Select and transform | Move, scale, rotate; multi-select | OBS | Same plus numeric position, size, rotation; aspect lock | P0 | M | Canvas engine | Transform values round-trip exactly after reload |
| CE-04 | Layer panel | Reorder, show/hide, lock, duplicate, delete | OBS | Same plus rename and grouping | P0 | M | CE-03 | Layer order equals render z-order |
| CE-05 | Context menu | Order, flip, edit image, duplicate on all slides, copy, paste, duplicate, delete | OBS | Same plus group, align, copy style, copy animation | P0 | L | CE-03 | Every item has a keyboard equivalent |
| CE-06 | Undo and redo | Present; cleared on reload | OBS | 200-step history persisted for the session and across reloads | P0 | M | State model | Undo restores state exactly, including timing |
| CE-07 | Snapping | Snap Align toggle | OBS | Smart guides, safe-area guides, optional grid | P0 | M | CE-03 | Snap tolerance 6 px at 100% zoom |
| CE-08 | Align and distribute | Not present | OBS | Six align and two distribute commands | P1 | L | CE-03 | Applies to any multi-selection |
| CE-09 | Grouping | Not present | OBS | Group, ungroup, enter group | P1 | M | CE-04 | A group animates as one unit or member by member |
| CE-10 | Text objects | Font, size, spacing, line height, color, line weight, fill, B/I/S, alignment | OBS | Same plus text styles from the brand kit | P0 | M | Font service | Text renders identically in preview and export |
| CE-11 | Built-in fonts | 39 fonts with multilingual coverage | OBS | Openly licensed handwriting and display set with equivalent script coverage | P0 | L | Licensing | Every listed script renders without fallback glyphs |
| CE-12 | Custom fonts | Upload (Pro) | OBS | Upload TTF, OTF, WOFF2 per workspace | P1 | M | Font service | Uploaded font is available in editor and render worker |
| CE-13 | Backgrounds | None, color, boards, paper, frame; apply to all | OBS | Color, texture, image, AI background; per scene or project default | P0 | L | Asset library | Background fills the frame at every aspect ratio |
| CE-14 | Zoom, pan, fullscreen | Present | OBS | Same plus fit and 100% shortcuts | P0 | L | Canvas engine | Zoom 10–800% without visual artifacts |
| CE-15 | Keyboard shortcuts | Copy and paste only | OBS | Full set with in-app reference (section 8.4) | P1 | L | CE-05 | All commands reachable without a pointer |
| CE-16 | Duplicate on all slides | Present | OBS | "Pin to all scenes" with linked or independent copies | P1 | L | CE-02 | Editing a linked instance updates all |

### 5.3 Illustration and Asset Tools

| ID | Feature | Reference behavior | Ev. | Proposed behavior | Pri | Cx | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| AS-01 | Asset library | Characters (27 categories), Props (18 categories) | OBS | Original or licensed library with categories, tags, search | P0 | H | Licensing, content pipeline | Launch set ≥ 1,000 assets, each with a stroke plan |
| AS-02 | Search and filter | Search and category filter | OBS | Same plus style and color filters | P0 | L | AS-01 | Query returns in < 300 ms |
| AS-03 | User asset library | Account-wide Custom tab with project filter | OBS | Workspace library with folders and per-project filter | P0 | M | Storage | Asset reusable in any project |
| AS-04 | Image upload | PNG, JPG up to 4000×4000 | OBS | PNG, JPG, WebP, SVG up to 8000 px on the long edge | P0 | M | Storage, processing | Upload to usable asset in < 10 s for a 5 MB file |
| AS-05 | Image-to-sketch | Photo to doodle | DOC | Photo → line art → stroke plan, with style choice | P1 | H | AI-03, stroke pipeline | Output has an editable stroke plan |
| AS-06 | Image editor | Draw, line, fill, transparent fill, eraser, background removal | OBS | Same tools, non-destructive, plus crop | P1 | M | Canvas engine | Original is recoverable after edits |
| AS-07 | Background removal | Tolerance-based | OBS | Model-based removal with manual refine | P1 | M | AI-03 | Clean alpha edge on test set |
| AS-08 | Object style | Line weight, line color, opacity, blur, mask toggle | OBS | Same; line weight and color apply to true strokes | P0 | M | Stroke model | Changes apply without re-vectorizing |
| AS-09 | Flip | Horizontal, vertical | OBS | Same | P0 | L | CE-03 | Stroke order preserved after flip |
| AS-10 | Layer separation | Color and B&W layers (ColorSplash) | OBS/DOC | Automatic split into ink, fill, shading passes | P2 | H | Stroke pipeline | Each pass is independently animatable |
| AS-11 | Stroke path editing | Not present | — | Edit, reorder, merge, split stroke paths | P2 | H | Stroke model | Edits reflected in preview within 100 ms |
| AS-12 | Brand kit | Not present | — | Colors, fonts, logos, hand, voice, default styles | P2 | M | Workspace | Applying a kit restyles a project in one action |

### 5.4 Generative AI

| ID | Feature | Reference behavior | Ev. | Proposed behavior | Pri | Cx | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| AI-01 | Text-to-illustration | Element generation with style and engine choice | OBS | Same; output vectorized to a stroke plan | P0 | H | Provider layer, stroke pipeline | Result usable on canvas with draw animation in < 45 s (p90) |
| AI-02 | Text-to-background | Background generation, 8 styles | OBS | Same; fits the project format | P1 | M | AI-01 | Output matches project aspect ratio |
| AI-03 | Image processing | Sketch conversion, background removal | OBS/DOC | Shared processing service | P1 | H | Provider layer | See AS-05, AS-07 |
| AI-04 | Styles | 10 element styles across two engines; B&W and color | OBS | Original style set; workspace style lock | P0 | M | AI-01 | Same prompt and style give visually consistent output |
| AI-05 | Variations | 1, or 4 (elements) / 3 (backgrounds) | OBS | 1–4 selectable | P1 | L | AI-01 | Credits charged per image produced |
| AI-06 | Prompt assistance | Three enhanced prompt suggestions | OBS | Same, optional | P1 | L | LLM | Suggestions appear in < 2 s |
| AI-07 | Consistent characters | Reference image plus prompt | OBS | Persistent character profiles reusable across projects | P1 | H | AI-01 | Same character recognizable across 10 poses |
| AI-08 | Generation history | Recently generated list | OBS | Full history with prompt, style, seed, cost; regenerate | P1 | L | Job store | Any past result can be re-added or regenerated |
| AI-09 | Credits and job status | Credit balance; minimizable dialog | OBS | Credit ledger, live job status, cancel | P0 | M | Billing, job queue | Failed job refunds credits automatically |
| AI-10 | Script generation | Idea → script (1,200 characters) | OBS-DOM | Idea or brief → script with scene breakdown | P1 | M | LLM | Script editable before any media is generated |
| AI-11 | Script-to-video | Four-step wizard → full project | OBS-DOM | Storyboard-first automation with per-scene approval | P1 | H | AI-01, AU-02, TL-04 | Produces a fully editable project; no locked content |
| AI-12 | Error recovery | Not observed | UNV | Automatic retry, fallback provider, clear error text | P0 | M | Provider layer | Transient provider failure is invisible to the user |

### 5.5 Animation Engine

| ID | Feature | Reference behavior | Ev. | Proposed behavior | Pri | Cx | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| AN-01 | Draw-on animation | Hand-following reveal of raster art | OBS/INF | True stroke-by-stroke drawing from a stroke plan | P0 | H | Stroke model | Pen tip stays within 2 px of the active stroke end |
| AN-02 | Reveal effects | Wipe, Slide, Fade, Pop In, None | OBS | Same five plus scale and direction options | P0 | M | Engine | Each effect matches its spec at every frame |
| AN-03 | Drawing hands | 24 hands plus No Hand, project-level | OBS | Original hand set; per-project default, per-object override; custom upload | P0 | M | AN-01 | Hand anchor aligns to pen tip at any scale and rotation |
| AN-04 | Object duration and delay | Speed 0.5–30 s; end delay 0–99 s | OBS | Duration, start offset, end hold | P0 | M | Timeline | Values accurate to one frame |
| AN-05 | Sequence | Layer order | OBS | Explicit animation order independent of z-order | P0 | M | Timeline | Reordering animation does not change stacking |
| AN-06 | Overlap | Not present | OBS | Objects may animate simultaneously | P1 | M | Timeline | Two hands or hand-less overlap render correctly |
| AN-07 | Scene drawing speed | 0.5×–5× | OBS | Scene and project speed multipliers | P1 | L | AN-04 | Multiplier scales all object durations proportionally |
| AN-08 | Scene transitions | None, Fade, Wipe, Push left/right, Iris; fixed duration | OBS | Same set plus hand-erase; adjustable duration | P0 | M | Engine | Duration adjustable 0.2–3.0 s |
| AN-09 | Text drawing | Draw; right-to-left option | OBS | Glyph stroke-order drawing; RTL and vertical scripts | P0 | H | Font service, AN-01 | Glyphs draw in reading order for all supported scripts |
| AN-10 | Exit and erase | Erasing hand exists | OBS/UNV | Erase, fade out, slide out per object | P1 | M | AN-02 | Exit timing accurate to one frame |
| AN-11 | Easing | Not present | OBS | Presets and custom curve for non-draw effects | P1 | L | Engine | Curve evaluation matches reference values |
| AN-12 | Camera moves | Not present | — | Pan and zoom per scene | P2 | M | Engine | Camera path renders identically in preview and export |
| AN-13 | Separate ink, fill, shading passes | Not present | — | Pass-level timing | P2 | H | AS-10 | Passes animate in the configured order |
| AN-14 | Preview | In-canvas playback | OBS | Frame-accurate preview from any point, with audio | P0 | H | Engine | Preview frame N equals export frame N |

### 5.6 Timeline and Audio

| ID | Feature | Reference behavior | Ev. | Proposed behavior | Pri | Cx | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| TL-01 | Scene strip | Thumbnails with time ruler and playhead | OBS | Simple mode: scene strip | P0 | M | — | Scrubbing updates canvas within one frame |
| TL-02 | Object timeline | Not present | OBS | Pro mode: object tracks, audio tracks, waveform, markers | P1 | H | Engine | Drag edits snap to frames and markers |
| AU-01 | Voiceover upload | Per slide | OBS | Per scene or project-length; MP3, WAV, M4A | P0 | M | Storage | Audio plays in sync in preview and export |
| AU-02 | Text-to-speech | 12 voices; 400-character limit; preview | OBS | Voice catalog with language, speed, and style where the provider supports it; 5,000-character limit | P0 | M | Provider layer | Audio returned in < 15 s for 500 characters (p90) |
| AU-03 | Voice recording | Not found | UNV | In-browser recording with retake | P1 | M | Media APIs | Recording saved and placed in one action |
| AU-04 | TTS history | Recently generated list | OBS | History with reuse and regenerate | P1 | L | Job store | Past clips reusable in any project |
| TL-03 | Sync scene with voice | Toggle per slide | OBS | Fit scene to narration, or fit animation to narration | P0 | M | AU-01 | Scene length equals audio length ± 1 frame |
| TL-04 | Word-level sync | Not present | — | Pilot: tie a drawn object to one word on the single narration track so its first stroke starts within 100 ms. Wipe, fade, pop, and further languages stay later | P1 | H | Stored word timings | Object start lands within 100 ms of its cue word |
| AU-05 | Soundtrack | Upload or library; project level | OBS | Same; loop, trim, fade | P0 | M | Storage | Music spans the project with correct fades |
| AU-06 | Music library | Built-in tracks | OBS/DOC | Licensed library with mood and tempo filters | P1 | M | Licensing | Every track has a documented commercial license |
| AU-07 | Mixing | Not found | UNV | Per-track volume, trim, fade, auto-duck under voice | P1 | M | Audio engine | Ducking lowers music by a set amount during speech |
| AU-08 | Sound effects | Not found | UNV | Effect library and per-object pen sound | P2 | L | AU-07 | Effects align to object start |
| AU-09 | Multilingual | 30+ languages claimed | DOC | Per-language narration tracks and text variants | P1 | H | AU-02, AI-10 | One project exports in N languages without duplication |

### 5.7 Advanced Creation, Multi-Aspect, Rendering, Platform

| ID | Feature | Reference behavior | Ev. | Proposed behavior | Pri | Cx | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|---|---|---|
| AD-01 | Video import | Upload up to 30 s; mix with doodles | OBS/DOC | Video objects up to 5 min; trim | P1 | H | Storage, transcoding | Video plays in sync in preview and export |
| AD-02 | Video-to-sketch | Video ↔ sketch transitions | DOC | Frame-to-line-art transition in and out of live video | P1 | H | AD-01, AI-03 | Transition frame matches the source frame |
| AD-03 | Animated assets | Animated effects and motion presets library | DOC | Animated asset type (vector animation) with loop control | P1 | M | Engine | Loops without seams |
| AD-04 | Motion presets | Bounce, spark, burst | DOC | Emphasis presets applicable to any object | P1 | M | AN-11 | Preset timing editable |
| MA-01 | Multi-aspect composition | One format per project; copy to resize | OBS | One project, several formats, per-format layout overrides | P2 | H | Project schema | Editing content once updates all formats; overrides persist |
| RN-01 | Cloud render | Async job per resolution; email on completion | OBS | Same with live progress and in-app notification | P0 | H | Render service | 99% job success; progress updates every 2 s |
| RN-02 | Resolutions | 720p, 1080p, 2K, 4K | OBS | Same; 24, 30, 60 fps | P0 | M | RN-01 | Output dimensions and frame rate exact |
| RN-03 | Formats | Not shown | UNV | MP4 (H.264), WebM, MOV with alpha, GIF, PNG sequence | P1 | M | RN-01 | Files play in current major browsers and editors |
| RN-04 | Stale render flag | "Outdated" label | OBS-DOM | Render tied to a project version; stale state shown | P1 | L | PM-10 | Flag appears on any change after render |
| RN-05 | Preview render | Not found | UNV | Fast draft render with watermark-free low resolution | P1 | M | RN-01 | Draft available in < 0.5× real time |
| RN-06 | Batch render | One at a time per resolution | OBS | Queue formats, resolutions, and languages together | P2 | M | RN-01, MA-01 | N outputs from one request |
| RN-07 | Failure recovery | Not observed | UNV | Chunk-level retry; resume; clear error report | P0 | M | RN-01 | A failed chunk retries without restarting the job |
| RN-08 | Delivery | Download only | OBS | Download, share link, review link with comments | P1 | M | Storage | Share link revocable |
| RN-09 | Preflight QA | Not present | — | Checks for missing fonts, clipped objects, audio overrun, low-resolution assets | P2 | M | Engine | Blocking issues listed before render |
| PL-01 | Authentication | Email and password | OBS | Email, social sign-in, optional SSO | P0 | M | Auth provider | Session and password policy meet section 14 |
| PL-02 | Profile and settings | Name, email, picture, password | OBS | Same plus preferences and notification settings | P0 | L | PL-01 | Changes persist |
| PL-03 | Plans and entitlements | Base license plus add-ons | OBS | Tiered plans with feature flags | P0 | M | Billing | Gated features enforce server-side |
| PL-04 | Credits and usage | Credit balance, top-ups | OBS | Ledger with per-action cost and history | P0 | M | Billing | Ledger balances to zero drift |
| PL-05 | Billing | Plan summary, invoices | OBS | Self-service plan change, invoices, tax | P0 | M | Payment provider | Invoice generated for every charge |
| PL-06 | Notifications | In-app messages; render email | OBS | In-app and email for jobs, quota, and sharing | P1 | L | — | User can mute each category |
| PL-07 | Help | Ticket form; 18 tutorial videos | OBS | Searchable help, contextual tips, guided first project | P1 | M | — | First-project guide completes in < 10 min |

---

## 6. Detailed Functional Requirements

Requirements are grouped by subsystem. Each traces to matrix IDs.

### 6.1 Projects and Workspace (PM-01–PM-11)

- **FR-PM-1** A project belongs to exactly one workspace. A workspace has members with roles.
- **FR-PM-2** The dashboard shows name, thumbnail, formats, duration, scene count, last edited, and latest render status. It supports grid and list views, search, sort, filter, folders, and tags.
- **FR-PM-3** Autosave writes incremental changes within 5 seconds of an edit and shows one of three states: Saved, Saving, Offline (queued).
- **FR-PM-4** The system creates an automatic checkpoint every 10 minutes of active editing and before each render. Users can name, compare, and restore versions.
- **FR-PM-5** Deletion is soft for 30 days. Permanent deletion removes project data and unreferenced assets.
- **FR-PM-6** Duplicate creates an independent copy that references the same immutable assets.
- **FR-PM-7** Any project can be saved as a workspace template. Template instantiation copies structure, styles, and timing.

### 6.2 Canvas and Scenes (CE-01–CE-16)

- **FR-CE-1** The canvas works in project units independent of display zoom. All geometry is stored as floating-point values in a fixed logical resolution per format (for example 1920×1080 for 16:9).
- **FR-CE-2** Objects support move, scale (free and proportional), rotate, flip, opacity, lock, hide, and z-order.
- **FR-CE-3** Multi-select supports shared transforms, align, distribute, group, and bulk property edits. The inspector shows mixed values as "Mixed" and never shows stale values.
- **FR-CE-4** New text objects are placed at the canvas center with placeholder text selected for immediate typing.
- **FR-CE-5** Undo covers every mutation, including timing, audio placement, and AI insertions. History persists across reloads within a session window of 24 hours.
- **FR-CE-6** Scenes can be added, duplicated, deleted, reordered, and copied between projects.
- **FR-CE-7** Safe-area and title-safe overlays are available per format.

### 6.3 Assets (AS-01–AS-12)

- **FR-AS-1** Every drawable asset stores its source (SVG or raster), a **stroke plan** (ordered paths with pass type: ink, fill, shading), and metadata (tags, style, license, provenance).
- **FR-AS-2** Uploaded rasters and SVGs are processed into stroke plans automatically. Processing status is visible. The asset is usable with non-draw effects while processing completes.
- **FR-AS-3** The stroke editor lets a user reorder strokes, merge and split paths, change direction, assign passes, and set per-stroke speed weighting.
- **FR-AS-4** Image edits are stored as an operation list against the original. The original is never overwritten.
- **FR-AS-5** A brand kit defines palette, fonts, logos, default hand, default voice, default AI style, and text styles. A project references one kit.

### 6.4 Generative AI (AI-01–AI-12)

- **FR-AI-1** All AI calls go through a provider layer that records provider, model, parameters, seed, latency, and cost.
- **FR-AI-2** Generation is asynchronous. The user can keep editing. Job states: queued, running, succeeded, failed, cancelled.
- **FR-AI-3** A generated image is placed on the canvas when the user chooses "Add to scene" and saved to the library in the same action. (This removes the reference platform's two-step add.)
- **FR-AI-4** Credits are reserved at submission, committed on success, and released on failure or cancellation.
- **FR-AI-5** A character profile stores reference images, a text description, and style settings. Generations that reference a profile reuse them.
- **FR-AI-6** Script-to-video produces a storyboard — scene text, narration, proposed visuals — that the user approves or edits per scene before images and audio are generated. The result is a normal, fully editable project.
- **FR-AI-7** Prompts and outputs pass a content-safety check before storage.

### 6.5 Animation (AN-01–AN-14)

- **FR-AN-1** Each object has an ordered list of animation clips: one entrance, zero or more emphasis, zero or one exit. Each clip has type, start, duration, easing, and parameters.
- **FR-AN-2** Draw clips follow the stroke plan. Per-pass options: include, order, speed share, hand or no hand.
- **FR-AN-3** The hand is a sprite with a defined pen-tip anchor and rest position. It follows the active stroke end, lifts between strokes, and exits when the clip ends. Per-object override and "no hand" are supported.
- **FR-AN-4** Simple mode auto-sequences objects in animation order with no overlap. Pro mode exposes start times and allows overlap.
- **FR-AN-5** Scene transitions have type, duration, and direction. Hand-erase is a transition type.
- **FR-AN-6** The engine is a pure function: `frame = render(project, formatId, t)`. The same build runs in the editor and in render workers.

### 6.6 Timeline and Audio (TL-01–TL-04, AU-01–AU-09)

- **FR-TL-1** The timeline has two modes over the same data: scene strip (simple) and tracks (pro).
- **FR-TL-2** Track mode shows scene blocks, object clips, voice tracks, music track, effect track, markers, and a waveform. All edits snap to frames.
- **FR-AU-1** Audio clips support trim, fade in, fade out, gain, and loop (music).
- **FR-AU-2** TTS requests store text, voice, language, and settings. Where the provider returns word timings, they are stored with the clip.
- **FR-AU-3** "Fit to narration" has two behaviors: extend scene hold to match audio, or scale object durations to match audio. In the pilot, a drawn object can also be tied to one word of the single narration track (TL-04): the paced fit starts that object's first stroke within 100 ms of the word. Wipe, fade, pop, and further languages are not part of that tie.
- **FR-AU-4** Auto-duck reduces music gain while voice is present, with configurable depth and ramp.
- **FR-AU-5** A project can hold multiple narration languages. Each language has its own audio and optional text overrides; timing adapts per language.

### 6.7 Rendering and Delivery (RN-01–RN-09)

- **FR-RN-1** A render job is defined by project version, format, resolution, frame rate, codec, language, and range.
- **FR-RN-2** Jobs split into chunks rendered in parallel, then concatenated and muxed with the mixed audio.
- **FR-RN-3** Progress, estimated time remaining, and failures are reported in-app and by email.
- **FR-RN-4** Completed artifacts are stored against the project version and listed with size, duration, and checksum.
- **FR-RN-5** Preflight runs before every final render and reports blocking and advisory findings.
- **FR-RN-6** Share links are tokenized, revocable, and optionally password-protected.

### 6.8 Account and Platform (PL-01–PL-07)

- **FR-PL-1** Entitlements are evaluated server-side on every gated action.
- **FR-PL-2** The usage ledger records every credit movement with actor, action, and reference.
- **FR-PL-3** Users can export their projects and assets and delete their account and data.

---

## 7. End-to-End User Workflows

Each workflow lists the reference flow as audited and the proposed flow. Step counts are for the shortest successful path.

### W1 — Create a project from a blank canvas

| | Reference (OBS) | Proposed |
|---|---|---|
| Start | Dashboard | Dashboard |
| Steps | New project → choose Manual Mode → Next → choose format → select Empty Project → Next → editor | New project → name and format (one dialog) → editor |
| System response | Empty one-slide project named "untitled project" | Empty one-scene project, named, brand kit applied |
| Options | Format (5) | Format presets or custom; brand kit |
| Failure conditions | Not observed | Quota exceeded; offline (project is created locally and synced) |
| Improvement | — | Three fewer interactions; name captured up front |

### W2 — Create a project from a template

Reference (OBS): same wizard, pick a template or sample project. Proposed: template gallery with live preview and format switch; "Use" opens the editor. Failure: template references a font or asset the workspace lacks — substitute and report.

### W3 — Generate an illustration from a prompt

| | Reference (OBS) | Proposed |
|---|---|---|
| Steps | Generate with AI → type → style → prompt (optional enhancer) → Generate → wait (~20 s) → hover result → Add → close dialog → open Custom tab → click asset to place | AI panel (docked) → prompt and style → Generate → continue editing → result arrives in panel → Add to scene |
| Output | Raster image in Custom library | Vectorized asset with stroke plan, on canvas and in library |
| Failure conditions | Not observed | Provider failure (auto-retry, then fallback); safety block (clear message, no charge); insufficient credits (shown before submit) |
| Improvement | — | Non-blocking; one action to place; cost shown before generating |

### W4 — Convert an uploaded image into an animated sketch

Reference (OBS for upload limits; DOC for conversion): Upload → file → Next → conversion step (not observed) → asset in Custom → place → set animation. Proposed: drop a file on the canvas → asset appears immediately → stroke plan computed in the background → optional "Convert to line art" with style → review stroke order → done. Failure: unsupported type or oversize (rejected with the limit stated); low-contrast image yields a poor stroke plan (offer raster reveal fallback and manual stroke edit).

### W5 — Build a multi-scene animation

Reference (OBS): add slides one at a time (blank or from template); populate each; preview per project. Proposed: outline view to draft all scenes as text first; bulk-create scenes; populate; reorder by drag. Failure: slide cap on lower tiers (reference); in the Studio, limits are by total duration, stated in the plan.

### W6 — Customize objects and drawing behavior

Reference (OBS): select object → set animation type, speed, end delay → reorder layers to change draw order → set slide drawing speed. Proposed: select → Animate tab → choose entrance, duration, start → open stroke editor for order and passes → set hand override. Animation order is independent of stacking order. Failure: asset has no stroke plan (offer reveal fallback or generate plan).

### W7 — Add and synchronize narration

Reference (OBS): per slide → Generate voiceover → type up to 400 characters → pick voice → Generate → Add to slide → toggle Sync slide with voice. Proposed: paste the whole script once → the Studio splits it by scene → generate all narration in one job → "Fit to narration" per scene or project → refine cues on the waveform. Failure: TTS provider error (retry and fallback voice); narration longer than scene (preflight warning).

### W8 — Add music and transitions

Reference (OBS): Project tab → Soundtrack → upload or library; per slide → Transition type. Proposed: drop music on the music track → auto-duck on by default → set transitions per scene or "apply to all" with duration. Failure: unsupported audio type; music shorter than project (loop or fade option).

### W9 — Adapt to multiple aspect ratios

Reference (OBS-DOM): dashboard → Resize and duplicate → new title and format → a separate project to maintain. Proposed: add a format to the same project → automatic re-layout using anchors and safe areas → adjust per-format overrides only where needed → content and timing stay shared. Failure: object cannot fit (flagged in preflight for that format).

### W10 — Render and export

Reference (OBS): Export → Render at a resolution → notice → wait → Play or Download; email on completion. Proposed: Export → choose formats, resolutions, languages → preflight → queue → progress in the render panel → download or share link. Failure: chunk failure (auto-retry); font or asset missing on worker (blocked by preflight).

### W11 — Reopen and modify

Reference (OBS): open from dashboard; prior renders flagged outdated; no history. Proposed: open → see what changed since the last render → edit → restore any earlier version if needed.

### W12 — AI-assisted project generation

Reference (OBS-DOM): AI Wizard → idea or script (1,200 characters) → review slide text → style and format → voice → Create project. Proposed: brief or script (no fixed short limit) → storyboard with per-scene narration and visual proposal → approve or edit each scene → choose character profile, style, voice → generate → editable project with cues aligned to narration. Failure: partial generation failure (completed scenes kept; failed scenes retryable individually).

---

## 8. UX and Interface Architecture

The interface is original. It shares the functional outcomes of the reference platform, not its layout, visual design, or wording.

### 8.1 Navigation model

```
Sign in
 └─ Workspace home
     ├─ Projects (grid/list, folders, search)
     ├─ Templates
     ├─ Library (assets, characters, audio, fonts)
     ├─ Brand kits
     ├─ Renders (queue and history)
     └─ Settings (profile, workspace, members, plan and usage)
          
Project → Editor
     ├─ Outline (script and scene list)
     ├─ Compose (canvas)          ← default
     ├─ Animate (stroke editor and timeline focus)
     └─ Deliver (preflight, export, share)
```

### 8.2 Screen descriptions

| Screen | Purpose | Key elements |
|---|---|---|
| **Workspace home** | Find and start work | Left rail navigation; project grid with status chips; "New project" primary action; recent renders strip |
| **New project dialog** | Start quickly | Name, format presets, brand kit, start from blank / template / script |
| **Editor — Compose** | Lay out scenes | Left: tabbed dock (Assets, Text, AI, Uploads, Layers). Center: canvas with format switcher and zoom. Right: Inspector (Arrange, Style, Animate, Scene). Bottom: timeline (simple/pro toggle). Top: project name, save state, undo/redo, preview, Deliver |
| **Asset dock** | Find artwork | Search across library and workspace; category chips; style and color filters; drag to canvas |
| **AI dock** | Generate without leaving the canvas | Prompt, style, character profile, variations, cost preview; job list with status; history |
| **Inspector** | Edit the selection | Context-sensitive; never stale; numeric fields with scrubbing; "Mixed" for multi-select |
| **Scene navigator** | Move between scenes | Part of the timeline in simple mode; thumbnails, duration, transition chip, drag reorder |
| **Timeline — pro mode** | Precise timing | Tracks for scenes, objects, voice, music, effects; waveform; markers; frame snapping; zoom |
| **Stroke editor** | Control how artwork draws | Stroke list with thumbnails; drag reorder; pass tabs (ink, fill, shading); direction flip; scrub preview |
| **Audio panel** | Narration and music | Script-by-scene view; voice picker with preview; record; music browser; mix controls |
| **Preview** | Check the result | Full-frame playback from any point; format switcher; frame step |
| **Deliver** | Render and share | Preflight results; output matrix (format × resolution × language); queue with progress; artifact list; share links |
| **Settings** | Account and workspace | Profile, security, members and roles, plan, usage ledger, invoices, notification preferences |

### 8.3 Core navigation flows

1. Home → New project → Editor (Compose) → Preview → Deliver → Download.
2. Home → New project from script → Outline (storyboard approval) → Editor → Deliver.
3. Editor → select object → Inspector: Animate → Stroke editor → back to canvas.
4. Editor → add format → per-format adjust → Deliver (batch).

### 8.4 Keyboard controls (initial set)

| Action | Shortcut | Action | Shortcut |
|---|---|---|---|
| Undo / Redo | Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z | Play / Stop | Space |
| Copy / Paste / Duplicate | Ctrl/Cmd+C / V / D | Frame step | , and . |
| Delete | Delete | Previous / Next scene | PageUp / PageDown |
| Group / Ungroup | Ctrl/Cmd+G / Shift+Ctrl/Cmd+G | Zoom to fit / 100% | Shift+1 / Shift+0 |
| Bring forward / Send backward | Ctrl/Cmd+] / [ | Nudge 1 / 10 units | Arrows / Shift+Arrows |
| Select all | Ctrl/Cmd+A | Shortcut reference | ? |

### 8.5 Accessibility, responsiveness, feedback, errors

- **Accessibility.** Target WCAG 2.2 AA for all non-canvas interface. Full keyboard operation including canvas selection and transforms. Visible focus. Screen-reader labels for every control and an object list that mirrors the canvas. Contrast ≥ 4.5:1 for text. Reduced-motion preference respected in interface animation. Captions export (SRT, VTT) from narration text.
- **Responsive behavior.** Full editor at ≥ 1280 px width. At 1024–1279 px, docks collapse to icons. Below 1024 px, the product offers review, comment, script editing, and render management; canvas editing is disabled with a clear message.
- **Visual feedback.** Save state always visible. Every asynchronous job has a status chip and a place in the job list. Long operations show progress and can be cancelled.
- **Error handling.** Errors state what happened, what was preserved, and the next action. No silent failures. Destructive actions are undoable or confirmed.

---

## 9. Recommended Technical Architecture

All items in this section are recommendations. Library licenses named here must be re-verified at adoption (section 18).

### 9.1 System overview

```
Browser (editor)
  React app ── Scene Engine (shared TS package) ── WebGL/Canvas renderer
      │                 │
      │ HTTPS / WebSocket
      ▼
API service (TypeScript) ── PostgreSQL (projects, users, ledger, jobs)
      │                 ── Object storage + CDN (assets, audio, renders)
      │                 ── Redis (queues, cache, presence)
      ▼
Job orchestrator
  ├─ AI workers        → provider layer → image, LLM, TTS, vision providers
  ├─ Media workers     → vectorize, stroke-plan, background removal, transcode
  └─ Render workers    → headless browser + Scene Engine → frames → FFmpeg
```

### 9.2 Frontend

| Concern | Recommendation | Why | Tradeoff |
|---|---|---|---|
| Framework | React with TypeScript, built with Vite; a separate small Next.js or static site for marketing | Largest talent pool and ecosystem for editor-class apps; the editor is a client-side application and gains little from server rendering | Two build targets to maintain |
| Canvas rendering | PixiJS (WebGL/WebGPU) driven by the Studio's own scene graph | GPU compositing, masks, and filters needed for smooth playback of many stroked paths; runs headless for export | More engineering than an off-the-shelf canvas editor library |
| Selection and transform UI | Custom overlay layer in DOM/SVG above the canvas | Crisp handles at any zoom; accessible; decoupled from render engine | Must be kept in sync with scene coordinates |
| Alternative considered | Konva or Fabric.js | Faster to a basic editor | Canvas 2D performance and deterministic export are weaker; harder to share with a headless renderer |
| State | Zustand store over an immutable project document; Immer patches for undo/redo | Patches give exact, cheap history and feed autosave | Requires discipline: every mutation goes through commands |
| Autosave and sync | Patch stream to the API over WebSocket with HTTP fallback; IndexedDB write-ahead log for offline | No lost work; small payloads | Conflict policy needed (last-writer-wins per object in v1) |
| Future co-editing | Document model kept CRDT-compatible (Yjs) | Avoids a rewrite if real-time collaboration is added | Slight modeling constraints now |
| Timeline UI | Custom virtualized component | Existing timeline widgets do not cover object-plus-audio tracks with frame snapping | Significant build effort (in Stage 3) |
| Components and accessibility | Headless accessible primitives (Radix UI or React Aria) with an original design system | Accessibility behavior solved; visual design stays original | — |

### 9.3 Scene Engine (shared package)

A framework-free TypeScript package that owns the project schema, validation, timing resolution, and drawing. It exposes:

- `resolveTimeline(project, formatId, languageId)` → absolute start and end for every clip.
- `renderFrame(target, project, formatId, t)` → draws one frame.
- `mixPlan(project, languageId)` → audio clips with gains and fades for the audio pipeline.

The editor and the render workers import the same version, pinned per render job. This is the mechanism behind goal G2.

### 9.4 Backend

| Concern | Recommendation | Why | Tradeoff |
|---|---|---|---|
| API | TypeScript (NestJS or Fastify), REST for resources, WebSocket for patches and job events | One language across engine, client, and server; shared schema types | CPU-heavy work must stay in workers |
| Database | PostgreSQL; project document in JSONB with normalized tables for users, workspaces, assets, jobs, ledger | Transactions for the ledger; flexible document for the project | Large documents need patch-based writes |
| Object storage | S3-compatible storage with CDN and signed URLs | Standard, inexpensive, portable | Lifecycle rules required to control cost |
| Queue and orchestration | Redis-backed queue (BullMQ) in v1; move long multi-step flows to a workflow engine (Temporal) if script-to-video orchestration outgrows it | Simple to operate at the start | A later migration is possible for the wizard flow |
| Authentication | Managed identity provider (buy) | Security-critical, undifferentiated | Per-user cost; vendor dependency |
| Billing | Managed payments and subscription provider (buy); internal entitlement and ledger tables (build) | Tax, invoices, and payment methods are undifferentiated; credits are product logic | Webhook reliability must be engineered |
| Observability | OpenTelemetry traces, structured logs, metrics, error tracking; per-job cost attribution | Rendering and AI need cost and latency visibility | — |
| Deployment | Containers; managed Kubernetes or a container platform with autoscaling worker pools; infrastructure as code | Render and media workers scale independently | Operational overhead |

### 9.5 AI services

See section 11. All providers sit behind one internal interface.

### 9.6 Video rendering

See section 10.6. Headless Chromium runs the Scene Engine; frames are encoded by FFmpeg; audio is mixed separately and muxed.

---

## 10. Animation and Rendering Engine Design

### 10.1 Stroke model

Every drawable asset resolves to a **stroke plan**:

```
StrokePlan
  passes[]: { kind: ink | fill | shading, strokes[] }
  stroke:   { id, path (polyline or Bézier), widthProfile, color, lengthPx, weight }
```

- **Ink** strokes are centerline paths with a width profile, drawn by advancing along the path.
- **Fill** and **shading** are region shapes revealed by a scribble or sweep path clipped to the region.
- The source artwork is retained. Where vectorization is unreliable, the plan drives a **mask reveal** of the original raster along the same paths. This gives a faithful result for any image and matches the reference platform's visible behavior, while cleanly vectorized assets get true stroke rendering.

### 10.2 Stroke extraction pipeline (media worker)

1. **Normalize** — resize, denoise, separate alpha.
2. **Classify** — line art, flat color, or photographic.
3. **Separate passes** — threshold and color clustering split ink from fills and shading.
4. **Vectorize** — outline tracing for fills; skeletonization and centerline tracing for ink.
5. **Simplify** — path fitting to Béziers within a tolerance.
6. **Segment into objects** — connected components, optionally assisted by a segmentation model, so sub-objects can be ordered and timed.
7. **Order** — heuristic: outer contours before interior detail, top-left to bottom-right within groups, minimize pen travel; group by object.
8. **Validate** — coverage check: rendered plan versus source must exceed a similarity threshold; otherwise fall back to mask reveal and flag for review.

Candidate open-source components: an outline tracer (vtracer or potrace), a skeletonization library, and a segmentation model. Each must pass a license check; potrace is GPL-licensed, which affects how it may be deployed.

### 10.3 Text drawing

Fonts are outlines, not pen paths. Two methods are supported:

- **Single-line fonts and handwriting faces with authored stroke data** for the built-in set (best quality).
- **Automatic centerline extraction** from glyph outlines for uploaded fonts, with left-to-right, right-to-left, and vertical ordering by script. Complex scripts use a shaping engine (HarfBuzz) so ligatures and joining forms are correct before extraction.

### 10.4 Hand synchronization

The hand asset stores a pen-tip anchor, a rest pose, and a scale. At time `t` the engine computes the active stroke and arc-length position, places the pen tip there, and orients the hand at a fixed angle with slight damping. Between strokes the hand travels along a short lifted path. Fill passes use a scribble motion bounded to the region.

### 10.5 Timing and compositing

- Time is stored in integer **ticks** (1/600 s), which divide evenly into 24, 25, 30, 50, and 60 fps. No floating-point drift.
- Clip durations distribute across strokes by length × weight.
- Compositing order: background → objects by z-order (each: fills, shading, ink, effects) → hand → transition layer.
- Transitions operate on two rendered scene surfaces.
- Easing applies to non-draw effects and to camera moves.

### 10.6 Render pipeline

1. API freezes a project version and creates a render job.
2. Orchestrator splits the timeline into chunks at scene boundaries (target 10–20 s each).
3. Each render worker loads the pinned engine build in headless Chromium, steps `t` frame by frame, and pipes frames to an encoder.
4. An audio worker builds the mix from the engine's mix plan with FFmpeg (gain, fades, ducking, resampling to 48 kHz).
5. A finalizer concatenates video chunks, muxes audio, writes metadata, uploads the artifact, and records a checksum.

| Decision | Recommendation | Alternative | Reason |
|---|---|---|---|
| Frame source | Headless Chromium running the same engine | Native reimplementation (Skia or similar) | Guarantees preview/export parity; a native renderer is faster but risks divergence |
| Encoding | FFmpeg; H.264 MP4 default; VP9/WebM and ProRes 4444 or WebM-alpha for transparency | In-browser WebCodecs export | Server render is device-independent; WebCodecs is a useful later option for quick local drafts |
| Packaged framework | Build on the Studio's engine | Remotion | Remotion fits React-rendered video and carries its own commercial license terms; the Studio's stroke engine is canvas-based and custom |
| Parallelism | Chunk per scene group, N workers per job by plan tier | Single process | Linear speed-up; isolates failures |
| Determinism | Fixed fonts in the worker image, seeded randomness, no wall-clock time | — | Identical output on retry |

**Multi-aspect output.** Each format is a layout variant of the same scenes. Objects carry anchors and constraints (pin to edges, scale with frame, keep within safe area). A per-format override stores only differences. Render jobs take a format ID.

**Preview.** The editor plays the engine in real time and drops frames if needed while keeping audio as the clock. Frame-step mode renders exact frames.

---

## 11. AI Services and Media Processing

### 11.1 Provider layer

One internal interface per capability; each provider is an adapter.

```
ImageGen.generate({ prompt, style, refs?, size, n, seed }) → images[]
ImageEdit.removeBackground(image) → image
ImageEdit.toLineArt(image, style) → image
Vision.segment(image) → masks[]
LLM.complete({ task, input, schema }) → structured output
TTS.synthesize({ text, voice, language, options }) → audio + wordTimings?
STT.align({ audio, text }) → wordTimings
```

The layer handles routing by configuration, retries with backoff, fallback providers, timeouts, content-safety checks, and a cost record per call. Projects store **outputs and neutral parameters**, never provider-specific handles, which satisfies goal G5.

### 11.2 Capabilities

| Capability | Approach | Notes |
|---|---|---|
| Text-to-illustration | Hosted image model with style presets (prompt templates plus optional style reference or fine-tuned adapter); output passed to the stroke pipeline | Line-art styles vectorize best; color styles use pass separation |
| Style consistency | Workspace style lock: fixed preset, palette, and line weight normalization after vectorization | Normalizing stroke width in vector space gives consistency a raster pipeline cannot |
| Persistent characters | Character profile with reference images and description; generation uses reference-conditioned models | Quality depends on provider capability; validate in the Stage 4 spike |
| Backgrounds | Same service, composed to project format | Kept as a separate layer |
| Background removal | Segmentation/matting model | Self-host or API by volume |
| Image-to-sketch | Edge and line-art model, then stroke pipeline | — |
| Video-to-sketch | Per-frame line-art on a short window around the transition, temporal smoothing | Limit to transition windows to control cost |
| Script generation | LLM with a structured schema: scenes, narration, visual brief, on-screen text | Schema-validated output |
| Scene assembly | LLM proposes layout from a fixed set of layout templates; engine places assets | Template-constrained layouts are more reliable than free placement |
| Text-to-speech | Hosted TTS with word timings where available; otherwise forced alignment | Voice catalog normalized across providers |
| Multilingual | LLM translation of narration and on-screen text, per-language TTS, per-language timing | Text expansion handled by auto-fit |
| Prompt assistance | LLM rewrite, optional | Low cost |

### 11.3 Cost tracking and model replacement

Every call writes `provider, model, units, unitCost, total, workspaceId, jobId`. Credits charged to users are defined in a pricing table independent of provider cost, so providers can change without changing user-facing prices. A quarterly evaluation harness scores candidate models on a fixed prompt set for quality, vectorization success rate, latency, and cost.

---

## 12. Data Models and Storage Strategy

### 12.1 Entities and relationships

```
Organization 1─* Workspace 1─* Membership *─1 User
Workspace 1─* Project 1─* ProjectVersion
Project   1─* Scene 1─* SceneObject *─1 Asset
SceneObject 1─* AnimationClip
Project   1─* AudioClip *─1 Asset
Project   1─* Format (layout variants)        Project *─1 BrandKit
Workspace 1─* Asset 1─1 StrokePlan            Workspace 1─* CharacterProfile
Workspace 1─* Template                        Workspace 1─* AIJob
Project   1─* RenderJob 1─* ExportArtifact
Organization 1─1 Subscription *─1 Plan        Workspace 1─* UsageRecord
```

| Entity | Key fields |
|---|---|
| User | id, email, name, locale, authProviderId |
| Organization / Workspace | id, name, planId, settings |
| Project | id, workspaceId, name, schemaVersion, brandKitId, formats[], defaultFormat, fps, document (JSONB), currentVersionId |
| Scene | id, order, background, transitionIn, cameraClips[], notes |
| SceneObject (layer) | id, type (image, text, video, animated, group), assetId, transform, style, zIndex, animOrder, locked, hidden, perFormatOverrides |
| Asset | id, kind, sourceUri, strokePlanUri, width, height, license, provenance (upload, library, ai), tags |
| AnimationClip | id, role (entrance, emphasis, exit), type, startTicks, durationTicks, easing, params |
| TimelineEvent | Derived at resolve time from scenes, clips, and audio; markers are stored |
| AudioClip | id, track (voice, music, sfx), assetId, sceneId?, startTicks, trimIn, trimOut, gain, fadeIn, fadeOut, language, wordTimings? |
| AIJob | id, kind, input, status, provider, model, cost, creditsCharged, outputAssetIds, error |
| Template | id, scope (system, workspace), documentSnapshot, preview |
| RenderJob | id, projectVersionId, formatId, resolution, fps, codec, language, status, progress, chunks[], engineVersion |
| ExportArtifact | id, renderJobId, uri, bytes, durationMs, checksum, expiresAt |
| Plan / Subscription | planId, features, quotas; status, period, providerRef |
| UsageRecord | id, workspaceId, actorId, action, credits, costRef, timestamp |

### 12.2 Representative schemas

**Project**

```json
{
  "schemaVersion": 1,
  "id": "prj_01H...",
  "name": "Rain Barrel Explainer",
  "fps": 30,
  "ticksPerSecond": 600,
  "brandKitId": "bk_01H...",
  "formats": [
    { "id": "fmt_wide", "label": "16:9", "width": 1920, "height": 1080 },
    { "id": "fmt_tall", "label": "9:16", "width": 1080, "height": 1920 }
  ],
  "defaults": { "handId": "hand_marker_right", "voiceId": "voice_neutral_en_1", "drawSpeed": 1.0 },
  "languages": ["en"],
  "scenes": ["scn_01", "scn_02"],
  "audio": ["aud_music_01"],
  "markers": [{ "id": "mk_1", "ticks": 5400, "label": "CTA" }]
}
```

**Scene**

```json
{
  "id": "scn_01",
  "order": 0,
  "background": { "type": "color", "value": "#FFFFFF" },
  "transitionIn": { "type": "fade", "durationTicks": 300 },
  "timing": { "mode": "auto", "holdAfterTicks": 600, "fitToNarration": "extendHold" },
  "objects": ["obj_house", "obj_title"],
  "audio": ["aud_vo_scn01_en"],
  "notes": "Introduce the problem."
}
```

**Animation object**

```json
{
  "id": "obj_house",
  "type": "image",
  "assetId": "ast_house_01",
  "zIndex": 2,
  "animOrder": 1,
  "transform": { "x": 960, "y": 560, "scaleX": 1, "scaleY": 1, "rotation": 0, "anchor": "center" },
  "constraints": { "pin": ["bottom"], "keepInSafeArea": true },
  "style": { "lineColor": "#101820", "lineWeight": 1.0, "opacity": 1, "blur": 0 },
  "overrides": { "fmt_tall": { "transform": { "x": 540, "y": 1100, "scaleX": 0.8, "scaleY": 0.8 } } },
  "clips": [
    {
      "id": "clp_1", "role": "entrance", "type": "draw",
      "startTicks": 0, "durationTicks": 2640,
      "params": {
        "hand": "inherit",
        "passes": [
          { "kind": "ink", "share": 0.6 },
          { "kind": "fill", "share": 0.3 },
          { "kind": "shading", "share": 0.1 }
        ]
      }
    },
    { "id": "clp_2", "role": "exit", "type": "fade", "startTicks": 6000, "durationTicks": 300, "easing": "easeOut" }
  ],
  "cue": { "audioClipId": "aud_vo_scn01_en", "wordIndex": 4 }
}
```

**Render job**

```json
{
  "id": "rnd_01H...",
  "projectVersionId": "ver_01H...",
  "engineVersion": "1.4.2",
  "output": { "formatId": "fmt_wide", "width": 1920, "height": 1080, "fps": 30, "container": "mp4", "videoCodec": "h264", "audioCodec": "aac", "language": "en" },
  "range": { "startTicks": 0, "endTicks": 28800 },
  "status": "rendering",
  "progress": 0.42,
  "chunks": [
    { "index": 0, "startTicks": 0, "endTicks": 9600, "status": "done", "attempts": 1 },
    { "index": 1, "startTicks": 9600, "endTicks": 19200, "status": "rendering", "attempts": 1 },
    { "index": 2, "startTicks": 19200, "endTicks": 28800, "status": "queued", "attempts": 0 }
  ],
  "artifactId": null,
  "requestedBy": "usr_01H...",
  "createdAt": "2026-11-10T14:05:00Z"
}
```

### 12.3 Storage strategy

- **Project document** in PostgreSQL JSONB, written by patch; full snapshot per version. Schema carries a version number and forward migrations.
- **Assets** are immutable and content-addressed in object storage; projects reference IDs. Duplicates cost nothing.
- **Derived data** (thumbnails, stroke plans, waveforms, proxies) is regenerable and stored with lifecycle expiry.
- **Render artifacts** are retained per plan (for example 30–90 days) and then expire unless pinned.
- **Editable, versionable, provider-independent:** the document is plain JSON with a published schema; AI outputs are stored as ordinary assets with neutral provenance metadata.

---

## 13. Product Differentiation Opportunities

| Capability | Class | Value | Matrix ID |
|---|---|---|---|
| True object-by-object drawing sequences with explicit order | Improvement | Draw order no longer tied to stacking order | AN-05 |
| Editable stroke paths | **New** | The defining gap in the reference; enables correction of any AI or uploaded asset | AS-11, AN-01 |
| Automatic separation into objects, ink, fill, shading | **New** | Professional "outline first, then color" drawing without manual layers | AS-10, AN-13 |
| Consistent drawing style across scenes | Improvement | Style lock plus vector line-weight normalization | AI-04 |
| Persistent characters and visual identities | Improvement | Reusable profiles across projects, not per-image variations | AI-07 |
| Independent control of drawing, coloring, shading | **New** | Pass-level timing | AN-13 |
| Precise timeline synchronization | **New** | Object start times, overlap, word-level cues | TL-02, TL-04, AN-06 |
| Brand kits and reusable project styles | **New** | One-action restyle; client consistency | AS-12 |
| Multi-aspect composition preservation | **New** | One project, several formats; no duplicated projects to maintain | MA-01 |
| Batch rendering | **New** | Formats × resolutions × languages in one request | RN-06 |
| Output quality and artifact management | Improvement | Codec choice, alpha output, checksums, retention | RN-03, RN-04 |
| Recovery, revision history, production QA | **New** | Version restore, preflight, auto-retry | PM-10, RN-07, RN-09 |

**Essential (P0) versus enhancement.** The stroke model (AN-01) is treated as essential, not optional, because every differentiator above depends on it. Stroke editing, pass separation, pro timeline, multi-aspect, and batch rendering are P1–P2 and ship after the P0 editor is stable.

**Considered and not recommended for now:** real-time co-editing (high cost, low demand for this workflow), skeletal character animation (a different product), a public marketplace (moderation and licensing burden).

---

## 14. Nonfunctional Requirements

| Area | Requirement |
|---|---|
| Editor performance | 60 fps interaction with 200 objects in a scene; cold open of a 50-scene project in < 4 s on a mid-range laptop |
| Preview | Real-time playback at project fps for scenes up to 100 animated objects; audio is the master clock |
| Render throughput | 1080p30 final render at ≥ 1× real time per job with parallel chunks (target; confirm in spike) |
| Availability | 99.9% monthly for API and editor; render queue degrades gracefully |
| Durability | No acknowledged save is lost; daily database backups with point-in-time recovery; object storage versioning on source assets |
| Scalability | Stateless API; worker pools scale on queue depth; per-workspace concurrency limits |
| Security | TLS everywhere; encryption at rest; signed, expiring asset URLs; role-based access checks on every request; OWASP ASVS Level 2 as the baseline; dependency and container scanning; secrets in a managed vault |
| Tenant isolation | Every query scoped by workspace; automated cross-tenant access tests in CI |
| Privacy | Data export and deletion on request; configurable retention; no customer content used for model training without explicit opt-in; data-processing terms with each AI provider |
| Upload safety | Type and size validation, malware scan, decompression limits, sandboxed media processing |
| Browser support | Current and previous major versions of Chrome, Edge, Safari, Firefox on desktop |
| Accessibility | WCAG 2.2 AA for application chrome |
| Internationalization | UI strings externalized; Unicode text throughout; RTL layout support |
| Observability | Trace every job end to end; alert on queue latency, failure rate, and cost anomalies |
| Maintainability | Engine package ≥ 90% unit coverage; schema migrations tested against archived real projects |

---

## 15. Development Roadmap and Milestones

**Estimating assumptions.** Team: 2 frontend engineers, 1 graphics/engine engineer, 2 backend/platform engineers, 1 ML/media engineer from Stage 3, 1 product designer, 1 QA engineer, part-time product lead. Ranges are calendar months with that team and include testing. They exclude asset-library content production, legal review, and marketing. Stages overlap where noted; the totals in section 1 account for overlap.

**Sequencing change from the brief.** A minimal render path moves into Stage 3, ahead of AI, because preview/export parity is the main technical risk and should be proven before more content types are added. Stage 5 then covers audio and render scale-out.

### Stage 0 — Risk spikes (1–1.5 months)

- **Deliverables:** stroke-extraction prototype evaluated on 200 test images; headless render prototype producing a 60 s 1080p file from the prototype engine; decision record for each.
- **Exit criteria:** ≥ 80% of line-art test images pass the coverage check without manual correction; render parity verified by frame hash on 100 sampled frames; measured render speed recorded.
- **Risk:** vectorization quality below threshold → adopt mask-reveal as default and treat true strokes as progressive enhancement.

### Stage 1 — Technical Foundation (2–3 months)

- **Deliverables:** authentication, workspaces and roles, project CRUD, schema v1 and validation, object storage with signed URLs, autosave by patch, CI/CD, observability baseline, editor shell.
- **Dependencies:** managed identity provider selected; cloud account.
- **Milestones:** M1.1 sign-in and workspace; M1.2 project persists and reloads; M1.3 autosave and offline queue.
- **Risks:** schema churn → versioned schema and migration tests from day one.
- **Exit criteria:** create, edit name, reload, and restore a project; tenant isolation tests pass; p95 API latency < 200 ms.
- **Definition of done:** all Stage 1 stories accepted; security checklist passed; runbooks written.

### Stage 2 — Core Scene Editor (3–4 months)

- **Deliverables:** canvas with select/transform, layers, grouping, align, snapping, text, fonts, backgrounds, scenes, asset upload, asset library browser, inspector, undo/redo, shortcuts, templates.
- **Dependencies:** Stage 1; first asset set licensed or commissioned.
- **Milestones:** M2.1 single-scene composition; M2.2 multi-scene projects; M2.3 templates and library.
- **Risks:** inspector/selection state bugs (observed in the reference) → state derived from a single source with property-based tests.
- **Exit criteria:** build a 10-scene static project with 30 objects per scene; all CE and AS P0 acceptance criteria pass; 60 fps interaction target met.
- **Definition of done:** P0 matrix rows CE-*, AS-01–04, AS-08–09 accepted; accessibility audit of editor chrome passed.

### Stage 3 — Animation Engine and Minimal Render (4–5 months)

- **Deliverables:** Scene Engine v1, stroke pipeline in production, draw and reveal effects, hands, object timing, scene transitions, text drawing, simple timeline, frame-accurate preview, single-worker 1080p MP4 render.
- **Dependencies:** Stage 0 decisions; Stage 2 object model.
- **Milestones:** M3.1 draw animation in preview; M3.2 hands and text; M3.3 transitions; M3.4 first exported file.
- **Risks:** text stroke quality for uploaded fonts; performance with dense stroke plans → stroke simplification budgets and level-of-detail.
- **Exit criteria:** preview/export frame-hash parity on the regression suite; pen-tip error ≤ 2 px; all AN P0 rows pass.
- **Definition of done:** a silent whiteboard video can be created and exported end to end by a new user.

### Stage 4 — AI Integration (3–4 months, overlaps Stage 3 by ~1 month)

- **Deliverables:** provider layer, image generation with styles, background generation, background removal, image-to-sketch, prompt assistance, character profiles, generation history, credit ledger, script generation.
- **Dependencies:** provider contracts and data terms; stroke pipeline.
- **Milestones:** M4.1 generate-to-canvas; M4.2 credits and history; M4.3 characters; M4.4 script draft.
- **Risks:** provider cost or policy changes → at least two providers integrated per capability before launch.
- **Exit criteria:** p90 generate-to-drawable ≤ 45 s; failed jobs refund automatically; provider swap demonstrated by configuration.
- **Definition of done:** AI-01–AI-10, AI-12 accepted; cost dashboard live.

### Stage 5 — Audio and Rendering at Scale (3–4 months)

- **Deliverables:** voice upload and recording, TTS, soundtrack, mixing and ducking, fit-to-narration, word-level sync for drawn objects on one narration track, pro timeline with waveform, chunked parallel rendering, resolutions to 4K, additional formats, render queue UI, notifications, share links, stale-render flag.
- **Dependencies:** Stage 3 engine; TTS provider.
- **Milestones:** M5.1 narrated export; M5.2 pro timeline; M5.3 parallel render; M5.4 delivery.
- **Risks:** audio drift; render cost → tick-based timing and per-job cost metering.
- **Exit criteria:** drift ≤ 1 frame over 10 minutes; ≥ 99% render success in load test; all AU, TL, RN P0–P1 rows pass.
- **Definition of done:** a narrated, scored, multi-scene video exports reliably at every supported resolution.

### Stage 6 — Advanced Capabilities (4–6 months)

- **Deliverables:** script-to-video with storyboard approval, word-level sync for objects that are not drawn and for more than one narration language (drawn objects on one track are in the pilot), video import, video-to-sketch transitions, animated assets and motion presets, multilingual narration and text, multi-aspect composition, batch rendering, stroke editor, pass separation, brand kits, version history, preflight.
- **Dependencies:** Stages 3–5.
- **Milestones:** M6.1 script-to-video; M6.2 multi-aspect and batch; M6.3 stroke editor and passes; M6.4 video features; M6.5 multilingual.
- **Risks:** scope breadth → each milestone is independently releasable.
- **Exit criteria:** all remaining P1 rows pass; P2 rows pass or are explicitly deferred.
- **Definition of done:** full parity matrix signed off.

### Stage 7 — Production Readiness (2–3 months, partly continuous)

- **Deliverables:** performance tuning, security review and penetration test, accessibility audit, load and soak tests, backup and restore drill, billing go-live, help content, onboarding, staged rollout plan.
- **Exit criteria:** NFR table met; no open critical or high defects; restore drill within recovery targets.
- **Definition of done:** release checklist in section 20 complete.

**Indicative schedule**

| Milestone | Cumulative months |
|---|---|
| Spikes complete, architecture confirmed | 1–1.5 |
| P0 internal alpha (editor + draw animation + export) | 6–8 |
| Beta with AI and audio | 11–14 |
| Full parity plus differentiators, production ready | 16–22 |

---

## 16. QA Strategy and Acceptance Criteria

### 16.1 Test layers

| Layer | Scope | Tools (recommended) |
|---|---|---|
| Unit | Engine timing, schema validation, ledger math, layout constraints | Vitest |
| Property-based | Undo/redo invariants, patch application, timeline resolution | fast-check |
| Component | Inspector, timeline, dialogs | Testing Library |
| End-to-end | Core workflows W1–W12 | Playwright |
| Visual regression | Canvas output per frame; UI snapshots | Frame hashing; pixel diff with tolerance |
| Render regression | Golden projects rendered each build; compare frame hashes, duration, audio offset | Custom harness |
| Contract | Provider adapters against recorded fixtures | — |
| Load and soak | API, autosave, render queue | k6 |
| Security | Tenant isolation suite, dependency scans, annual penetration test | — |
| Accessibility | Automated checks plus manual keyboard and screen-reader passes | axe |

### 16.2 Coverage by area

| Area | What is tested |
|---|---|
| Functional | Every matrix row has at least one automated acceptance test |
| Canvas interaction | Transform math, snapping, multi-select, grouping, z-order, inspector never stale |
| Persistence and integrity | Autosave under network loss, concurrent tabs, schema migration of archived projects, version restore |
| Animation sequence | Clip order, overlap, stroke order, pass order, hand position error |
| Audio sync | Offset at start, middle, and end of long projects; language switching |
| Render accuracy | Preview/export parity, resolution, frame rate, codec conformance, chunk boundaries |
| AI failures and retries | Timeouts, provider errors, safety blocks, partial wizard failures, credit refunds |
| Compatibility | Browser matrix; common display scales; low-memory devices |
| Large projects | 100 scenes, 3,000 objects, 20 minutes; memory ceiling; open and save times |
| Accessibility | Keyboard-only completion of W1, W3, W7, W10 |
| Security and isolation | Cross-workspace access attempts for every endpoint; signed URL expiry; upload sandboxing |
| Regression | Golden project suite on every merge to main |

### 16.3 Key acceptance criteria

**Autosave**
- Given an open project with unsaved edits, when the browser tab closes unexpectedly, then on reopening every edit made more than 5 seconds before the close is present.

**Inspector state**
- Given two selected objects of different types, when the selection changes to a single text object, then the inspector shows that text object's properties within 100 ms and no property from the prior selection.

**Draw animation**
- Given an image asset with a stroke plan and a draw clip of 4.0 s, when the scene plays, then the first stroke begins at the clip start, the last stroke ends at 4.0 s ± 1 frame, and the pen tip is within 2 px of the active stroke end on every sampled frame.

**Animation order**
- Given three objects with animation order A, B, C and z-order C, B, A, when the scene plays in simple mode, then they animate in order A, B, C and stack with A on top.

**Preview parity**
- Given any golden project, when frame N is captured from the editor preview and from the exported file at the same resolution, then the two frames match within the defined tolerance.

**Narration sync**
- Given a scene with a 12.4 s narration clip and "fit to narration: extend hold", when timing is resolved, then the scene duration is 12.4 s ± 1 frame plus its transition.

**AI generation failure**
- Given a submitted generation with credits reserved, when the provider fails after all retries, then the job shows Failed with a readable reason, reserved credits are released, and the ledger records both entries.

**Render retry**
- Given a render job of five chunks, when one chunk's worker terminates, then only that chunk is retried and the final artifact is identical to a run with no failure.

**Multi-aspect**
- Given a project with 16:9 and 9:16 formats, when the narration text of scene 2 is edited, then both formats reflect the change and existing per-format layout overrides are unchanged.

**Tenant isolation**
- Given a user in workspace A, when they request any resource ID belonging to workspace B, then the response is "not found" and the attempt is logged.

**Accessibility**
- Given a keyboard-only user, when they complete workflow W1 through W10's export step, then no step requires a pointer.

### 16.4 Definition of done by stage

Stated per stage in section 15. In addition, every stage requires: acceptance tests automated and green; no open critical or high defects; documentation and runbooks updated; performance budgets met; accessibility checks passed for new UI.

---

## 17. Infrastructure and Operating Cost Considerations

No vendor prices are quoted here. Obtain current quotes and substitute them into the model. All figures below are **formulas and planning assumptions**, not measurements, except where marked.

### 17.1 Cost drivers

| Driver | Unit | Formula |
|---|---|---|
| Image generation | per image | `images × price_per_image` |
| Vectorization and stroke planning | per asset | `cpu_seconds × price_per_cpu_second` (plus GPU if a model is used) |
| LLM (script, prompts, translation) | per token | `(tokens_in × p_in) + (tokens_out × p_out)` |
| Text-to-speech | per character | `characters × price_per_character` |
| Rendering | per output minute | `output_minutes × (1 / render_speed) × workers × price_per_vCPU_minute × vCPUs_per_worker` |
| Storage | per GB-month | `GB_stored × price_per_GB_month` |
| Delivery | per GB | `GB_downloaded × egress_price_per_GB` |
| Baseline platform | per month | API, database, cache, monitoring, identity, payments fees |

### 17.2 Planning assumptions to validate

| Assumption | Planning value | Basis |
|---|---|---|
| Images generated per finished video | 15–40 | Multi-scene explainers with regenerations |
| Narration per finished video | 800–2,000 characters | 1–2 minute explainers |
| Render speed, 1080p30, per worker | 0.5–2× real time | To be measured in Stage 0 |
| Reference point | 9 s at 720p rendered in < 30 s on the reference platform | OBS; includes queue time |
| Rendered output per video | 2–4 final renders plus drafts | Revisions and formats |
| Stored data per project | 50–500 MB including renders | Depends on retention |
| 4K render cost versus 1080p | roughly 4× pixels; expect 3–5× compute | Proportional estimate |

### 17.3 Cost controls

- Credits priced above blended provider cost with a margin target; cost per action visible internally.
- Draft renders at low resolution; final renders on demand.
- Render artifact expiry; content-addressed assets; proxy media for editing.
- Cache generations by prompt, style, and seed.
- Spot or preemptible capacity for render and media workers (jobs are chunked and retryable).
- Per-workspace concurrency and monthly quotas by plan.

### 17.4 Expected infrastructure

Containers for API and workers; managed PostgreSQL with replicas; Redis; object storage and CDN; CPU-heavy render pool (GPU optional, measure first); small GPU pool or API usage for media models; observability stack. Start in one region; add a second for disaster recovery before general availability.

---

## 18. Risks, Dependencies, and Mitigation Strategies

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | Stroke extraction quality is inconsistent on AI and photographic images | High | High | Stage 0 spike; mask-reveal fallback; stroke editor; curated styles that vectorize well |
| R2 | Preview and export diverge | Medium | High | Single shared engine; pinned versions; frame-hash regression suite |
| R3 | Render cost or speed misses targets | Medium | High | Measure early; chunked parallelism; draft tier; evaluate native encoder path later |
| R4 | AI provider price, policy, or availability changes | High | Medium | Provider layer; two providers per capability; neutral project format |
| R5 | Character and style consistency below expectation | Medium | Medium | Reference-conditioned generation; vector normalization; set expectations in UI |
| R6 | Text stroke order for complex scripts | Medium | Medium | Authored stroke data for built-in fonts; shaping engine; per-script test sets |
| R7 | Editor performance on large projects | Medium | Medium | Virtualization; level-of-detail; performance budgets in CI |
| R8 | Scope breadth delays first release | High | Medium | P0 alpha defined; each Stage 6 milestone releasable alone |
| R9 | Intellectual property — similarity to the reference product | Low | High | Original UI, wording, assets, and code; no reference assets or names reused; legal review before launch |
| R10 | Asset and font licensing gaps | Medium | High | License register; only openly licensed or commissioned assets; per-asset license metadata |
| R11 | Rights and safety of AI outputs | Medium | Medium | Provider terms review; content-safety filter; clear user terms; provenance metadata |
| R12 | Codec and library licensing (H.264/AAC patent pools; GPL components such as potrace or GPL FFmpeg builds) | Medium | Medium | Legal review; LGPL FFmpeg build; isolate or replace GPL tools |
| R13 | Privacy and data protection (uploads, voice recordings, user data) | Medium | High | Data-processing agreements; retention controls; deletion tooling; regional storage option |
| R14 | Third-party dependency outage (identity, payments, storage) | Low | High | Graceful degradation; status monitoring; documented failover |

**Build versus buy**

| Component | Decision | Reason |
|---|---|---|
| Scene Engine, stroke pipeline, timeline, editor | Build | Core differentiation |
| Identity, payments, email, error tracking | Buy | Undifferentiated; security-sensitive |
| Image, speech, and language models | Buy via API first | Fast-moving field; revisit self-hosting at volume |
| Background removal, vectorization | Build on open-source components | Cost at volume; control over quality |
| Asset library | Commission and license | Must be original or properly licensed |
| Music library | License | Rights clarity |

**Technical bottlenecks to watch:** stroke-plan computation time for large images; canvas memory with many high-resolution assets; render queue latency at peak; database write volume from autosave patches.

---

## 19. Open Questions and Unverified Capabilities

### 19.1 Reference capabilities needing verification

| # | Item | Status | How to verify |
|---|---|---|---|
| U1 | AI Wizard end-to-end behavior, output quality, credit cost per slide | OBS-DOM only | License the add-on or review a recorded session |
| U2 | InMotion: video import behavior, video ↔ sketch transition controls, animated asset behavior | DOC only | License the add-on |
| U3 | Post-upload flow for images (conversion options, sketch styles) | Not executed | Upload one original test image |
| U4 | Export container, codec, bitrate, frame rate | Not shown | Download the test render and inspect the file |
| U5 | Slide reorder by drag; maximum slides on this account | Not exercised | Test in the audit project |
| U6 | How "Resize and duplicate" repositions objects | Not executed | Run on the audit project |
| U7 | Text Fill modes beyond "Default" | Not enumerated | Open the Fill control |
| U8 | Erase behavior and "Disable Erasing Hand" trigger | Not observed | Test a scene with an exit or object replacement |
| U9 | Soundtrack library size, audio formats, any volume or trim controls after upload | Not executed | Add a soundtrack to the audit project |
| U10 | TTS language coverage and whether language is inferred from text | DOC claim only | Generate one non-English clip |
| U11 | Behavior on AI or render failure; credit refunds | Not observed | Cannot be forced safely; ask vendor support |
| U12 | Exact credit cost per generation type | Balance seen only after the test | Record balance before and after one more generation |
| U13 | Unlabeled toggle beside the library Filter control | Function unknown | Toggle and observe |
| U14 | Whether background saving is true autosave | INF | Edit, wait, close without saving, reopen |

Items U3–U10 and U12–U14 can be closed in about one hour in your account using the existing audit project.

### 19.2 Decisions required from you

1. **Market and scope.** Internal studio tool, commercial SaaS, or both? This changes billing, multi-tenancy depth, and support scope.
2. **Launch tier.** Ship the P0 alpha to a closed group, or hold for the narrated beta?
3. **Asset library.** Commission an original library, license one, or launch AI-first with a small curated set?
4. **Pricing model.** Subscription with credits, or usage-based? The architecture supports either.
5. **Compliance targets.** Any requirement for regional data residency or formal certifications at launch?
6. **Team.** Build with an in-house team, contract team, or hybrid? Estimates assume a dedicated team.
7. **Product name and brand.**
8. **Collaboration.** Is review-and-comment enough, or is live co-editing a requirement?

---

## 20. Final Recommendations and Implementation Readiness Checklist

### Recommendations

1. **Adopt the stroke model as the core architectural commitment.** It is the one capability the reference platform does not have, and every professional differentiator depends on it.
2. **Run the two Stage 0 spikes before funding the full build.** They convert the two largest unknowns — vectorization quality and render economics — into measured numbers within six weeks.
3. **Keep one engine for preview and export.** Do not accept a second renderer for speed until parity tooling is mature.
4. **Ship simple mode and pro mode over the same data.** Newcomers get the reference platform's ease; professionals get the timeline.
5. **Buy undifferentiated services; build the engine, pipeline, and editor.**
6. **Keep every AI provider behind the provider layer and keep the project format neutral.**
7. **Close the verification items in 19.1** so the parity matrix has no UNV rows before Stage 6 planning.
8. **Commission legal review early** for originality, asset and font licensing, codec licensing, and AI output terms.

### Implementation readiness checklist

| # | Item | Status |
|---|---|---|
| 1 | Reference platform audited; evidence classified | Complete |
| 2 | Capability inventory covers all accessible areas | Complete |
| 3 | Access gaps documented (InMotion, AI Wizard, uploads) | Complete |
| 4 | Every reference feature mapped to a requirement | Complete |
| 5 | Workflows W1–W12 mapped | Complete |
| 6 | Architecture supports the full target feature set | Complete (pending spike confirmation) |
| 7 | Stages have deliverables, exit criteria, and definitions of done | Complete |
| 8 | Unverified items closed (19.1) | **Open** |
| 9 | Product decisions made (19.2) | **Open** |
| 10 | Stage 0 spikes approved and staffed | **Open** |
| 11 | Provider shortlist and data terms reviewed | **Open** |
| 12 | Asset, font, and music licensing plan approved | **Open** |
| 13 | Legal review scheduled | **Open** |
| 14 | Team and budget confirmed | **Open** |
| 15 | Epics created from matrix IDs in the project tracker | **Open** — ready to generate on approval |

**Next step:** review this document, answer the decisions in 19.2, and approve Stage 0. On approval, the matrix converts directly into epics (one per ID prefix: PM, CE, AS, AI, AN, TL, AU, AD, MA, RN, PL) with stories drawn from the acceptance criteria.

---

### Appendix A — Sources

- InstaDoodle application, authenticated session, 10 November 2026: dashboard, editor, AI dialogs, voiceover dialog, export dialog, tutorial index, settings, billing (instadoodle.app).
- InstaDoodle public marketing page (https://instadoodle.com/), retrieved 10 November 2026.
- InstaDoodle support portal (https://help.instadoodle.com/) — ticket form only; no knowledge base.

### Appendix B — In-app tutorial index (titles as shown, OBS)

Character Consistency · Getting started · InMotion Masterclass · Exploring Custom Backgrounds · Convert your photos into doodles · AI Wizard in Full Color & Realism · Create colorful doodle videos · Mastering the Image Editor · Generating AI Voiceovers · Animation Types · AI Wizard Overview · Generate Same Character using AI · Slide Transitions · Uploading Fonts · Syncing Voiceovers with Slides · Using Project Templates · Generating images using AI · Working with Layers
