# 29 · A complete reading of the edition

Status — implemented and verified

Owns — final cross-plate integration within the reader and accessibility proofs, tools/edition-proof.mjs, references/edition/READING.md and this plan.

## Goal
Make every finished plate findable and check interactions that cross instrument boundaries. Preserve the reader’s state after tours and make a failed optional panel survivable.

## Approach
Extend the contents and test them at wide and narrow widths. Start the guided observations from deliberately unexpected settings. Compare the shared date, active panel, selected world and keyboard focus after moving between the nested charts, cabinet and printing room. Repeat the automatic accessibility audit for new instruments and supplement it with genuine keyboard actions, reduced motion, slow loads and offline checks.

## Acceptance
Visit the complete contents. Show that guided presets work even after prior use, all full-screen/nested sheets have an exit, file actions are initiated only by the reader, and no page escapes the static site during ordinary use. Document automated and human-test limits.

## Progress
The guide opens the complete edition, including globe, retrogradations, rings, private notebook and source tables. Three-browser visitor journeys preserve the world and date across the full date span and require no external origin. The keyboard/scroll fixes were checked on the scale-walk reel as well as nested dialog exits. Details and the scope of the accessibility claims are in references/edition/READING.md.

## Decision log
Keep explanations beside their working controls. A visitor can ignore every optional instrument and still use the original two-page orrery.
