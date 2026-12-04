# Night Clerk

## One night at Sable Ridge

The visitor operates the overnight desk of a fictional mountain particle observatory. Five slips arrive between dusk and dawn. Two detector strips and a station entry are available immediately. Every follow-up instrument can be opened without cost, in any order. The visitor signs exactly one disposition for each slip: file it, put it on the dawn watchlist, or wake the duty scientist. The next slip arrives with no judgement on the last one. At dawn a handover compares all five calls with the station's standing orders and explains what the day crew found.

The recurring challenge is to judge urgency with imperfect information. Two stations seeing a similar pulse can suggest independent corroboration. A shared clock or a scheduled test can also produce this appearance. Some cases should remain on watch even after every check. The standing orders are visible throughout. The shift has no time limit. Everything recorded at Sable Ridge is invented for this game.

## A desk with a view

Open directly onto the first event. Anchor the desk with a panoramic view of the high-desert field station, a bright signal trace against dark instrument glass, and a compact station nameplate. Use the vocabulary of a working instrument: time, detector, signal, log, disposition. Limit chrome to controls that help with one of these jobs. The trace and the text equivalent should answer the same questions. On wide screens give the trace the broad side of a two-column desk, with disposition and the docket within reach. On narrow screens put evidence and the call into a single reading order. Native controls, keyboard input, reduced motion and resilient local storage are fundamental.

Dawn changes the scene as well as the information. Allow visitors to review each slip and start a new seeded night. Fresh nights should vary the evidence and the kinds of calls without making a case impossible to assess.

## Implementation

Use JavaScript ES modules in the browser, TypeScript for static checking, CSS for layout, and a small local Node build that copies the site to dist. No server-side component or runtime dependency. SVG or Canvas instrument plots are computed from the sample arrays. Use original station artwork. Public-domain historical or scientific references can appear with credits when they help the visitor learn an instrument. No operator data or project assets enter the package.

A foundation module supplies the shared case and signal types, a reproducible random source, and the desk's standing orders. A case module creates five complete event records for a seed. The UI may render the channels, log and follow-up returns as evidence. Only the dawn view reads a case's expected disposition and explanation. Store the seed, completed calls and selected observations locally. Validate saved state before applying it. Each case is stable across reloads. Store access failure must still permit a complete shift in memory.

The instrument module draws stable, inspectable samples. An identical sample array underlies the visual path and accessible numeric readout. The presentation layer owns screen transitions and themed layout. The production smoke runner serves the actual dist under the Pages prefix and drives whole shifts. Unit checks exercise generators, state boundaries and repeatability. Track further work as owned, verified units in plans.

## Release

The release slug is night-clerk. Every asset path is relative. The release includes an illustrated README, gallery still and clip, third-party credits, cost cutoff, validated manifest and generated root gallery. The repository gate and both deployed routes are checked at release.
