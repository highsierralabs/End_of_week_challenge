# Keylight

[![A glowing keyboard turns beneath a striped sun as light sweeps through the keys](docs/screenshots/keylight.gif)](https://highsierralabs.github.io/End_of_week_challenge/keylight/)

**[Open the studio](https://highsierralabs.github.io/End_of_week_challenge/keylight/)** · [Design](architecture.md) · [Project notes](AGENTS.md)

Press **Play** on *Neon Skyline*. Pick a clip in the Accent lane, open **Paint keys & fades** and choose **Home row**. Try **Preview lights**, then apply the change. Only the home row catches that accent as the wave underneath rolls across the board. For a practice loop you can throw away, open **Quick tour**.

![The editor with three lanes of clips beneath a mechanical keyboard and the clip controls at right](docs/screenshots/studio.jpg)

## Writing a show

Open the show name to browse six performances. Try *Peach Mirage*, *Turbo Circuit*, *Split Signal*, *Sea Glass* or *Runway Lights*. Each preview uses the lights from its own timeline. Edit any performance or start with an empty sheet.

1. **Set the pace.** Choose 4, 8 or 16 bars of four beats at 60–180 BPM. Shortening the show trims clips beyond its end. Undo brings them back.
2. **Place a clip.** Tap an empty lane. Base draws first, then Motion and finally Accent. Drag a clip to move it or pull its right edge to resize it. For precise edits, set the starting beat and length numerically. Beat 1 starts the show.
3. **Choose the light.** Pick one of eight patterns, set its colours, speed and intensity, then choose a key group or paint your own. Drag across keys to paint several at once. Try reversing the pattern, fading the ends or turning up its response to music.
4. **Build a phrase.** Arrange can split a clip, repeat it to the next gap boundary or copy whole bars across lanes. The preview flags overlaps before you paste. Undo handles the group in one step.
5. **Watch it back.** Seek on the ruler or use its arrow keys, Page Up, Page Down, Home and End. On a small screen, swipe across empty lane space to scroll. Expand the stage and drag to orbit the keyboard.

## Inside the keyboard

![A suspended keycap and switch above the keyboard in inspection mode](docs/screenshots/switch.jpg)

Under **Keyboard**, swap between 61, 87 and 104 keys. Try glass caps on a violet case. Choose Linear, Tactile or Clicky, then **Inspect switch**. Press the diagram to compress the switch under K. Travel is illustrative. The studio runs entirely on screen and has no connection to physical keyboards.

## Sound and timing

*Night Drive*, *Mirage* and *Overpass* are original scores synthesized on the device. In **Audio**, choose a local song to estimate its tempo and first beat. The estimator uses up to the first 48 seconds. Quiet intros, syncopation and half or double tempo can fool it.

Open **Align the beat** to compare the beat markers with the waveform. Tap along to correct the tempo, zoom in and nudge the start onto the downbeat. Listen before applying. The song plays at its original speed, wrapping if needed and returning to the chosen offset each loop. Local files are limited to 48 MiB and 0.25 to 600 seconds of decoded audio.

## Keeping and sharing a show

- The browser library keeps up to 24 projects. Shared shows open as previews and get their own copy when edited. If storage is blocked or full, download a JSON project before leaving the tab.
- A share link carries editable show data in its URL fragment. Anyone with the link can read it. Links and project files include the synth choice. Local audio and its filename stay in the tab, so reopen the song to use it again.
- **Export** saves a PNG or records one pass in landscape (1280 × 720), portrait (720 × 1280) or square (1080 × 1080). Try a gliding camera for video. Keep the tab visible. Recordings include the selected music at the current volume, including local music. Use tracks you can share. Recording format and availability depend on the browser.

## Running and checking

From this directory with Node 24.14.1 and npm, run `npm ci`, `npm run check`, `npm run build` and `npm run smoke`. For a local preview, `node scripts/server.mjs` prints a nested loopback URL. Playwright needs Chromium for smoke tests. The extended checks in `node scripts/verify.mjs` also use Firefox, WebKit, FFmpeg and FFprobe.

The production rehearsal exercised editing, playback, JSON and share links at desktop and touch sizes in all three engines. It blocked off-site requests and checked for unexpected attempts. [Playback measurements](plans/T18.md) cover short samples on a single computer. Automated accessibility scans cover selected screens. These checks did not include a physical phone, a screen reader or speaker listening tests. The installed Windows WebKit offered silent preview only. The flat fallback lacks 3D orbit and switch inspection.

## How it was built

The [plans](plans/) split the work after the first shared contract. Three parallel tasks built the stage, music and project formats. The main session designed and integrated the editor, tests and release. Three.js draws the keyboard over a generated skyline. The [notices](../THIRD-PARTY-NOTICES.md) cover three.js and Orbitron. The gallery animation comes from a four-bar video exported by the studio and converted with FFmpeg.

Five interruptions were resolved during the build and release.

- **003** Two npm cache queries gave a scope without a package name. Filtering the complete listing took a few seconds.
- **004** A standalone stage type check omitted the Node test types. Repeating it with those types took about two seconds.
- **005** Windows rejected a multi-file edit that exceeded the command length limit. Splitting it by file cost about a minute. The rejected command changed no source.
- **006** A stage helper still guarded the earlier plan's files. Updating its allowed plan and reissuing the switch draft took about two minutes. The guard stopped the first attempt before it wrote anything.
- **007** The command policy blocked a full guide rewrite during release preparation. Checking the tree and applying a narrow documentation patch took about a minute.

## Build cost

Counted through 2026-12-10 23:44:15.211 UTC. The release commit, final repository gate, tag, push, Pages deployment and live checks were still ahead.

| Measure | Recorded value |
|---|---|
| Start | 2026-12-10 22:18:30.060 UTC |
| Elapsed wall clock | 1 h 25 min 45 s |
| Model and effort | GPT-6.2-Astra (`gpt-6.2-astra`), high |
| API responses | 406 |
| Output tokens | 191,383 including 17,665 reasoning |
| Input tokens, uncached / cached | 466,093 / 52,480,128 |
| Dollar cost | not metered |
| Weekly meter, start / cutoff | 42% / 51% on prolite |
| Weekly reset | 2026-12-12 00:24:26 UTC |
| Allowance | 10 percentage points, including about one for release, from 42% to 52% |

| Agent | Model | Effort | API responses | Input, uncached | Input, cached | Output (of it reasoning) | First to last response |
|---|---|---|---:|---:|---:|---:|---:|
| Design, editor and integration | `gpt-6.2-astra` | high | 207 | 249,445 | 26,950,656 | 93,520 (5,993) | 86 min |
| Keyboard, stage and camera | `gpt-6.2-astra` | high | 60 | 63,859 | 7,632,640 | 34,782 (3,441) | 43 min |
| Music, alignment and performances | `gpt-6.2-astra` | high | 93 | 87,388 | 12,608,512 | 44,502 (6,039) | 58 min |
| Project formats, capture and browser audit | `gpt-6.2-astra` | high | 46 | 65,401 | 5,288,320 | 18,579 (2,192) | 56 min |

### How to read these

The account meter reports whole percentages. A short run can use allowance without changing the reading. Its change is an upper bound on this run's share if other sessions were active. Agent spans overlap. Output includes reasoning. Approval reviewer tokens count as part of the run when present. No separate reviewer appeared in these four threads.

The totals exclude responses after the cutoff, work by other models or services outside these records, local builds, browser tests, rendering and the Pages deployment. The records do not supply model execution time or a dollar charge.
