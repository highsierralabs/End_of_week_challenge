# 31 · The sighting rule

Status — implemented and verified

Owns — src/rule/, tests/rule/, references/rule/, tools/rule-proof.mjs and this plan. The lead connects bindRule to the existing wheel controller. The shell retains ownership of the shared pose, clock and orbital views.

## Experiment

Lay a tracing sheet across the centre of the principal wheel. Keep the calendar rim and the fixed ecliptic compass exposed. Plot the Sun, Earth and one target at a single heliocentric projected AU scale. Place a straight brass alidade through Earth and the target, then transfer its bearing in parallel to a witness at the compass. Compare geometric longitude at two dates while the existing star chart shows the apparent sight.

## Acceptance

Verify the common XY projection, handedness, translated parallel line, apparent/geometric distinction and the Mars reversal against independent JPL vectors. Exercise outer planets, Earth as observer, label collisions, accessible selection, optional glass, calendar rim, tilt and zoom. Use separate privately built copies to check the real entry on three browser engines and inspect desktop and mobile captures. Close every process before reporting.

## Recorded checks

All 100 atlas tests passed alongside the typecheck. In 91 Earth-to-planet comparisons the largest geometric longitude discrepancy against independent JPL vectors was 16.72 arcseconds. Pinning Mars on 30 October 2022 and turning to 8 December showed 9.43° west, with the two previous plotted centres held on the current scale. [Measures](../references/rule/MEASURES.md)

Three separate private Chromium, Firefox and WebKit production snapshots passed the integrated checks. These covered cancelling the first delayed import, dragging and keyboard transfer of the alidade, holding a dated pair, moving the calendar under tilt and zoom, reading the Neptune close-up and glass, selecting Earth, selecting Venus through the phone control and restoring either orbital view. Desktop and phone captures were inspected. The reading-glass integration proof separately confirmed single-tap entry and exit on a 320-pixel touch screen following a loupe drag. Each private proof server and browser closed.
