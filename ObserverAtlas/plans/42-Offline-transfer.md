# 42 · Large files in a replacement edition

Status — implemented and verified

Owns — the response fixtures and diagnostic reporting in tools/offline-proof.mjs, plus the size-integrity message for a downloaded member in src/offline/worker.js. Depends on the complete offline edition including the four-sheet PDFs.

## Finding

A Firefox refresh after a deliberate cancellation rejected the first 2.5 MB field PDF because the received length differed from the catalogue. The validated previous edition remained available. The proof server had sent generic octet-stream and no declared length for these PDF files. Reproduce with realistic response headers, report the affected path and byte counts, and distinguish a transport problem from a catalogue or integrity defect.

## Acceptance

Check a cold save, cold restart, cancellation, corrupted data, atomic replacement and repair in Firefox. Preserve integrity validation for each member. Check Chromium and WebKit on the same final files. Do not accept a partial body.

## Result

With declared lengths and a PDF content type, Firefox still delivered a zero-byte first body after the connection returned. The private server saw repeated range requests. This occurred both with browser network emulation and with disconnection enforced only at the origin. A single fresh request after a size mismatch recovered the verified bytes. Persistent truncation still rejects the replacement, and an unrelated hash mismatch is never waived. All three engine proofs passed with deliberately short replies, an atomic update, cancellation, cold restart, corruption and repair.
