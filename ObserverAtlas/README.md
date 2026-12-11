# The Observer’s Atlas

[**Open the atlas**](https://highsierralabs.github.io/End_of_week_challenge/observer-atlas/) · [Download the travelling edition](https://highsierralabs.github.io/End_of_week_challenge/observer-atlas/offline-edition.zip) · [Instrument design](architecture.md)

Turn the date rim of an eight-planet paper orrery. Mars moves around the Sun on the left leaf. On the right leaf, the same Mars doubles back among the stars. Both leaves share one UTC clock.

[![The orrery turns through real dates, its paper discs lift apart, and a star map opens beside an engraved bull](docs/screenshots/atlas.gif)](https://highsierralabs.github.io/End_of_week_challenge/observer-atlas/)

## An observation to try

1. Open the atlas on **8 December 2022**. Find Earth and Mars on their arms, then read the direction of Mars’s apparent motion on the facing star chart.
2. Choose **Earth sight**, set the date to **30 October 2022** and pin the bearing. Move the brass rule to the Sun to read **85.30°**. Advance to **8 December** and read **75.87°**. The two open circles show where Earth and Mars stood at the first sight. [Using the sighting rule](references/rule/MEASURES.md)
3. Enlarge the star chart and move its date ruler past the January station. North stays up and east stays left. The solid trace has already been travelled. The broken trace lies ahead.
4. Open **Two sights** and choose the 2022 Mars experiment. Transfer the bearings to the compass, then pin Earth at the first sight. With Earth travelling, the second sight is about **9.4° west** of the first. With Earth held still, it is about **29.8° east**. [How the compass measures the shift](references/sightline/MEASUREMENT.md)

The reader’s guide can set up this experiment for you and return to your own date afterwards. Its other guided observations compare the changing crescent of Venus and the size of a solar system built to a single scale.

## What folds out

| At the table | What to try |
|---|---|
| Planetary orrery | Turn, play or reverse the clock. Choose the inner orbits, tilt and zoom the paper, inspect a mark under the [2×–8× reading glass](references/loupe/MEASUREMENT.md), or lift the bound instrument in three dimensions and separate the eight discs. |
| Observer’s leaf | Find a station, measure a great-circle angle to a named star or compare two complete retrogradations on the same angular scale. |
| Constellation register | Browse 88 measured IAU regions and 16 engraved emblems. Turn the celestial globe outside and in to see why the star field changes handedness. |
| Planetary almanac | Read all eight planets at the same instant. Set its numerical predictions beside 13 archived JPL reference dates. |
| Cabinet of curiosities | Swing a paper eye to change a phase, carry an orbit across its nodes, compare planet diameters, or lift Saturn to see the far side of its rings. |
| Cabinet instruments | Measure a dated disc with the eyepiece wires. Time a Mercury or Venus transit and compare a near miss. Set the size of an Earth bead and wind out a scale walk to Neptune. |
| Printing room | Save an annotated SVG, a 4410 × 3045 PNG or a dated link. Print a working three-sheet volvelle for A4 or US Letter. File two observations in a private notebook and print their comparison. |

[![The bound paper model opened on its walnut table](docs/screenshots/bound-atlas.jpg)](docs/screenshots/paper-stack.jpg)
*The relief is real layered geometry. Open the image to see the paper stack lifted apart.*

[![Taurus, its irregular boundary, the apparent Mars mark and the named stars on one measured sheet](docs/screenshots/taurus-register.jpg)](docs/screenshots/taurus-register.jpg)

## What the scales mean

The clock covers 1800 through 2050. The ordinary wheel retains geometric heliocentric longitude on fixed J2000 axes. The ordinary wheel compresses orbital distances and enlarges the planets for legibility. **Earth sight** opens a tracing with one common distance scale. You can measure a bearing directly between the centres on that tracing. The facing chart uses geocentric directions corrected for light travel time and annual aberration. Earth supplies the observer. The chart has no local horizon, atmosphere or prediction of visibility from a particular site.

The fixed field contains **3,783 catalogue stars** from HYG 4.1. The modern constellation outlines have irregular boundaries. The twelve sectors around the calendar divide longitude into equal parts. The artwork identifies the historical figures. The plotted coordinates come from the catalogue and ephemeris.

| Independent comparison | Observed result |
|---|---|
| [JPL planetary directions](references/sky/README.md) | Across 13 UTC dates, maximum angular differences were 19.23″ heliocentric and 21.55″ geocentric. The [almanac](references/almanac/README.md) exposes the full vector differences. |
| [251-year comparison](references/long-ephemeris/RESULTS.md) | At 946 instants spaced 97 days apart, 14,190 vectors were checked against Horizons. The largest angular differences in the sample were 33.726″ from the Sun and 22.426″ from Earth. |
| [Star regions](references/register/README.md) | All 28 dated membership samples agreed with Horizons. A very short visit between the boundary search samples can be missed. |
| [Retrograde passages](references/returns/README.md) | Eight stations from four passages agreed within 3.41 minutes against an independent set of 350 daily JPL samples. |
| [Transits across the Sun](references/transit/SOURCES.md) | The 2012 Venus and 2019 Mercury encounters use independently checked geocentric contacts. The 2025 Venus sheet shows a genuine miss. |
| [Saturn’s ring plane](references/saturn/README.md) | Across 33 Horizons samples, the largest ring-opening discrepancy was under 0.0046°. Geometry alone does not determine ring brightness or visibility in a telescope. |

The [reference ZIP](https://highsierralabs.github.io/End_of_week_challenge/observer-atlas/tables/observer-atlas-reference-tables.zip) contains the interactive edition’s comparison tables, catalogue, licences and file hashes. The larger 251-year audit is available with the source. These comparisons describe the sampled cases. See the [eyepiece measurements](references/eyepiece/SOURCES.md), [cabinet conventions](references/cabinet/SOURCES.md), [globe projection](references/globe/PROJECTION.md) and [scale-walk measures](references/scalewalk/MEASURES.md) for the other instruments.

## Paper and field use

**Print the four-sheet Mars observation** in [A4](public/field/mars-a4.pdf) or [US Letter](public/field/mars-letter.pdf). The fourth sheet puts the dated Mars star chart beside the assembled wheel. The Printing Room can also generate a three-sheet kit for your own date. [Field-edition measurements](references/field-edition/README.md)

The physical kit includes the base, eight adjustable arms, washers, a collar, a dated setting table and a calibration rule. Print at **100% / actual size** and measure the bar before cutting. The digital A4 and Letter proofs reproduced the 50 mm bar. Fastener fit, card friction and a physical printer’s scaling have not been tested. [Construction and digital print checks](references/paperkit/PROOF.md)

In the Printing Room, choose **Take the atlas offline** to save this edition to the browser. The ZIP includes the same static site and a loopback-only Python launcher. See the [offline instructions](references/offline/README.md). Notebook text stays in the current browser unless you export or print it. The [notebook guide](references/notebook/README.md) explains backups, session-only storage and conflicting edits.

## How it was made and checked

Seven design choices set the edition’s direction, from the hand-coloured copperplate palette to the hinged chart and cabinet studies. The planets, Sun, corner vignettes, constellation emblems and walnut surface were illustrated for the atlas. Code supplies the text, plotted positions, moving mechanisms and print dimensions. Most of the book uses TypeScript and SVG. The relief loads three.js when opened, and the ordinary atlas works without WebGL. [Construction of the relief](references/relief/CONSTRUCTION.md) · [Third-party credits](../THIRD-PARTY-NOTICES.md)

From this folder, run `npm ci`, `npm run check`, `npm run build` and `npm run smoke`. The smoke test serves a private production copy below the Pages path and exercises desktop and touch layouts. The 102 automated tests check numerical and instrument behaviour. The 64-invocation browser suite exercises the clock, cabinet, chart, print room, notebook and offline restart in Chromium, Firefox and WebKit. A separate test reopens seven instruments before their previous close event arrives. The offline test rejects a permanently short PDF and recovers a one-time short transfer. A sustained visit released 18 WebGL contexts and 36 workers. The collected main JavaScript heap rose from 7.54 to 8.83 MiB across 16 measured circuits. That finite desktop test does not establish a memory ceiling. [Endurance measurements](references/endurance/README.md)

See the [independent visitor review](references/review/README.md), [keyboard and reading checks](references/edition/READING.md), [system-colour checks](references/display/README.md), [working notes](AGENTS.md) and [loading measurements](references/edition/LOADING.md). The test runs used desktop browser engines and emulated phone viewports. No physical handset or human screen-reader trial was performed. The [incident log](../docs/changes/INCIDENTS.md) records two release issues. In INC-20261211-005, the repository gate started before a Firefox chart check had finished. That check sampled a marker before it was painted and clicked the page corner. Correcting the test required restarting the gate after roughly eight minutes of checks. No version had been pushed. In INC-20261211-006, the shared public-safety scanner interpreted a descriptive screenshot label as a hostname. The label was renamed and the complete repository gate repeated. The scanner was unchanged.

## Build cost

The figures below stop before the final repository gate, annotated tag, push, Pages build and live browser visit.

| Measurement | Recorded value |
|---|---|
| Session start | 11 December 2026, 17:09:47 UTC |
| Accounting cutoff | 2026-12-11T20:07:42Z |
| Elapsed wall time | 178 minutes |
| Model and reasoning effort | GPT-6.2-Astra (`gpt-6.2-astra`), high |
| API responses | 1,468 |
| Output tokens | 877,758, including 235,917 reasoning tokens |
| Input tokens | 1,601,454 uncached and 207,805,696 cached |
| Dollar cost | not metered |
| Account weekly meter | 60% used at start, 94% at cutoff, prolite plan |
| Weekly reset | 2026-12-12T00:24:26.000Z |
| Authorized allowance | All 40 remaining percentage points of this weekly window, with a release reserve |

| Work | Model | API responses | Uncached input | Cached input | Output (including reasoning) | First to last response |
|---|---|---:|---:|---:|---:|---:|
| Main build and release | `gpt-6.2-astra` | 621 | 622,894 | 90,253,184 | 273,898 (82,032) | 178 min |
| Astronomy, sight lines and ephemeris checks | `gpt-6.2-astra` | 268 | 305,923 | 36,280,320 | 202,909 (48,962) | 125 min |
| Star chart, moving book and endurance checks | `gpt-6.2-astra` | 299 | 340,997 | 42,034,560 | 203,817 (62,922) | 130 min |
| Cabinet, almanac, notebook, offline edition and visitor review | `gpt-6.2-astra` | 280 | 331,640 | 39,237,632 | 197,134 (42,001) | 114 min |

### How to read these figures

The weekly meter records whole percentages for the account. A flat reading can include work. The change is an upper bound on the run’s share if other sessions were active. Output totals include reasoning tokens. Approval-reviewer tokens count when a reviewer participates. The records here contain one main thread and three build threads.

Image generation is a separate service. These totals exclude its work, local builds, browser tests, renders, the Pages deployment and model processing time, which the session records do not measure.
