# 18 · A reader’s itinerary
Status — implemented and verified

Owns — src/reader/, tests/reader/, tools/reader-proof.mjs and this plan. The lead connects the existing guide and its entry points.

Depends on — 04, 07–17. The contents and experiments use the same public buttons and date controls as a visitor.

## Goal
Give a first-time visitor a purposeful route through a large atlas, and returning visitors a complete illustrated contents leaf.

## Approach
Group the contents by what the visitor wants to discover. Use short experiments with a question, a dated setup, one specific action to try and a conclusion the visitor can reveal after observing. Preserve the visitor’s original date and world when leaving a guided observation. Keep guided controls small, dismissible, keyboard operable and useful on a narrow screen. Let the normal atlas and every instrument remain freely usable.

## Acceptance
Visit each listed plate, exercise the Mars itinerary in sequence, compare the moving and fixed observer, return to the initial settings, confirm normal controls still work, and repeat on a narrow viewport and with reduced motion. Check accessible names and focus across dialog transitions.

## Progress
The contents now open all fourteen atlas destinations, including the starting wheel. Three illustrated itineraries cover Mars, Venus and planetary scale. A visitor can unfold a reading on each working plate, use its actual controls and exit to the original planet and UTC date. All three itineraries and every nested route passed in Chromium, Firefox and WebKit. The browser proof also covers a reduced-motion 320-pixel return.

## Decision log
No automatic fly-through. Readers control every observation, including when to reveal its explanation.
