# Night Clerk

## One night at Sable Ridge

The visitor operates the overnight desk of a fictional mountain particle observatory. Five slips arrive between dusk and dawn. Two detector strips and a station entry are available immediately. Every follow-up instrument can be opened without cost, in any order. The visitor signs exactly one disposition for each slip: file it, put it on the dawn watchlist, or wake the duty scientist. The next slip arrives with no judgement on the last one. At dawn a handover compares all five calls with the station's standing orders and explains what the day crew found.

The recurring challenge is to judge urgency with imperfect information. Two stations seeing a similar pulse can suggest independent corroboration. A shared clock or a scheduled test can also produce this appearance. Some cases should remain on watch even after every check. The standing orders are visible throughout. The shift has no time limit. Everything recorded at Sable Ridge is invented for this game.

## A desk with a view

Open directly onto the first event. Anchor the desk with a panoramic view of the high-desert field station, a bright signal trace against dark instrument glass, and a compact station nameplate. Use the vocabulary of a working instrument: time, detector, signal, log, disposition. Limit chrome to controls that help with one of these jobs. The trace and the text equivalent should answer the same questions. On wide screens give the trace the broad side of a two-column desk, with disposition and the docket within reach. On narrow screens put evidence and the call into a single reading order. Native controls, keyboard input, reduced motion and resilient local storage are fundamental.

Dawn changes the scene as well as the information. Allow visitors to review each slip and start a new seeded night. Fresh nights should vary the evidence and the kinds of calls without making a case impossible to assess.

## Implementation

Use JavaScript ES modules in the browser, TypeScript for static checking, CSS for layout, and a local Node build that bundles the production modules and styles with esbuild. No server-side component or runtime dependency. SVG or Canvas instrument plots are computed from the sample arrays. Use original station artwork. Public-domain historical or scientific references can appear with credits when they help the visitor learn an instrument. No operator data or project assets enter the package.

A foundation module supplies the shared case and signal types, a reproducible random source, and the desk's standing orders. A case module creates five complete event records for a seed. The UI may render the channels, log and follow-up returns as evidence. Only the dawn view reads a case's expected disposition and explanation. Store the seed, completed calls and selected observations locally. Validate saved state before applying it. Each case is stable across reloads. Store access failure must still permit a complete shift in memory.

The instrument module draws stable, inspectable samples. An identical sample array underlies the visual path and accessible numeric readout. The presentation layer owns screen transitions and themed layout. The production smoke runner serves the actual dist under the Pages prefix and drives whole shifts. Unit checks exercise generators, state boundaries and repeatability. Track further work as owned, verified units in plans.

## Records and instruments

The roster dispatches by edition and seed. The opening duty docket remains replayable, and extended duty makes room for additional stories while retaining the identities of previously issued nights. Comparison postings draw sets of measured values under defined timing, switching and acceptance rules. The source papers supply the observations used by the rule. The duty clerk can request all four papers in any order. A dawn counterfactual constructs a separate set of records and leaves the original signed slip intact. The Juniper changeover edition carries a crew’s route and recorder condition across five events. Each event receives the change log issued up to its own time. The final handover adds the complete route book.

Both detector lanes use the same elapsed time coordinate. Each lane has its own native sample grid. Zoom and pan interpolate linearly between adjacent native samples. The CSV preserves original indices, times and amplitudes. The downloadable PNG draws from the selected viewport, cursor, pin and measured overlays. Its renderer receives the recorder view without the signed note or call. The threshold tool uses the same line segments. Its span includes equality, so an isolated touch has zero duration. An outpost record can be laid against the hut time base only if its own paper supplies the required timing. The UI distinguishes independent reel divisions, copied positions and an unavailable return. Replay maps amplitude to tone loudness and starts silent.

The field manual and commissioning bench operate without reading a duty state. The bench applies the same recorder math to known inputs. The manual includes a locally stored NIST broadcast plate and an original interactive drawing of Ludwig’s published Explorer I correction. The observing-paper exercise distinguishes Carrington’s visual report and derived plate, Hodgson’s independent sketch, a prior-day photograph and a magnetic record. The primary sources and compared quantities are recorded in [T42](plans/T42-counter-history.md) and [T63](plans/T63-sources.json).

## Saved work

An edition and 32-bit seed identify the record. A signature closes one slot, including the readings opened by then, cited papers and the pencil note. The current slot remains editable. A browser with persistent storage retains the twelve most recent nights. Archive lookup searches only signed fields and generates its index when opened. A Web Lock, or an IndexedDB guard where available, coordinates writing tabs. A tab journal bridges edits and immediate reloads.

The seed link opens the same evidence on a fresh desk. The second reader's receipt contains the night identity and five calls. A shift file also carries private notes and cited readings so the clerk can move unfinished work to another browser. A dawn handover is self-contained HTML with source tables and downloadable samples. The blank reader worksheet receives a public night ID and its five original slips. It renders only observations, orders and blank call fields. The receiver’s five choices form a standard receipt entirely within the file. The public reader URL carries the edition and seed and opens the same worksheet directly in a browser. It uses the existing optional module and generates the paper without initializing the clerk’s private shelf. On a desk with a printed code, the logbook can open the matching night or resume an existing local copy. Two completed nights also unlock a local comparison table built from the signed and crew calls on completed slips.

The build fingerprints all offline resources and generates a scoped service worker. A visitor saves the offline station from the logbook. An update is promoted after its complete asset set verifies. An open page can finish its shift under the previous version. Opening the logbook checks that the installed files still exist. A repair validates the missing files before declaring the station ready. A clerk can ask for a station update and see when it is ready to activate. If an uninstalled open desk encounters a retired module, its locally held calls and notes can still be exported before opening the current station in another tab. The static entry contains a small retry script, so an interrupted first download can recover without the main application.

## Release

The release slug is night-clerk. Every asset path is relative. The release includes an illustrated README, gallery still and clip, third-party credits, cost cutoff, validated manifest and generated root gallery. The repository gate and both deployed routes are checked at release.
