# T44 · Audit the recorded evidence under alternative display settings

Status: complete

Owns: scripts/qa/trace-accessibility.mjs; targeted style and semantics fixes only for findings. Coordinate shared paths with lead.

Depends on: T39, T40

## Goal

Determine whether the plotted evidence, numeric equivalent, focus and paper overlays remain distinguishable when visitors change display settings.

## Approach

Test real browser rendered traces in forced colors, dark/light overrides, keyboard zoom, reduced motion and focused or pinned comparisons. Evaluate meaningful non-text contrast and distinguishability against the actual background. Audit accessible values and labels, only fix concrete defects.

## Acceptance

Document before/after verified defects, cross-engine limits and a reproducible keyboard route at narrow display size. Full app checks still pass.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Compared exposed glyph pixels with the identical glyph hidden under light/dark and normal/forced settings in Chromium, Firefox and WebKit. Paired system colors and line patterns restored contrast: Firefox independent band p90 7.46:1, WebKit threshold p90 18.58:1. Controls and B readback wrap at 320 px with 200% root size. A separate keyboard route reached the paper, zoom, probe and focus return. Engines emulate display preferences; hardware AT and custom Windows themes remain untested.
