# 0036. File the Animation Studio design system as its own baseline

Status: accepted

Date: 2026-11-13

PRD sections affected: none. The PRD is unchanged. Sections 8 and 15 still describe the screens and the stage sequence. This record only files the visual baseline those sections do not specify.

## Context

Animation Studio needs a brand baseline that lives in the repository: palette, type, logo rules, and static layouts for Workspace home, Compose, Animate, and Deliver. Those materials existed as a private style sheet and were only partly reflected on the local studio page. The product also sits beside the G.Holmes Designs system, which is a separate visual system and must not be reused here by assumption.

## Decision

1. **The design baseline is `docs/design/`.** The brand book, `tokens.json`, the logo SVGs, and the four 1440×900 comps are the versioned source. Readers do not need a private file to use them.
2. **The system is independent of the G.Holmes Designs system.** Animation Studio colors, type, and logo rules are not that system’s tokens, and that system’s colors, type, and logo are not substituted here.
3. **The PRD is unchanged.** Section 8 remains the screen and navigation description. Section 15 remains the stage sequence. This record does not move a stage, add a feature, or edit the PRD.
4. **Application code does not consume the tokens yet.** `studio/studio.css`, `studio/studio.js`, and `studio/index.html` stay as they are. Spacing, radius, shadow, reversed logo files, and one-color logo files stay unsigned and out of `tokens.json`.

## Consequences

- Later UI work cites `docs/design/` instead of a private style sheet.
- A change to signed-off color, type, or logo rules needs a new decision record. Provisional radius, spacing, and line heights can be signed off the same way.
- Wiring the tokens into the studio page, and building Compose, the AI dock, 4K, other formats, or multi-aspect output, are separate cards.
