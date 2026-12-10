# Keylight

[![A glowing keyboard turns beneath a striped sun as light sweeps through the keys](docs/screenshots/keylight.gif)](https://highsierralabs.github.io/End_of_week_challenge/keylight/)

**[Open the studio](https://highsierralabs.github.io/End_of_week_challenge/keylight/)** · [Design](architecture.md) · [Project notes](AGENTS.md)

Press Play on *Neon Skyline*. When the first pink ripple reaches the number row, pause and pick its clip. Change **Keys** to **Letters** and run the same passage again. The effect now travels across the alphabet while the number row keeps the colour of the wave underneath.

![The editor with three lanes of clips beneath a mechanical keyboard and the clip controls at right](docs/screenshots/studio.jpg)

## Writing a show

- The numbered ruler counts bars of four beats. Click or drag it to seek. The focused ruler also accepts arrow keys, Page Up, Page Down, Home and End.
- Pick an empty spot to create a clip. The bottom lane, Accent, draws last. Drag a clip by its body to move it or by the right edge to resize. Beat is the first beat in the show, counting from one. Length is in beats. On a phone, scroll across the ruler area using the empty lane space.
- Choose a pattern, its target keys, a gradient or two individual colours, speed and intensity. Undo and redo include changes to the keyboard and the show length. Shortening a show trims clips.
- Under **Keyboard**, try the compact, tenkeyless and full layouts with different finishes, keycaps and switches. Drag to orbit, roll the wheel to zoom, or tap a key to see it move. Switch travel is illustrative. Keylight does not connect to physical keyboards.
- Open the show name for more presets, a blank timeline, renaming and project import. The studio saves the most recent edit in browser storage when available. Export a project file to keep another copy.

## Sound and sharing

All three original tracks are synthesized on the device. Under **Audio**, open a local audio file for an estimate of its tempo and first beat. Check the result against the track. Quiet intros, syncopation and half or double tempo can mislead the estimator. Change BPM and the start in seconds to line up the first downbeat. Analysis uses up to 48 seconds. Playback uses the file at its original speed, wrapping if needed and starting again at the offset each loop. The limits are 48 MiB and 0.25 to 600 seconds after decoding.

Share links and JSON files carry the show and its synth track. They exclude the local audio and file name. The link data lives in the URL fragment and is readable by anyone with the link. Video records one pass at the current volume with the selected music, including local sound. Use music you can share. Keep the tab visible during recording. Format and availability depend on the browser.

## Running and checking

From this directory with Node 24.14.1 and npm, run `npm ci`, `npm run check`, `npm run build` and `npm run smoke`. Run `node scripts/server.mjs` for a local preview. It prints the nested URL. Playwright needs its Chromium browser for smoke tests.

The first production pass covered desktop mouse and emulated touch in Chromium. The checks exercised transport, clip history, changing hardware, switching songs, link round trips, file downloads and the guide. Dedicated audio tests used generated pulses and measured the original music. Dedicated recording tests decoded moving video and audio in Chromium and Firefox. The installed Windows WebKit offered silent preview only. The flat renderer lacks 3D orbit and key travel. No physical phone or speaker listening test was performed.

## How it was built

The [plans](plans/) split the work after the first shared contract. Three parallel tasks built the stage, music and project formats. The main session designed and integrated the editor, tests and release. Three.js draws the keyboard over a generated skyline. The [notices](../THIRD-PARTY-NOTICES.md) cover three.js and Orbitron. The gallery uses browser captures and FFmpeg.

Two setup checks needed a repeat. A package cache query used a scope without a package name, costing a few seconds. Listing and filtering the full cache worked. A standalone stage type check omitted the Node test types and took about two seconds to repeat with them. Both were corrected without changing project files.
