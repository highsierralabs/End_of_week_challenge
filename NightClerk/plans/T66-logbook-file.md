# T66 · Carry a private logbook between devices

Status: complete

Owns: src/transfer/**, the shelf source passed to mountTransfer, scoped tests and browser checks

Depends on: single-shift transfer, the bounded twelve-night shelf, guarded import and private-memory fallback

## Goal

Save several local nights together. Opening the logbook file shows the nights it holds, then resumes only the one the visitor chooses.

## Approach

Use a bounded versioned JSON envelope around validated individual shift payloads. Determine night identity by public edition and seed. Include the active draft even if its latest edits are only in memory. Read the current shelf when saving and keep the export free of storage writes. Preview only public codes and signed counts, then send the chosen shift to the existing guarded import. Preserve the legacy single-shift file format and its confirmation flow.

## Acceptance

Test all five editions sharing a seed, a full twelve-night archive, full-length Unicode notes, count and byte limits, invalid entries, duplicate identities, blocked storage, quota fallback, conflicting signed histories and later local progress. Exercise a real download and a fresh, installed 320 px offline desk. Observe actual state before preview, after cancel and after opening one night. Confirm existing single-shift transfers still work.

## Progress

The transfer disclosure offers a private logbook download when this tab can read at least two local night identities. The file contains the active desk and up to eleven other recent nights. Each entry uses the existing validated single-shift projection. The envelope permits 2–12 unique edition/seed identities and at most 128 KiB of UTF-8 JSON. The legacy single-file limit remains 16 KiB. Malformed members and duplicate canonical IDs invalidate the entire collection.

Export reads the shelf at the moment of download and freezes the payloads by value. The active draft takes precedence over an older copy with the same seals. A newer stored signature can enter the file only if it preserves the active draft. Divergent sealed branches raise an explicit error. The preview lists just the public night code and signed count for each entry. It begins with no selected night and requires a separate open action. One selected payload goes through the existing guarded single-shift import.

On a production build, a quota-limited desktop saved twelve nights, including a full-length 280-code-unit Unicode draft whose persistent shelf copy still had its older text. A fresh, installed Chromium desk at 320 px and offline opened the archive twelve times. Each confirmation restored only the selected night. All five editions with the same numeric seed remained distinct. Preview, cancel and invalid-file handling left browser storage unchanged, and competing or older signatures were rejected. A separate browser context with local storage blocked exported its two in-memory nights, including the unfinished active-desk note from before switching.

Unit checks exercised max-length Unicode/control characters, independent payloads, duplicate and malformed members, unknown fields, both byte limits and the twelve-night cap. The existing single-file transfer browser check also passed, including genuine stale-tab signature and preview races. The shared source gate passed with 135 tests. Phone and offline conditions were browser-emulated.
