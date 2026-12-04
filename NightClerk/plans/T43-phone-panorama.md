# T43 · Right-size the opening photograph for a phone

Status: complete

Owns: src/station.js, src/art/station-*-small.webp, tests/station.test.js, scripts/qa/panorama.mjs and limited asset copy changes if necessary

Depends on: T01, T25

## Goal

Lower first-load phone transfer while preserving the existing station framing.

## Approach

Measure current images at common widths and pixel densities. Derive responsive sizes from original delivered station work. Test which resource the browser actually downloads at each viewport and DPR, including desktop and offline.

## Acceptance

Show measured before and after bytes, visual comparison across crops, cold-cache network delivery and both exposures; keep one image request per cold opening.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

At 390 CSS pixels/DPR 2 the 1080×360 derivative reduced night from 78,624 to 33,144 bytes and dawn from 87,892 to 36,236. Thirty-two cold visits per build across three engines requested one panorama. Twenty Chromium screenshot pairs retained their framing. Desktop and high-density pairs were pixel-identical. Both phone exposures decoded offline. In the three-run cold trial the measured improvement was lower transfer; latency was similar.
