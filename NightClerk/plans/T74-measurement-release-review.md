# T74 · Measurement release review

Status: verified on an isolated production build

Owns: this plan, src/samples/levels.js, scoped recorder/threshold/figure/worksheet presentation, tests/recorder.test.js and the threshold browser regression. The release owner authorized the precision correction following the independent reproduction.

Depends on: T00, the recorder and its measurement, paper, export and playback controls.

## Acceptance

Read the worker-facing evidence and exercise a representative unequal-grid fixture using independent arithmetic. Check endpoints, sign, displayed precision, native indices, provenance and clipping across the recorder, aligned paper, threshold inspector, PNG, CSV and pinned playback. Report reproducible discrepancies and their decision impact with explicit verification limits.

## Progress

Read the local working instructions, architecture and foundation contract. Reproduced the following discrepancy in Chromium at the frozen T100 nested release route. Repeated the checks after the correction using a separate local production build.

## Issued measurement and correction

Open relief night `C2-000000E`, event 01, “The paper changes gear.” The drive card advances 8 mm then 6 mm. Full scale is 64 mm. Both peak summaries originally said “reached 0.219,” and both the cursor and saved figure showed 0.219. In the threshold inspector, 0.219 returned zero spans. The CSV contained 301 samples per channel. At index 275 (1100 ms), A first reached exactly 14/64 = 0.21875. Entering that peak gave a 100 ms span ending at 1200 ms.

An operator using the printed maximum as an inclusive threshold could conclude that the final plateau never occurred. The source papers still supported the original disposition. On the corrected build, the text summary and portable worksheet give the recorded value beside the rounded peak. The live probe, its accessible description and the PNG identify the rounded reading. The threshold note explains that it compares the unrounded samples. Longer stored decimals remain available in the original CSV. A native cursor position also retains the exact stored number when reversing the index-to-fraction conversion would otherwise introduce a floating-point rounding error.

`scripts/qa/threshold.mjs` repeats the relief case with the independently calculated 14/64 level. The recorder unit check now requires equality at every native position tested on the 384- and 192-sample grids.

## Independent unequal-grid reading

The synthetic 800 ms fixture used nine A samples in increments of 1/16 from zero and six B samples at 160 ms spacing with amplitudes 0, .2, 1, 0, .5, 0. The original CSV returned all 15 observations. Across seeds 0–63 in all five editions, every issued slip had equal native counts between its two channels. The deliberately unequal fixture exercised a separate module contract.

| Surface | Observation |
| --- | --- |
| Recorder and threshold | B crosses .95 at 310 ms and 328 ms by straight-line interpolation. The inspector printed the 18 ms span. Its 319 ms midpoint snapped to the nearest shared cursor step at 300 ms, where B reads 0.900. The native B maximum remains visible in the text at 320 ms and in the CSV. |
| Zoom and paper | With the view at 200–400 ms, B plotted .4 and .5 at the frame edges and peaked at 320 ms. For original divisions of 20 ms, the paper listed 100 ± 10 ms before the window, 200 ± 10 partly inside, 320 ± 10 inside and 600 ± 10 after it. |
| Downloaded PNG | The decoded 1440 × 1130 image had paper fill at 206.5 ms and background at 216.2 ms for the clipped band. The B-colored trace was present at its 320 ms summit. The figure labels retained the ±10 ms source uncertainty, viewport, selected B threshold and the −300 ms cursor-minus-pin separation. |
| Pinned replay | With the cursor earlier than its 600 ms pin, replay ran from 300 to 600 ms and stopped on the pin. A Chromium Web Audio source scheduled 0.300 s, 14,400 frames at 48 kHz. At three interior frames on each channel, a separate piecewise calculation of the amplitude and tone agreed with the submitted PCM to within 3.2 × 10⁻⁹ absolute sample units. |

The unequal-grid midpoint illustrates a limit on the live cursor: a narrow span on the coarser channel can lie between its steps. The inspector explicitly describes the jump as nearest-step. The span endpoints and source CSV support the finer measurement. No disposition discrepancy was observed in the issued precision case.

## Verification limits

The private build passed TypeScript, lint and 140 Node tests. The production threshold, samples, PNG, alignment, pinned replay and blank worksheet browser checks passed. These included an actual original reel and relay, transferred and unavailable papers, and independent worksheet downloads. Source enumeration covers the stated seeds. The custom numeric and pixel checks cover the specified values and view in desktop Chromium. The sound observations cover the browser buffer and schedule. Physical output and operator hearing were outside this review.
