# T21 · Release verification matrix

Status: planned

Owns: scripts/qa/compatibility.mjs, scripts/qa/performance.mjs

Depends on: T18

## Goal

Check behavior outside the development browser and under constrained network/device conditions.

## Approach

Run full representative shifts in additional installed browser engines. Measure production payload and event interaction under explicitly documented conditions. Check font scaling, forced colors, blocked media, multi-tab recovery, and direct deep links. Record verifiable outcomes and limits.

## Acceptance

Test real candidate production routes on available Chromium, Firefox and WebKit and audit desktop and handset-sized viewports. Reproduce reported gaps before fixing. Do not claim physical device testing from emulation.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.
