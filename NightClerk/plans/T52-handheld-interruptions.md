# T52 · Return to an interrupted phone desk

Status: complete

Owns: scripts/qa/handheld-return.mjs and only verified presentation or lifecycle fixes; coordinate main.js

Depends on: T18, T19, T35, T44, T46

## Goal

So far phone tests begin in one orientation and finish there. Check that a working clerk can rotate mid-investigation, put the tab away, come back from the bench, and finish the same slip without losing the note or unexpectedly hearing sound.

## Approach

Exercise portrait→landscape→portrait with a live draft, pin and opened source. Test an actual navigation to the bench and browser back/forward, a background/visible transition where the engine exposes it, and layout with a short visual viewport while entering a note. Measure focus/visible controls, scratch vs promised durable data and audio state on return. Only address a demonstrated user-facing failure. Add no mobile-only mode.

## Acceptance

Exercise real production builds in Chromium and WebKit, with Firefox where applicable. Report the browser lifecycle observed, explicitly separate simulated viewport changes from hardware keyboard and genuine OS suspension. Confirm a short viewport can reach the signing controls and restored note without a forced jump.

## Progress

A frozen production build ran at 390 × 844 in portrait, 844 × 390 in landscape, then 390 × 844 and 390 × 320. All three Playwright engines retained the focused editor, draft, cited outpost return, open source and recorder pin across the resizes. The document fit each width. The short desk accepted an edit and a touch signature, then displayed the exact note and its citation on the sealed slip.

The initial WebKit build reproduced an invisible editing target. The tapped note started at y 469–557 inside the 844 px view. After rotation it lay at y 706–790 in a 390 px view. A subsequent edit at y 882–970 in a 320 px view left the entire editor offscreen. The regression check typed through the existing focus without locating or scrolling the field. It failed on the original build and passed after the correction. The corrected desk held its scroll position on subsequent visible edits.

All three engines followed the actual field-manual link to the commissioning bench, used its gain control, and returned via Back, Forward and Back. The reading's issued status, note and citation survived. The observed returns created new documents (`pageshow.persisted=false`), so the scratch pin and expanded source panel reset. All three emitted a hidden visibility transition on navigation. Switching tabs within these headless browser sessions kept the document visible. This run did not establish browser-cache restoration, OS suspension, physical rotation, software-keyboard behavior or audio through physical speakers.

Chromium and Firefox ran genuine Web Audio buffer sources. Opening the manual paused replay, and a separate forward navigation interrupted a playing source. The recorder had stopped every source by the end of its pagehide handlers. Returning to the desk did not restart playback. This Windows WebKit executable had no AudioContext and exercised silent fallback and replay pause. The source check passed with 118 unit tests.

## Decisions

The only production change is in the active margin editor. On input, a focused field wholly outside the visual viewport scrolls to the nearest edge. Resize and scroll by themselves do not move the page. The browser test uses a resized viewport to emulate limited editing space; it leaves native browser lifecycle events intact.
