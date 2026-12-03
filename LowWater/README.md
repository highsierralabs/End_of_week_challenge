# Low Water

Walk the old coast road at low tide. Take three wax rubbings, choose a path through the village, and carry a sheet back across the bay.

[![An illustrated causeway at dawn, the lower quay, and a mason’s mark appearing under strokes of wax](docs/screenshots/walk.gif)](https://highsierralabs.github.io/End_of_week_challenge/low-water/)

**[Walk the causeway](https://highsierralabs.github.io/End_of_week_challenge/low-water/)**

## The walk

Start with sound for the original score, or choose silence. Touch a small marker on a plate to see a field sketch and read about the object. At each stop, lay a sheet over the carving and rub back and forth with a finger or a mouse. **Rub automatically** and **Lift the paper** perform the same actions from a keyboard. There is time to read every note.

The choice at the fork determines the second impression, the scene on the dry shore and the last bars of music. Match the sheet by dragging it, moving the slider with the arrow keys, or using **Align the sheet**. **Revisit the fork** keeps the first rubbing and lets you take the other road.

The fieldbook maps the walk and collects the impressions and notes you have opened. At the end, **Save fieldbook** makes an illustrated 1800 × 2520 PNG for that crossing. Progress, unfinished wax and completed sheets stay in this browser’s local storage. When storage is unavailable the walk works in memory for that visit.

![A close view of the old mooring ring, drawn beside the field note that describes the oval hollow in its stone](docs/screenshots/note.png)

## How it works

Bellstrand is fictional. Its seven landscapes and eight close-up drawings are built from original Canvas 2D geometry. A cached print holds the still landscape, with a separate layer for moving gulls and water. Reduced motion freezes those layers and removes the transitions. The route map, fork cards and downloadable sheet use the same places as the story.

Each carved object has its own relief. A normalized coverage grid counts new wax only where a stroke crosses the mark. A compact pigment snapshot brings a partly rubbed sheet back after a reload. The registration scene on the dry shore uses the same relief as the second impression.

Web Audio synthesizes the score, bow and pluck timbres, wax strokes and eight sounds for the field notes. Different arrangements follow the stops. A phrase from the opening returns in each ending’s five-bar coda. Audio starts with a visitor gesture. The built site uses local JavaScript, CSS and system fonts.

## Run locally

Use Node 24.14.1 and npm. From the `LowWater` directory:

```sh
npm ci
npm run check
npm run build
node scripts/serve.mjs
```

Open the printed address. The server mounts `dist/` under the same nested path used by Pages. With Playwright’s browsers installed, `npm run smoke` runs the desktop and touch-emulated Chromium journeys. The extended checks are:

```sh
node scripts/visitor-audit.mjs
node scripts/accessibility.mjs
node scripts/compact-audit.mjs
node scripts/long-walk.mjs
```

## Verification

Both endings were reached by keyboard alone in Chromium, Firefox and WebKit. Chromium touch input completed the rubbings, retained partial coverage across reload and lifted each sheet on the first tap. Both route-specific PNG downloads decoded at full resolution. Tests also exercised retrying a failed export, reopening a finished route and running without local storage.

The accessibility pass exercised 46 screen and viewport combinations at 1200 and 320 CSS pixels wide. The final pass had zero axe-detected violations across the 64 eligible A/AA rules. Text on textured paper and the symbolic close buttons required manual review. Physical-phone and screen-reader use remain unverified. The installed Windows WebKit test browser supported the silent path and lacked Web Audio.

A continuous production test spent 300 seconds on the orchard route, opened six observations, rubbed three sheets manually and finished the comparison. It sampled 4,274 audio windows. The largest sampled absolute amplitude was 0.225 and the final 92 windows were silent. The test prescribed that pace. Visitors set their own.

The [architecture](architecture.md), [working guide](AGENTS.md) and [task plans](plans/) record the implementation and its checks. The story, illustrations and score were made for this build under the [repository licence](../LICENSE).
