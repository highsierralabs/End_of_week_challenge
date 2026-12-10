# Keylight

A visitor opens a working light show on a mechanical keyboard. Press Play for music, select a coloured clip in the timeline and change its pattern. Now scrub back across the join and see the light travel over the keycaps in time. A short optional lesson teaches that loop. Nothing needs to be paired or plugged in.

## On stage

The top half of the instrument is an edge-to-edge 1980s night scene. A low sun and skyline sit behind a perspective keyboard. The case, rim, switches and sloping caps are geometry. A moving light field runs through the gaps and legends. The eye should find the keys first. Visitors can rotate, frame, change layout, swap caps, finish and switch, and audition key travel. These gestures never write clips. A fixed camera reset returns to a known composition.

Use TypeScript with strict checking for the shared document and browser interfaces. Three.js manages WebGL2 geometry, instancing and materials. Share materials, cap pixel ratio, and size the camera to the visible stage. A Canvas 2D view keeps the light show usable without WebGL. Both draw into one canvas so a recording shows the instrument without editor controls. Lighting depends on beat position, clip settings and a music envelope. It can be evaluated after a seek without replaying earlier frames.

## Writing a show

A show is a short loop in 4/4. Time is stored in beats, starting at zero. Each lane contains non-overlapping, half-open clips. The editor offers a labelled ruler, independent lanes and a property inspector. Changing a clip, including moving its boundaries, is one undoable operation. Keep transport and selection outside the saved document. On phones keep the stage visible while the inspector moves below the timeline. Use native controls, visible focus, readable names, and equivalent step controls for precise drag operations. Respect reduced motion and never autoplay sound.

The main thread owns edits and transport. Web Audio provides a continuous clock after a user gesture. A locally synthesized original track and a decoded visitor file both supply timed audio and beat information. Analysis looks for periodic changes in energy and allows manual correction. A weak beat estimate must be described as such. Reuse the audio destination for a recording. When playback stops, freeze the playhead. Do not retain microphone input, request device access or use network services.

## Keeping and taking away

Version and validate shows at each import boundary. Only editor data belongs in a URL fragment or saved JSON. Never include local audio samples, metadata or paths. Opening a shared show should produce a playable original soundtrack at the chosen tempo. Downloads use user-initiated Blob URLs. Record one pass using canvas capture and MediaRecorder with a supported codec. Explain unsupported codecs and preserve other export options. A failed operation must return control to the editor.

## Delivery

Use native DOM and CSS for controls and a small esbuild bundle for relative static assets. Pin package versions and keep sources outside dist. Node's test runner covers document laws, time, audio fixtures and export safety. Playwright serves the production output under a nested prefix and exercises desktop, touch, keyboard and downloads. Check screenshots at real breakpoints, record a gallery clip from that build and inspect the assembled index. The release gate includes every earlier build. No source, data, hardware integration or identity from another project is needed.
