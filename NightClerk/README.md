# Night Clerk

<picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/card.jpg"><img src="docs/screenshots/night-clerk.gif" alt="The Night Clerk desk at Sable Ridge, where two detector traces and a return from Juniper inform the clerk’s call."></picture>

At 20:12, three marks reach the recorder at Sable Ridge. Juniper shows them too. Before you wake the duty scientist, find out whose recorder supplied that second screen.

**[Take the night desk](https://highsierralabs.github.io/End_of_week_challenge/night-clerk/)**

Work five events at a fictional mountain observatory. File a slip when the station can account for it, leave it on the watchlist when the evidence is still open, or wake the scientist for an independently supported event or a verified ongoing fault. You can open every instrument return and take as long as you like. The day crew opens all five findings at dawn. A shift is untimed and works on a phone or desktop.

## Working the shift

- **Read the strip.** Both detector channels share a time cursor. Drag, use the arrow keys, zoom in, pin a sample, or overlay the traces to measure a separation. Lay an opened paper against the strip, measure how long a signal spends above a level, replay just the span between the pin and cursor, or save the visible recorder as a labeled PNG. You can also download the original samples as CSV. Replay starts silent. Select either channel or both to hear its amplitude mapped to a tone.
- **Ask for the paper.** Follow the outpost carrier, clock transfer, service ticket and bench tests. An empty reel, a running field recorder and a replay screen mean different things. In the clerk’s margin you can attach an opened reading, capture the current probe or write your reasoning.
- **Sign once.** Each signed slip keeps its call, note and record of which checks you opened. You can revisit it during the night. At dawn the crew tells you how it handled your actual call. The light table lets you keep an original duty trace fixed and change the records around it to see what would justify a different decision.

<picture><source media="(max-width: 640px)" srcset="docs/screenshots/phone-event.webp" width="360" height="720"><img src="docs/screenshots/phone.jpg" alt="The Night Clerk phone desk showing the Three knocks event and both detector traces."></picture>

## Coming back

Have a code on paper? In the logbook, choose **Open a night by code** and enter it with its prefix. You’ll see the same five events, with any progress you saved in that browser.

The logbook keeps twelve nights in this browser. Search a signed note by instrument, night code or title. After two completed nights, you can find decisions such as every event you filed that the day crew put on watch. If browser storage is unavailable, the desk keeps working for the life of the tab.

| Posting | What arrives at the desk |
| --- | --- |
| Daily duty | The same five incidents for everyone on a UTC date. The register also holds the previous six dates. |
| Fresh duty night | Five incidents drawn from a collection of 27. Recent nights help the desk choose less familiar stories. |
| Comparison desk | Five numerical worksheets drawn from seven instruments. Read timing brackets, gate edges, paper transport, frame memory and other measured evidence. |
| Juniper changeover | One crew changes the recorder feed over five events. Follow its signed work and find out which path was live at each event. |

To follow a single crew through a changeover, [open the Juniper posting](https://highsierralabs.github.io/End_of_week_challenge/night-clerk/?night=J-0000VSN). A night link carries the seed and edition. Someone opening it on a fresh desk gets the same five events and makes their own calls. At dawn, **Compare two desks** offers a blank worksheet containing the same five events and their source papers. A colleague can open its shareable web address, print it, or read the downloaded HTML offline and return a short receipt with five independently chosen calls. Your notes and signatures stay off their worksheet.

**Save handover** downloads your complete, printable record with traces, readings, notes and crew replies. **Move a shift** carries your progress, including private pencil notes, to another browser. **Save private logbook** keeps up to twelve shifts in one file. On the receiving desk you choose which one to open. For a disconnected visit, open **Logbook → Keep station offline** while connected and wait for confirmation. Before going offline again, **Check for station update** can fetch a newer edition. When an update is ready, close all open Night Clerk tabs and reopen the station.

![A clock worksheet and an outpost carrier receipt on the comparison desk.](docs/screenshots/comparison.jpg)

## Inside the instruments

The Field manual traces the hut, test load, relay and independent reel. Its clock exercise recreates an ordinary WWV seconds mark from the published transmitter timing. The commissioning bench has 32 known-input settings across eight instruments. Stretch a clock, apply a measured offset, check both gate edges or follow a missing beat through a counter. The other instruments cover gain, source routing, paper transport and a rolling frame drawer. All seven comparison families have a signed paper that leads to its bench fixture and back to the original slip. The bench also saves its own offline practice copy. [NIST broadcast specification](https://www.nist.gov/pml/time-and-frequency-division/time-distribution/radio-station-wwv/wwv-and-wwvh-digital-time-code) · [NIST Special Publication 250-67, figure 2.6](https://doi.org/10.6028/NIST.SP.250-67)

In **Signal paths**, compare Carrington’s and Hodgson’s independent observations of a solar flash with an engraving, an earlier photograph and a magnetic record. A second historical exercise recreates two different incident rates that can yield the same apparent counting rate in Ludwig’s Explorer I model. [Carrington, 1859](https://doi.org/10.1093/mnras/20.1.13) · [Hodgson, 1859](https://doi.org/10.1093/mnras/20.1.15a) · [Ludwig, 1961, p. iv](https://ntrs.nasa.gov/api/citations/19620000986/downloads/19620000986.pdf#page=4)

All station locations, shift records, instrument limits, waveforms, correspondence and consequences are fictional. The paired night and dawn panoramas were generated for this game. The tone and trace renderers run in the browser.

## Run locally

Use Node 24 and npm from this folder.

```sh
npm ci
npm run check
npm run build
npm run preview
```

Open the address printed by the preview server. It serves the production files at the same nested path as Pages. The build uses esbuild for the JavaScript modules and style sheets, then fingerprints every offline resource. The browser needs no server API. The sources and acceptance plans are in [architecture.md](architecture.md) and [plans](plans/).

## Verification

```sh
npm run smoke
npm run verify:release -- --list
npm run verify:release -- all
```

The full verifier needs the pinned browser binaries (`npx playwright install chromium firefox webkit`). It checks the source, builds once and runs the automated browser and diagnostic programs. Separate masked-reading protocols require a reader to sign an answer before opening its key.

The production smoke plays all five events on desktop and phone-sized Chromium. The compatibility runner also drives Firefox and WebKit through signing, stale-tab recovery and dawn. Other checks cover a 320-pixel layout, keyboard operation, reduced motion, forced colors, 200% text, blocked Web Audio and storage, and the disconnected station and handover. An Android 16 emulator running Chrome 134 also exercised the native keyboard, rotation, an offline process restart and a five-call shift restored through Android Downloads. TalkBack’s visible focus covered the watchlist row, and keyboard selection signed the cited record. The browser worksheet link worked directly in Android Chrome. See the platform records for the immediate force-stop pilot and limits on launcher, downloaded HTML, physical handset and speech coverage. In a fresh reader visit, native Android keys entered all five independent calls and focused the resulting receipt. The Web Audio checks measured the browser’s audio graph. [Android visit](plans/T71-android-visit.md) · [TalkBack desk visit](plans/T84-android-screen-reader.md) · [TalkBack worksheet visit](plans/T94-android-reader.md)

Native Firefox printed a signed handover and blank worksheet for each edition on A4 and US Letter. Across the 225 PDF pages, event sheets retained their night and event identity, and the 100 figures retained their elapsed-time and amplitude scales. Chromium’s numbered sheets and Firefox’s repeated event stamps were checked in PDF output. [Print verification](plans/T91-integrated-print.md)

To regenerate the gallery media from your build, run `node scripts/media/capture.mjs` with FFmpeg, FFprobe and Playwright Chromium installed.

## Build cost

The run began December 4, 2026 at 07:12:35 Pacific. The records below end at 11:40:48 Pacific that day, before the final repository gate, tag, push, Pages deployment and live checks. [Repository accounting tool](../tools/build-cost-codex.mjs)

| Measure | Recorded value |
| --- | --- |
| Elapsed wall clock through cutoff | 4 h 28 min |
| Model and reasoning effort | GPT-6.2-Astra (`gpt-6.2-astra`), high |
| API responses | 3,280 |
| Input tokens, uncached / cached | 3,836,616 / 445,254,656 |
| Output tokens, including reasoning | 1,351,907 total, 420,082 reasoning |
| Dollar cost | Not metered |
| Weekly account meter | 25% at start, 92% at the last logged reading before cutoff |
| Plan and reset | prolite, Thursday, December 10, 2026 at 06:31:14 Pacific |
| Authorized allowance | All 75 remaining percentage points, including release |

| Contribution | Model | Responses | Uncached input | Cached input | Output (reasoning portion) | First to last response |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Design, integration and release | GPT-6.2-Astra | 1,035 | 1,301,478 | 150,593,920 | 387,979 (132,341) | 268 min |
| Case writing, Android and TalkBack | GPT-6.2-Astra | 648 | 607,601 | 87,667,584 | 241,597 (77,752) | 256 min |
| Recorder, replay and saved shifts | GPT-6.2-Astra | 424 | 408,550 | 61,656,192 | 226,053 (68,737) | 176 min |
| Station art, bench and document printing | GPT-6.2-Astra | 571 | 824,836 | 75,569,408 | 281,450 (77,798) | 241 min |
| Visitor QA and evidence overlays | GPT-6.2-Astra | 345 | 311,602 | 42,465,920 | 119,610 (33,266) | 107 min |
| Independent Juniper reader | GPT-6.2-Astra | 14 | 30,490 | 499,072 | 4,648 (109) | 5 min |
| Quantitative paper reader | GPT-6.2-Astra | 10 | 24,782 | 377,600 | 4,815 (72) | 5 min |
| Independent offline worksheet reader | GPT-6.2-Astra | 9 | 19,164 | 261,760 | 2,773 (16) | 1 min |
| Saved-state and portable reader review | GPT-6.2-Astra | 181 | 229,922 | 22,717,312 | 69,291 (26,535) | 56 min |
| Measurement precision review | GPT-6.2-Astra | 43 | 78,191 | 3,445,888 | 13,691 (3,456) | 8 min |

### How to read these figures

The weekly meter reports whole percentages across the account. Short tasks can leave its reading unchanged. If other sessions were active, the increase bounds this run's share from above. Output totals include reasoning. The accounting tool includes approval-review activity when present. This cutoff contained no separately recorded approval-review thread.

The totals cover the recorded Codex responses. They exclude artwork generation by external services, local builds and rendering, browser and emulator work, and the Pages deployment. Model execution time and dollar charges are unavailable in these session records.
