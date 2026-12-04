# T03 · Station identity

Status: complete

Owns: src/station.js, src/station.css, src/art/**, scripts/art/**, tests/station.test.js

Depends on: T00

## Goal

Give Sable Ridge a recognizable landscape and a changed sky at dawn.

## Approach

Create original illustrated night and dawn panoramas that hold their composition on a phone. Deliver the station masthead as a self-contained component.

## Acceptance

Verify dimensions, load paths, day and night rendering and reduced-motion behavior.

## Progress

Implemented mountStation and two 1536 × 512 WebP panoramas. Night is 78,624 bytes and dawn is 87,892 bytes. Each view uses a single static image, with a dark fade to leave the title legible. Narrow screens crop toward the station.

The asset test read both WebP headers and checked file size and dimensions. The station module passed TypeScript and ESLint in isolation. A Chromium probe served the built modules and images under the production prefix. It mounted both exposures at 1250 × 220, 360 × 200 and 320 × 200, confirmed their image URLs, descriptions, dimensions, lack of animation and horizontal overflow, and saw no runtime errors. The 1250- and 360-pixel crops were inspected visually with a sample title overlay.

## Decisions

Generated an original paired landscape with the built-in image generator. The composition brief asked for two registered, text-free gouache field illustrations of the same remote high-desert station, viewing a radio mast, two detector sheds and an amber-windowed building from across sagebrush. Night uses mountain-blue shadows and fine stars; dawn introduces apricot along the ridge. The two panels were separated and encoded as WebP for delivery. The scenery depicts the fictional station and supplies no measurement evidence.
