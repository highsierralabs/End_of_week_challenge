# The Observer’s Atlas

## The instrument

An antique atlas open on a table. A visitor turns the divided rim of a paper orrery and watches Mars hesitate, reverse and go east again on a hinged chart of the stars. Two observers share a clock. The centre of the paper wheel is the Sun, but the chart is drawn from Earth. This is a study of perspective. No gear teeth or mechanical accuracy are implied.

The opening spread should be worth framing before anyone touches it. A rich, warm ivory ground over a narrow glimpse of dark wood, engraved ink borders and corner vignettes, a gilded Sun, eight coloured miniature worlds on nested paper rings, crisp calendar graduations, cast shadows and turned brass pins. The right leaf carries a hand-coloured planetary portrait and a Prussian blue plotting field with fine gold lines. The faces of the instrument are paper, with real depth cues when they tilt. Labels, dates and stars are printed by the software. Art never supplies coordinates or interactive text. The title, transport and tools read as part of the binding.

## Interaction and layout

Start on a dated Mars retrograde passage, paused so both paper and sky can be read. Visitors can step, run, reverse, scrub, type a date or return to today. A drag on the time scale unwraps angles continuously through the new year. The paper stage tilts and magnifies, with a way home. Pick any of eight planets from the model or by name. A closer inner view trades the outer orbits for space. Selecting Earth needs an explicit alternative to a sight from Earth to itself.

The chart sets the moving point against catalogued stars. Keep east to the left and mark direction, span and the distinction between elapsed and future motion. Show both turning points when possible. Let the reader open the chart wider, fold it away and bring it back. A short illustrated guide explains how to use the instrument and why a straightedge across its compressed radii gives the wrong bearing.

The cabinet is a second destination. Three working paper studies model the changing illuminated fraction, the line of nodes and the extraordinary spread of diameters. Each should answer a question by inviting an experiment. The date and choice of planet travel into the cabinet. Closing it returns to the same place. On narrow screens keep a readable wheel, the linked chart and thumb-sized controls in document order. Support keyboard operation, reduced motion and touch. No accounts, server, telemetry or external requests at runtime.

## Implementation

Use strict TypeScript with ES modules, Vite and a relative asset base. Serve the static output at the observer-atlas path. Native HTML controls provide names, focus and dialogs. CSS perspective and layered SVG, canvas and paper textures let thin rules and type stay sharp at high pixel densities. Use shared colour, type and illustration tokens. Generate physical ornaments separately from the planetary geometry. Fontsource supplies self-hosted type. No component framework or separate 3D engine is necessary for planar leaves with a shared vanishing point.

The main controller owns a UTC instant, a selected world, framing and playback. One animation loop integrates elapsed real time, caps stalls and suspends when hidden. The astronomy module wraps Astronomy Engine with a small typed API. Independent fixtures from JPL Horizons check the coordinates. Label epochs, light-time conventions, date limits and simplifications. Draw projected heliocentric longitude on spaced tracks. Calculate geocentric positions in space before any visual compression. A cached curve keeps the moving sky point responsive. Fixed stars need a declared frame and provenance. Separate astronomical calculations, drawing and interaction so the tests can exercise each.

## After the first edition

The engraved spread remains the everyday working instrument. An optional relief view brings a genuinely three-dimensional model to the table, with individual sheets, bearings and cast shadows. Load its three.js code only when the visitor lifts the instrument. The analytical sight, dated eyepiece and paper kit remain independent modules, each with its own tests and date-handling contract.

## Delivery

The foundation fixes the shared contracts and installs the pinned dependencies first. Independent plans then cover ephemerides, chart, cabinet and the main spread. Unit tests use Node with TypeScript stripping and a separate type check. Playwright serves a production copy under a prefix and exercises visitor tasks at multiple sizes. Inspect actual images as well as assertions. Test the registered build in the full gate, then improve the most useful parts in small checked units. Record sources and actual results, publish once after the release gate, and verify the live Pages deployment.
