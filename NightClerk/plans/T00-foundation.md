# T00 · Foundation

Status: complete

Owns: package*.json, tsconfig.json, eslint.config.js, scripts/build.mjs, scripts/serve.mjs, src/core.js, src/types.d.ts, tests/core.test.js

Depends on: none

## Goal

Set the common record shape, standing orders, deterministic random source and shift persistence.

## Approach

Use runtime validators around persistent data. Build local modules into the nested Pages route.

## Acceptance

Run unit tests, lint, type checks, build and a nested-path server probe.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Browser-native ES modules keep the signal generator and the checks on the same implementation.

The deterministic stream, five-slot save validation and graceful storage fallback passed the foundation checks. The production prefix returned the actual core module.

## Revision 2 · Case provenance

The optional internal storyKey connects a slip with its authored instrument records. Keep this key out of visitor-facing HTML and shared links. The seed remains the public night identifier.

## Revision 3 · Optional margin and edition

Status: planned. Accept valid bounded annotations that cite evidence already opened, and an optional comparison edition. Keep existing saves with no optional fields usable. Check invalid and legacy shapes before rendering.
