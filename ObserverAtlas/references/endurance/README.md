# A sustained visit to the atlas

One 151.19-second visit completed eighteen circuits of the relief, globe, tracing and comparison leaves. The ordinary clock then travelled 2,395 days forward through all eight worlds and 219 days backwards through three. Both paused charts carried the same UTC date as the wheel. After returning to the opening date, the visible spread again showed Mars in Taurus, the dated westward arc and the 8 December 2022 calendar mark. [Recorded counters and dated samples](long-visit.json)

## Results from 11 December 2026

The longer run used Chromium 156.0.8078.4 via Playwright 1.64.1, a 1366 × 768 CSS-pixel viewport at device scale 1, reduced motion and a software WebGL 2 renderer. The production entry was `index-Bc3fHSLZ.js`.

| Measurement | Observed in the long visit |
|---|---|
| Relief contexts | 18 created, 18 explicit loss events, zero live contexts at every closed checkpoint |
| Dedicated workers | 18 register searches and 18 passage comparisons, all 36 closed |
| Closed graphics during ordinary clock use | The counters held at 81,612 WebGL draw calls and 84 globe canvas clear calls |
| Twenty 800 ms paused windows | Zero main-page frame or timer callbacks, zero wheel or chart mutations and zero instrument drawing |
| Network | 591 HTTP requests observed, all to the production origin, zero failed requests or HTTP error responses |
| JavaScript | Zero uncaught page errors and zero long tasks reported during the two ordinary playback legs |
| Warm repeated circuits | 2,261 connected elements, 2,820 CDP-counted nodes and 181 CDP-counted event listeners at every post-circuit sample |

The collected main-isolate heap measured 3.40 MiB cold, 7.54 MiB after two warm-up circuits, 8.83 MiB after sixteen further circuits, and 8.86 MiB after the clock experiment. The equivalent warm-to-final circuit increase was 1.29 MiB. These samples establish neither a leak nor a long-run upper bound. An independent 76.44-second visit with seven circuits measured 7.47 MiB after two and 8.13 MiB after seven. All seven graphics contexts and fourteen workers closed in that visit as well.

| Playback leg | Displayed dates | Observed rate | Animation intervals | Median / 95th / longest |
|---|---|---|---:|---|
| Forward, set to 120 days/s | 31 Dec 1998 → 22 Jul 2005 | 119.47 days/s over 20.05 s | 841 | 16.7 / 33.4 / 50.0 ms |
| Reverse, set to −30 days/s | 22 Jul 2005 → 15 Dec 2004 | −29.49 days/s over 7.43 s | 311 | 16.7 / 33.4 / 50.1 ms |

Across the eleven world selections during playback, measured change-to-next-frame times ranged from 10.4 to 31.6 ms. The seven-circuit repeat recorded a 50 ms 95th-percentile frame interval on both playback legs, illustrating the variation between sessions. The effective rates include UI start and stop overhead and the displayed dates are rounded to whole UTC days.

## Reproduce the visit

Build the atlas with `npm run build` and run `node tools/endurance-proof.mjs --cycles=16 --pictures`. The harness serves a private production copy on an exclusive loopback port under the normal nested Pages path. One Chromium tab remains open throughout. The first two instrument circuits warm the page. The default runs five further circuits. The longer run here used sixteen. The local result and optional returned-spread image are written to `.cache/endurance/`.

Each circuit starts on 8 December 2022. Lift the three-dimensional instrument, choose Jupiter, raise the discs, view their edges, advance one day and close the relief. In the register, calculate Jupiter’s next constellation boundary, open the celestial globe, turn it to the inside, select Saturn, advance a week and turn the globe. On the ordinary wheel, lay the sighting rule, pin the bearing, advance a day and transfer the alidade. Open the enlarged chart, compare two passages, recalculate a Mercury specimen, lay both tracings together and move the shared bead to the end. Put everything away and return to Mars on the starting date.

## Measurements

The probe records dedicated-worker starts and close events. At every checkpoint it checks Playwright’s page worker list and Chromium’s worker targets for the test origin. Canvas monitoring keeps weak references to the created WebGL contexts, counts actual context-loss events and checks whether any still-live context answers `isContextLost() === false`. It separately counts WebGL draw calls and clears on the celestial globe’s 2D canvas.

After each close sequence the test allows 650 ms for finite transitions and announcements and then observes an 800 ms paused window. It counts main-page animation callbacks, timer callbacks and mutations to the wheel and compact chart during that window. During active ordinary playback it also checks that the closed relief and globe stay idle and no dedicated workers reopen.

For the clock test, visible controls start on 31 December 1998. The visitor plays forward at 120 days per second, spends about 2.4 real seconds on each of the eight worlds, and then plays backwards at 30 days per second while reading three of them. The test checks the painted wheel position, orbiting world, dated compact chart, Earth’s observer explanation and the exact date agreement after each pause. A separate animation callback samples frame opportunities. The response measure runs from the world's native change event to the next frame callback. Actual display scanout, GPU presentation and physical input latency are outside its scope.

The benchmark runs Chromium’s collector through CDP only at the idle checkpoints before sampling main-isolate used JavaScript heap and DOM counters. The samples include the harness and the browser’s execution machinery. Independent heaps are created for the two visits. A used-heap number here cannot establish physical graphics memory, task-manager RSS or a production memory ceiling. The tested desktop renderer and fixed observation windows also bound the activity findings. Navigation, offline installation, a physically backgrounded browser and operating-system suspension are outside this visit.
