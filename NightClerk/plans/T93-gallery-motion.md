# T93 · Honor reduced motion on the challenge’s lead image

Status: verified locally

Owns: README.md lead image, scripts/qa/readme-pictures.mjs and this plan

Depends on: T06, T86

## Goal

The root gallery offers a still to people requesting reduced motion. The challenge README directly requested an animated GIF in every profile, although a matching captured still already exists.

## Approach

Use a responsive picture at the top of the challenge README. Select the existing genuine station card for reduced motion and keep the required demonstration clip as the normal source. Use alternative text applicable to either source.

## Acceptance

Inspect which image is actually requested in desktop and phone viewports with and without reduced motion. Preserve the gallery media files, lead clip and keyboard-accessible play link. Verify the rendered public README after the release.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The same README picture markup was served over local HTTP and opened by Chromium, Firefox and WebKit at 320, 640, 641 and 1280 px with both motion preferences. All 24 contexts decoded the expected two assets and the server saw only those two image requests. A reduced-motion reader received the captured JPEG, and ordinary motion selected the demonstration GIF. The compact phone crop and wide montage still switched at 640 px. Public GitHub rendering is inspected after release.
