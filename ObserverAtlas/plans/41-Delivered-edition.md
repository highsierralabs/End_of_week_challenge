# 41 · Testing the edition a reader actually receives

Status — implemented and locally verified

Owns — the optional complete-offline visit in tools/publication-proof.mjs and this plan. Depends on the archived field set, offline catalogue and completed gallery.

## Purpose

A successful local service-worker test cannot show what the production host sends. Follow the same path on a private assembled site and on Pages. Have an isolated browser opt into the edition, disconnect it, reopen the book and use an instrument. Verify the contents served from the cached edition against the catalogue, including the new PDFs, and verify the dated print set against its tracked original.

## Acceptance

The normal gallery visit still leaves storage alone. The optional deep check starts without a worker, saves the complete edition with the actual button, disables the context’s network, reloads the book and validates its files. Close the isolated browser context when finished. The host is only read.

On the assembled edition, the instrument reopened offline under its service worker. The register worked on 29 February 2024. All 110 catalogue members, totalling 9,216,245 bytes, matched their SHA-256 digests. Both published PDFs matched the tracked originals and the files in the travelling ZIP. A live run takes the gallery URL via `--url` and repeats these checks with `--deep`.
