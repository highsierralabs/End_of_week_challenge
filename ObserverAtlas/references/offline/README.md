# The travelling edition

## Save a field copy

In the Printing Room, open **Take the atlas offline** and choose **Save complete atlas**. The sheet gives the unpacked size and file count before saving. During the download it shows verified bytes and files. Once the saved edition number appears, reopen the same atlas address in this browser profile. A cold browser restart works offline. Browser storage settings, private profiles and automatic eviction can affect retention.

**Refresh saved edition** checks the hosted catalogue. When it has changed, the worker downloads a full replacement and then switches newly opened pages to it. A tab already reading an older edition keeps its own set of assets. **Cancel download** drops the partial replacement. **Remove saved copy** clears this challenge’s stored editions and unregisters its worker. Browser quota accounting can include an older complete edition and the replacement under construction.

**Download ZIP edition** is a separate online download. Extract the entire folder. With Python 3.7 or later installed, run `python serve-atlas.py` or, on Windows, `py -3 serve-atlas.py` from the extracted folder. Visit the printed loopback address and keep the terminal open. The launcher uses Python’s standard library and binds to 127.0.0.1 on an available port. It also serves the included opening instructions. Press Ctrl+C to stop it. This path serves readers on browsers that restrict service workers or local storage.

## How an edition is published

The Vite production plugin inventories the finished output, including split JavaScript, dedicated worker chunks, stylesheets, fonts, illustrations and credits. It embeds the edition identifier and unpacked size in the entry document and emits a catalogue with each relative path, length and SHA-256. The worker script carries the build identifier and a protocol version. The ZIP contains the same atlas payload, the catalogue and worker, the Python launcher and a short text guide. The ZIP itself is distributed separately from the browser save.

The binder registers the service worker only when a reader requests a save. Registration uses the challenge directory as its scope. Cache names include the encoded absolute registration scope. Every requested URL comes from a checked same-origin catalogue path. Each file is fetched without an HTTP cache, read inside a deadline and checked before it enters a private candidate cache. Only a completed cache receives a manifest and becomes current through one metadata write. An interrupted candidate is eligible for cleanup on inspection, another save or removal.

A navigation pins its resulting browser client to one complete edition. When replacing a saved copy, the worker also pins existing controlled clients and retains the preceding cache to cover in-flight navigation. Receipts from different releases stay in separate caches. A missing asset can be repaired online only if the replacement matches its recorded digest. If local data disappears completely, reconnect to save again, or open an extracted ZIP. Other same-origin applications keep their own registrations and cache entries. [W3C Service Workers specification](https://www.w3.org/TR/service-workers/) · [Vite plugin API](https://vite.dev/guide/api-plugin.html)

## Reproduce the checks

From ObserverAtlas, run the numerical and catalogue tests with `npm run check`. The offline proof builds two private production snapshots under a nested deployment prefix, each with a different sentinel file and entry marker. Its ephemeral server can disconnect, delay or corrupt the response for a chosen file. The normal test site, gallery and running development servers remain independent.

```powershell
node tools/offline-proof.mjs --integrated --engine=chromium
node tools/offline-proof.mjs --integrated --engine=firefox
node tools/offline-proof.mjs --integrated --engine=webkit
```

Each proof first verifies the absence of a registration or named cache before the reader chooses to save. It stops the browser, reopens the same persistent profile, enables Playwright offline mode and disables the origin server. It checks every response length and digest, exercises the register crossing search, its nested globe, the returns catalogue, relief model, almanac and paper kit, and confirms the neighbouring challenge remains outside the atlas cache.

A short transfer is fetched once more using a fresh request. The worker still requires the exact catalogue length and SHA-256 digest before committing a file. The proof cuts a PDF short both permanently and for one attempt. The former keeps the old edition usable, and the latter recovers the verified file.

Subsequent steps simulate corruption, cancellation, successful replacement with two open editions, loss of an asset, an abandoned staging cache, explicit removal and a restricted worker environment. Chromium also tests a real storage-quota denial via its DevTools protocol. Python’s independent ZIP reader verifies and extracts the archive, then the proof launches the shipped server, requests the entry document and catalogue, downloads another ZIP from that local server and stops it. Browser profiles and running processes are cleaned up. Captures and temporary build snapshots stay in the challenge’s ignored cache.
