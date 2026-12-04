# T80 · Return to a printed night by typing its code

Status: complete

Owns: src/roster/code-entry.js, src/roster/roster.js, src/roster/roster.css, bounded showShelf wiring in src/main.js, scripts/qa/printed-code.mjs and README usage note

Depends on: T61, T70, T73, T77

## Goal

Give readers of a printed worksheet or saved handover a route back to the matching desk on another device. The paper carries a public night code but the logbook previously accepted only a link, shared receipt after dawn or private shift file.

## Approach

Put a compact code entry in the existing logbook. Reuse the established edition parser and normal shelf selection. Preserve the current desk, restore local progress for an existing code and give actionable feedback on an invalid transcription.

## Acceptance

Use actual paper-issued codes, lowercase, paste whitespace, all five editions with the same seed, invalid inputs that cannot name a night, keyboard submission at 320px, and a generic reopen. Check an already-signed night retains its local note and an independent desk sees a fresh shift.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The current station issued an actual blank worksheet after five signatures. A separate 320px Chromium browser entered its J- code by keyboard and opened the identical first event with zero signatures. The receiver signed a private note, visited each of the four other editions with the same numeric seed and returned by code. A generic reload and signed review retained the receiver’s note and decision. Five invalid or out-of-range transcriptions left the desk in place and returned focus to the field. Source checks, the production build, desktop/touch shifts and the earlier share/shelf browser program passed.
