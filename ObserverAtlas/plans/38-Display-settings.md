# 38 · Reading with adapted display settings

Status — implemented and verified

Owns — the forced-colour rule for cabinet study plates in src/cabinet/style.css, tools/display-proof.mjs, references/display/ and this plan. Depends on the integrated wheel, viewing rule, star chart, cabinet and clock.

## Goal

Inspect what remains readable when a visitor uses system colours, a reflowed reading width or reduced motion. Follow the main Mars observation with keyboard controls under those conditions. Exercise light and dark simulated high-contrast palettes where the desktop engine supports them. Describe the difference between browser emulation and physical operating-system use.

## Checks

Read the opening leaf, the shared date, the target, the apparent direction and the pinned bearing from the accessibility tree. Verify that a low viewport height allows a focused control to be revealed. Photograph the wheel, track and cabinet in system colours and inspect the printed marks. Preserve the user's colour preference for controls and keep necessary scientific lines distinct.

## Result

Both simulated palettes passed the control and tree checks. Inspecting the captures exposed dark engraved text on black in the cabinet. Restoring the plate’s opaque paper and keeping control icons in system colours resolved it. [Reproduce the check](../references/display/README.md)
