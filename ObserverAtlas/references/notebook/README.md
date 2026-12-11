# The Observer’s Notebook

## Filing and keeping a reading

Open **My observing book** in the Printing Room. Its current observation follows the atlas date and planet. An observer name or marginal note already written in the Printing Room is copied into the draft. **File current moment** creates an entry. The index starts empty and grows only when the reader files or imports something.

Select a leaf to edit its observer and note, inspect its sky, return to its exact UTC millisecond, remove it, or print it. **Save edits** commits the writing. Pending edits are held while switching leaves in the open book. Undo restores removed entries in reverse removal order while this notebook remains open. **Return to this moment** sets both the shared date and world and takes the reader back to the instrument.

The browser stores entries in IndexedDB under a database name specific to this atlas path. Each change reads and writes in one transaction. Concurrent filings merge. When two windows edit the same record, the second stale edit is filed on a separate leaf with its original observation date. A stale deletion asks the reader to inspect the newer entry. If storage is denied, unavailable, full or unreadable, the notebook displays **Session only** and allows export. A session copy survives closing and reopening the notebook on the same loaded page. Reloading or leaving that page can discard session-only entries. Clear site data to erase browser storage. Notebook text is kept out of URLs.

## Exchanging a private book

**Export notebook JSON** saves all filed entries. **Import JSON** validates the complete document before merging it. Each entry carries an identifier, its original identifier, an exact UTC instant, the planet, observer and note. Exact reimports are skipped. Different text under an existing identifier remains as a second record. This preserves divergent copies while making repeated imports idempotent. Normal export and import preserve deliberate separate filings.

Version 1 accepts up to 1,000 entries within an 8 MiB portable JSON file, observer names up to 120 characters and notes up to 4,000 characters. UTC strings must be canonical ISO dates inside the atlas range. A malformed date or repeated identifier within a file rejects the whole import. Free text is always inserted as text or escaped into a script-free document. Personal notebook data is never included in the site’s portable ZIP or versioned service-worker asset catalogue. Export the book separately to carry it with the atlas.

## Measuring and printing

File the same planet at a second date, select either record and choose the other in **Lay two sightings together**. A always denotes the earlier instant and B the later one. The signed change is the shorter difference in apparent geocentric ecliptic longitude B minus A, normalised to [−180°, +180°). Positive is eastward. Great-circle separation is the unsigned angle between the two J2000 equatorial sight directions. These two endpoint measures do not accumulate intermediate travel.

The diagram uses a stereographic field centred between the two directions, with east left and north up at the centre. The small ruler is calibrated at that centre. The plotted stars are fixed J2000 entries from the atlas’s HYG 4.1 catalogue. The named comparison star is the nearest named catalogue entry to the earlier sight. The page reports its angular distance from both positions. Earth records use heliocentric ecliptic longitude, latitude and radius, since the observing station has no Earth-centred planetary sight. [Project ephemeris and HYG provenance](../sky/README.md) · [Atlas stereographic projection](../register/README.md)

**Print this record** prepares a self-contained print document with the observer’s words, the calculated positions, UTC dates, frame and units. A paired reading also records both endpoint coordinates, both observers’ notes, the fixed reference star and the two angular measurements. **Download readable record** saves the same static HTML with inline vector drawing and styles. It opens directly from a file without a network connection. JSON keeps the dated recipe and writing. The HTML captures the numerical readings from the edition used to prepare it.

## Verification

From ObserverAtlas, run the following commands.

```powershell
node --test tests/notebook/model.test.ts
node tools/notebook-proof.mjs --engine=chromium
node tools/notebook-proof.mjs --engine=firefox
node tools/notebook-proof.mjs --engine=webkit
```

The browser proofs use private production builds at a nested path. They exercise draft transfer, explicit filing, concurrent divergent edits in separate tabs, malformed JSON, conflict-preserving import, export to a fresh profile, deletion and undo, narrow layout, printed output, literal markup, local-storage denial, a fresh offline tab and the actual main-clock handoff. Chromium additionally renders the standalone reading as an A4 PDF and checks the current-observation label with axe. Browser and server lifetimes are confined to each proof.
