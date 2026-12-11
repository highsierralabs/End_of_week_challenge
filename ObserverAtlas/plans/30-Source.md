# 30 · Maintaining a public edition

Status — implemented

Owns — project formatting conventions and maintenance notes, final source readability pass, tools/field-checks.mjs, and this plan. Run only after components have been handed back.

## Goal
Leave source that another maintainer can read, rebuild and verify. Make specialised checks discoverable without exposing machine-specific paths or using another project’s tools.

## Approach
Apply a pinned deterministic formatter to authored application source. Preserve generated science fixtures and derivative payloads byte for byte. Write one entry point that runs a selection of dedicated production checks, documents the expensive sets, and closes what it starts. Improve the architecture and working notes to match the finished edition.

## Acceptance
Run format verification, type and model tests, production build and browser smoke after formatting. Inspect diffs for any changed data semantics or source attribution and verify the repository release gate still accepts the final site.

## Verification

`npm run format:check`, `npm run check`, `npm run build` and `npm run smoke` passed on the formatted edition. Generated numerical JSON was excluded. `node tools/field-checks.mjs --help` lists the independent browser suites by instrument and by type of check. The release runs the repository-wide gate separately.

## Decision log
Formatting is separate from instrument behavior. Generated ephemerides and catalogue bytes retain their original verification paths.
