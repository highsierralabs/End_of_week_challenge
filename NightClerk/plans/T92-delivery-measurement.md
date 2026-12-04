# T92 · Measure a fresh phone visit to both public entry points

Status: complete

Owns: scripts/platform/entry-cost.mjs and this plan

Depends on: T25, T46, T85, T89

## Goal

The optional-tools split was measured before the public reader, durable offline controls and later evidence editions. Establish current cold transfer sizes and time to a working first input for a phone visitor to either public route.

## Approach

Use three independent mobile Chromium contexts per route, with a 390 × 844 viewport, DPR 2, 4× CPU slowdown, 80 ms latency and 1.6 Mbps download. Measure bytes with Resource Timing, end usability at the second animation frame after the controls exist and verify a real first input. Measure the assembled compressed site, then optionally the deployed server. Report samples as local lab observations.

## Acceptance

Verify actual desk and blank worksheet input, cold loads without workers or browser cache, separate encoded/decoded byte counts and documented assumptions. Compare the current packed entry with previous cold-profile measurements only where the host encoding and fixture match. Revisit delivery if the new route performs materially worse.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

At integrated revision b872536, the assembled local gallery served gzip for text assets. The ordinary phone desk used five requests, 120,123 encoded and 293,209 decoded bytes. The usable-frame samples were 1,056, 1,080 and 1,042 ms. The Juniper public worksheet used three requests, 77,797 encoded and 214,973 decoded bytes, with usable frames at 999, 976 and 972 ms. Each visit accepted the first requested paper or worksheet decision. These are six independent localhost browser contexts with the stated imposed network and CPU settings. Public CDN characteristics, physical phone performance and other nights can differ. The program can be rerun with the published station directory URL.
