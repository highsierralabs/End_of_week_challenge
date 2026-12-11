# 33 · Reference tables for the reader

Status — complete

Owns — src/sources/, tests/sources/, tools/tables-proof.mjs and this plan. Lead adds a Guide link and the Vite build hook.

## Goal
Let a curious reader take home the exact star catalogue and numerical comparison samples behind the printed plates. The reference data should be useful and attributable without a network connection.

## Approach
Package a deliberately limited list of public source data, units, licences and reproduction recipes from this edition. The build emits a static ZIP beneath the atlas prefix. A guide entry explains the distinction between the original independent reference vectors and the atlas’s own filtered catalogue or interpolated transit data. The offline edition includes the same archive.

## Acceptance
Extract the ZIP with an independent archive reader. Compare every archived data member to its tracked source bytes, verify the star count and full attribution, and exercise download from the actual guide. The package must contain no unchecked workspace files or absolute paths.

## Progress
The actual guide download opened as a 110,826-byte ZIP in the tested build. Python’s independent ZIP reader verified CRCs, every listed source byte and SHA-256, all 3,783 star rows and the 13 position epochs. The 17 public inputs include the full CC BY-SA 4.0 text and maintain the distinction between reference observations and interpolated transit data.

## Decision log
A small set of re-verifiable tables is easier to use than a full source-code snapshot. The public repository remains the home for the complete implementation.
