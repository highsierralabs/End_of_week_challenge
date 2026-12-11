# 36 · Following the published edition

Status — implemented

Owns — tools/publication-proof.mjs, references/publication/ and this plan. Depends on the finished gallery, atlas, illustrations, source tables and travelling edition.

## Goal

Start where a reader starts, at the gallery. Prove that both versions of the card lead to a working edition, that a visitor without JavaScript can still use the title plate and references, and that the downloadable copies retain their contents after delivery. Check local documentation links at the same point.

## Method

Serve a fresh private copy of the assembled gallery and the atlas under the production prefix. Repeat the same visitor path against the deployed Pages origin after release. Keep the live check read-only. Follow actual links, open an instrument, compare stable edition assets and use a ZIP reader independent of the writer. Keep all temporary files inside the ignored project cache. Pass a site URL explicitly to read the hosted edition.

## Local check

After `node tools/build-site.mjs --skip-build` assembled all 17 challenges, `node tools/publication-proof.mjs` followed the moving and still gallery card, repeated the Mars bearing, opened the constellation register and read the JavaScript-free plate. Downloaded ZIPs passed independent CRC checks. The archived HTML, asset catalogue and embedded tables matched the separately served files. All 17 comparison datasets, notes and licence files matched their listed SHA-256 digests. The hosted run uses the same entry point with `--url`.

## Acceptance

Record the local reading and download results. After Pages succeeds, repeat against the public URLs and report the observed result. A passing check describes that visit only.
