# Neon Depths

[Open the viewer](https://highsierralabs.github.io/End_of_week_challenge/neon-depths/) · [How the four fractals work](docs/math.md) · [Design](architecture.md)

[![A pink and cyan Mandelbulb turns, followed by a spiralling Julia set, a Menger sponge and a Mandelbox](docs/screenshots/neon-depths.gif)](https://highsierralabs.github.io/End_of_week_challenge/neon-depths/)

Pick a ridge on the Mandelbulb and double-click or double-tap it. The camera glides toward the point you chose. Drag to look around the new centre, then use the back arrow to retrace the dive. The surface sharpens when you stop moving.

For a hands-free flight, press **T**. The camera spends 20 seconds with each fractal and finishes inside a tunnel through the sponge. **M** starts *Parallax*, an original 32-bar synth score at 96 BPM. Music is optional and starts silent. Both loops take 80 seconds and can run independently. Drag the timeline to revisit a shot, take control by dragging the view, or end the tour to return to your earlier camera. With reduced motion enabled, the tour shows a sequence of still views.

## Make a view your own

Choose a family, then select **Generate** for a variation. Type a seed from 1 to 999999 and generate to repeat its parameters and starting angle in that family. A seed does not include later edits. To keep those, press **S** or choose the camera.

- **Save offline viewer with this view** downloads a single HTML file with the equations, renderer, current view, typeface and music inside. Open it directly in a WebGL 2 browser. No server, network connection or installation is needed.
- **Copy view link** records the camera, family, parameters, palette and seed in the URL fragment. From a local file it points to the public viewer.
- **Bookmark** keeps up to 12 views in the browser. These last only for the session if storage is unavailable.
- **Save PNG** renders the picture without controls at 1920 × 1080, 3840 × 2160, 2048 × 2048 or 1080 × 1920. Check the crop in the preview.

| Action | Controls |
|---|---|
| Orbit, pan | Drag or arrow keys. Shift-drag or move two fingers to pan |
| Zoom | Wheel, pinch, **+** or **−** |
| Dive, go back | Double-click or double-tap. **Enter** dives at the centre with the view focused. **Backspace** goes back |
| Reset camera, auto orbit | **R**, **A** |
| Generator, undo generation | **G**, **Ctrl / ⌘ + Z** |
| Tour, pause, music | **T**, **Space**, **M** |
| Fullscreen, hide controls, help | **F**, **H**, **?** |

If native fullscreen is unavailable, the viewer hides the controls. Use **H** or the eye to bring them back.

## Look inside

![A Mandelbulb alongside its equation and a movable section through the field](docs/screenshots/section.jpg)

Choose **ⓘ** by the fractal name. Each point in the section samples the same field as the main view, on a plane parallel to XY. Move the plane along Z. The percentage counts samples meeting the rendering threshold on that plane.

| Family | An experiment |
|---|---|
| [Mandelbulb](https://www.skytopia.com/project/fractal/2mandelbulb.html) | Keep twist at zero. Compare powers 5, 8 and 11. Raising the radius to a power while multiplying both angles changes the ribs around the pole. |
| [Mandelbox](https://sites.google.com/site/mandelbox/what-is-a-mandelbox) | Start at scale 2 and minimum radius 0.5. Vary the radius to change the inner part of the spherical fold. |
| [Quaternion Julia set](https://www.cs.cmu.edu/~kmcrane/Projects/QuaternionJulia/QJuliaFragment.html) | Change the imaginary component. Each point in the 3D slice now iterates with the same new quaternion constant. |
| [Menger sponge](https://dummit.cos.northeastern.edu/docs/dynamics_4_fractals.pdf#page=7) | Set twist and bevel to zero. Start with one level. Each step keeps 20 of the 27 subcubes and repeats the cut in each survivor. |

The camera follows rays through a finite approximation. [Hart's sphere tracing paper](https://3dvar.com/Hart1996Sphere.pdf#page=8) explains the bound needed for guaranteed safe steps. These escape estimates can miss fine structures. Zoom measures a change in camera range. It cannot resolve arbitrary detail, and changing the iteration limit can change the surface. The neon rim, orbit colours and stars are artistic choices. See the [derivations and limits](docs/math.md) and [source record](docs/sources.json).

![The tour looks down a light blue corridor perforated by smaller square tunnels](docs/screenshots/tunnel.jpg)

## How it was built

WebGL 2 evaluates the fields in GLSL. A separate JavaScript implementation checks samples and camera clearance. The renderer adjusts sampling while the camera moves and refines the image when still. Web Audio synthesizes the instruments in the browser. The build bundles the code, shaders, styles and licensed [Orbitron font](../THIRD-PARTY-NOTICES.md#neon-depths) into one classic-script HTML page. It makes no runtime requests for assets.

Design and integration were led by GPT-6.2-Astra in Codex, with separate work on field mathematics and validation, navigation and interaction review, and composition and audio checks. The [plans](plans/) record the implementation and revisions.

Two [run incidents](../docs/changes/INCIDENTS.md) were resolved. A search response was initially read in the wrong format, costing seconds to repeat one batch. During implementation a helper needed a quoting fix and a write replaced the start of an uncommitted navigation module. Parsing caught it, and restoring and checking the section took about two minutes. No existing project work was lost.

### Build from source

From this folder with Node 24.14.1 and npm, run

```sh
npm ci
npm run check
npm run build
npm run smoke
```

Open `dist/index.html` directly. The smoke test needs Playwright Chromium with WebGL 2. The [development notes](AGENTS.md) list the extra browser checks and capture commands. Gallery frames come from the running viewer. FFmpeg encodes the stills and the short silent clip.

### What was checked

- Type checking, lint and 39 automated tests. With `NEON_GPU_FIELDS=1`, all four field channels were finite at 600 sample sites. The largest absolute discrepancy across 330 selected distances was under 0.000009 world units. The two implementations agreed on 3,844 silhouette rays with shared test tolerances.
- Chromium opened both the local file and a nested site URL. Tests covered fullscreen, gesture and keyboard navigation, seven successive centre dives and returns per family, four PNG sizes, links, storage denial, two generations of saved HTML, tour transport and recovery after a lost WebGL context.
- The layout audit covered 37 states across 12 viewport sizes with selected axe-core scans. Firefox, WebKit and software-rendered Chromium opened the file, drew the scene, changed family and zoomed. Disabling WebGL showed a diagnostic.
- With `NEON_SCORE_RENDER=1`, Chromium rendered an 82.5-second stereo buffer at 44.1 kHz, including the loop boundary. The measured absolute peak was about 0.502. Startup, mute, resume and disposal were exercised.

These checks sampled specific devices and scenes. They did not include a physical phone, a screen reader or a listening test through speakers. Browser GPU support and precision vary. WebGL 2 is required.

## Build cost

Counted through **2026-12-10 21:29:26.553 UTC**. The release commit, final repository gate, recording the gate result, tag, push, Pages deployment and live checks were still to come.

| Measure | Recorded value |
|---|---|
| Start | 2026-12-10 20:36:44.143 UTC |
| Elapsed wall clock | 52 min 42 s |
| Model and reasoning effort | GPT-6.2-Astra (`gpt-6.2-astra`), high |
| API responses | 264 |
| Output tokens | 132,896 including 18,126 reasoning |
| Input tokens | 376,334 uncached / 35,477,632 cached |
| Dollar cost | not metered |
| Weekly meter | prolite, 35% at start and 41% at cutoff |
| Reset | 2026-12-12 00:24:26 UTC |
| Allowance | All 65 remaining percentage points until reset, with 6 points of account movement at cutoff |

| Agent | Model | Effort | API responses | Input, uncached | Input, cached | Output (of it reasoning) | First to last response |
|---|---|---|---:|---:|---:|---:|---:|
| Design, rendering, interface, integration and release | `gpt-6.2-astra` | high | 173 | 220,833 | 24,590,464 | 87,224 (8,967) | 53 min |
| Fractal fields, validation and review | `gpt-6.2-astra` | high | 48 | 82,196 | 6,110,464 | 20,881 (3,599) | 41 min |
| Navigation and interaction review | `gpt-6.2-astra` | high | 35 | 67,154 | 4,036,992 | 17,345 (4,590) | 40 min |
| Music and audio verification | `gpt-6.2-astra` | high | 8 | 6,151 | 739,712 | 7,446 (970) | 4 min |

### How to read these

The weekly meter reports whole percentages. A short run can leave the reading unchanged while still using the allowance. The meter covers the account, so its movement is an upper bound on attribution to this build if other sessions ran. The count includes approval reviewer responses when present because they are part of the run. No separate reviewer thread appeared here. Output includes reasoning. Per-agent spans overlap and are rounded to minutes.

The records do not give model time. The figures exclude work by other models or services outside the recorded threads, local builds, browser tests, renders and the Pages deployment.
