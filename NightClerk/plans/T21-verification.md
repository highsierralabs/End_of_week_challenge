# T21 · Release verification matrix

Status: complete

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

Six full shifts passed in Chromium 156.0.8078.4, Firefox 157.0 and WebKit 27.2 at 1280 and 320 CSS pixels. All three recovered a stale tab and reloaded dawn. Chromium exercised forced colors and 200% text. Before packing: three cold, 4× CPU, 1.6 Mbps, 80 ms localhost trials transferred 333,388 body bytes in 52 responses. Median desk frame 2,249 ms; next-slip frame 64 ms. These are emulated measurements.
