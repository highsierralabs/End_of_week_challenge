# Low Water

An illustrated walk along a drowned village street. At spring low water a walker has time to take three wax rubbings. A first impression on the quay introduces the mason's joining mark. At the fork the visitor chooses an orchard stair or the old slipway. The last rubbing is a lintel from the closed school. Back on the dry side of the bay the visitor recognizes the chosen carving in a living place. People took pieces of the village with them. Retracing the fork gives the other ending without repeating the opening.

## Visitor experience

The title opens over a living linocut panorama, with an optional sound switch. The walker follows the receding water through a short sequence of field notes. Each stop has an illustration, inspectable details and an impression made by rubbing a sheet with a finger, mouse or keyboard. The wax reveals a mark where the visitor rubs. Progress counts new coverage across the carved area. A single-press accessible alternative makes an impression for visitors who prefer it. Each impression joins a pocket folio. The branch persists through the final scene, its text and its score. The narrative has no countdown. Five minutes is a design target for a visitor exploring the details.

## Implementation

The site is static HTML, CSS and JavaScript modules. Canvas 2D draws original animated relief-print landscapes, using deterministic geometry, overprinted paper colour, distinct tide lines and selective motion. It supports detailed landscapes without a collection of downloaded textures. Semantic DOM controls sit beside the art. Native buttons, headings and captions carry the story and actions at every size. The rubbing surface is a second canvas with its own normalized coordinate system and an accessible alternative. Web Audio synthesizes original music and cues in response to gestures, keeping the download small and allowing a different cadence on each return. All material is created for this build.

A pure JavaScript model owns navigation and validates saved state. The screen phases are cover, arrival, rubbing, found, fork and ending. Routes list three stops: quay, orchard or slipway, and school. Scenery additionally accepts cover and two return views. One app controller owns rendering, persistence, focus and disposal. A small Node build copies the source into dist. Pinned Playwright drives a production server under the Pages prefix. Node's built-in tests exercise the model. The project has no runtime dependencies or remote asset requests.

## Public interfaces

The foundation contract is recorded in `src/contracts.js`. Art paints with CSS pixel dimensions after the caller sets the device-pixel transform. A view has scene, time (seconds), tide (0 to 1), reducedMotion (boolean). The rendering origin is the upper left. Rubbings receive a canvas, stop ID and two callbacks. Audio receives phase, stop, route and direct gesture events. The shell uses the same story and model for keyboard, touch and mouse. Tests of state and authored content run outside the browser, with browser checks of each route, sound and geometry in the production artifact.
