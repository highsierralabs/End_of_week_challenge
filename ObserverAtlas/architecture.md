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

## The completed edition

The main loop owns the instant, selected world, orbit framing and playback rate. Astronomy Engine supplies heliocentric geometric vectors and corrected geocentric sights. Both are evaluated on fixed J2000 axes. Paper models that answer a different question label the assumptions they change. In particular the ordinary wheel compresses orbit radii. The Earth sight tracing uses one AU scale for Earth and the subject so its geometric bearing can be measured directly.

The book boots into two working leaves. The date rim uses four measured fiducials to invert the tabletop perspective before interpreting pointer travel. Its reading glass reuses the live SVG and supplies a textual reading alongside the lens. The register derives IAU regions from measured sky directions. A facing celestial globe makes exterior and observer-centred handedness explicit. The three-dimensional binding is a separate scene of real paper surfaces, medallions, brass bushings and hinges. Its renderer loads on demand and is released on close.

Study modules expose a mount function with a host, astronomy interface and clock actions. Mounted leaves accept state updates and release listeners, animation and resources when their lifetime ends. Opening generations prevent a late import from repainting a closed drawer. The reader guide waits for a requested plate before selecting its controls. Expensive boundary and passage searches run in workers. Other calculations can be checked directly from TypeScript in the Node test runner.

The printing room separates files the visitor chooses to save from local state. Detached SVGs embed their art, type and font licences. The volvelle is laid out in millimetres. The notebook retains named records in path-scoped IndexedDB, handles conflicting writes and falls back to a session copy when storage is unavailable. Observation links carry the instant, world and orbit framing. They omit the observer and the note.

Vite emits the site at a relative base, a reference ZIP from a closed list of public tables, and a portable edition. The offline worker is registered only when the reader asks to keep a browser copy. It verifies an entire staged version before changing the published pointer. A ZIP serves readers who want to move the atlas to another computer. Its optional standard-library Python server listens on loopback only. The original book has no dependency on external requests after the local assets have been obtained.

The independent sampling methods, selection rules and limitations live in the references directories described in the README. The production browser checks exercise the actual interfaces under a nested deployment prefix. The gallery shows photographs of those interfaces, including a rendered WebGL model.
