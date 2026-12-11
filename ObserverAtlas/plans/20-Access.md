# 20 · Access to the plates

Status — verified for the 16 screens in the access proof

Owns — src/access/, tests/access/, tools/access-proof.mjs and this plan. The lead integrates semantic fixes in owning plates and installs any development-only audit dependency.

## Goal
Make the book usable with a keyboard, magnification, high contrast or reduced motion, and a screen reader. Give interactions a textual equivalent and verify the production build at small widths and with genuine browser keyboard actions.

## Approach
Audit the opening spread and every drawer with axe-core. Fix actionable violations and check manually for focus loss, obscured content, overflow and unwanted animation. Use headings and native controls to explain both the art and the measured result. Keep the visual language of the printed edition.

## Acceptance
Report engine, viewport, scope and remaining limits. Automatic checks cannot validate a human screen-reader experience.

## Progress
Chromium axe-core 4.14.1 reported no violations in the selected WCAG 2/2.1/2.2 A and AA rule tags on the 16 named surfaces, at 1366 and 320 CSS pixels. This does not establish conformance. Three-engine keyboard tests verified skip navigation, names and focus restoration in nested dialogs, a visible close control after scrolling a short window, and native date entry in the eyepiece. Chromium also exercised forced colours. No human screen-reader or hardware touch evaluation was performed.

## Decision log
Fix the semantics in the owning component whenever possible. A global stylesheet may handle genuinely shared media preferences.
