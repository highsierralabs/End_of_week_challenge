# T67 · Launch the saved station from a home screen

Status: complete

Owns: local Web App Manifest, station icon PNGs, their reproducible creator, minimal desk head metadata and scripts/qa/home-screen.mjs

Depends on: T34, T56, T59

## Goal

Give a returning visitor a recognizable station shortcut that opens the current local shift from the project directory on either hosted route.

## Approach

Use the station's existing amber-on-dark mountain emblem for locally rendered launcher artwork. Provide ordinary and maskable icon purposes and an opaque Apple touch icon. Check a path-relative start URL, manifest identity and scope against real browser processing at two nested mount points. Keep the launch descriptor free of seed, signatures and notes. Preserve the existing visitor-controlled offline installation.

## Acceptance

Read Chromium's processed manifest and installability diagnostics from temporary browser contexts. Verify that the launch reaches a partly signed shift after an offline reload and that ordinary startup registers no service worker. Check decoded PNG dimensions, opacity, maskable foreground bounds and small-size rendering. Document browser and hosting limitations separately from observed results.

## Progress

The desk now links a local manifest and a 180 px Apple touch icon. The manifest publishes two ordinary icons at 192 and 512 px and a separate opaque 512 px maskable icon. The creator decodes the original vector at its target raster dimensions. Regenerating all four files twice with the pinned Chromium produced identical bytes. Inspection at 32 and 48 px and under circle and rounded-square masks retained the two amber peaks. Native pixel checks in Chromium and WebKit verified dimensions, corner alpha for ordinary icons, complete opacity for maskable and Apple artwork and the maskable foreground bounds. The mask test uses the 40% radius specified by the [Web App Manifest maskable icon safe zone](https://www.w3.org/TR/appmanifest/#icon-masks).

A fresh production build was mounted under the repository Pages path and a differently named three-level mirror directory on the same loopback origin. Chromium's processed manifest reported the correct start URL, scope and distinct identity in each directory, standalone display, and zero manifest or installability errors. Both paths returned to a partly signed night, its current slip, prior signed call and private pencil note from a new offline tab at the bare launch URL. Playwright WebKit also reopened a different partially signed posting offline on the mirror. Ordinary entry created no worker registration. The existing logbook opt-in installed the local assets.

Run `node scripts/media/home-icons.mjs` to regenerate artwork. Run `npm run build` and `node scripts/qa/home-screen.mjs` for the browser check. It runs with the release diagnostics. On a fresh build with the final T65 bootstrap, the manifest diagnostics, Pages portability check and Chromium/Firefox/WebKit startup recovery regressions passed. The source gate passed TypeScript, ESLint and 135 Node tests. The tests use temporary browser contexts and launch the browser-processed URL in the same storage context. Native launcher installation and storage transfer into a separately provisioned OS app container were outside the observed checks.

## Decisions

The public descriptor uses relative `./` for start URL and scope. Its ID inherits the resolved launch URL. A Chromium control manifest with an explicit nonempty `id: "./"` resolved that ID to the origin root while its start and scope remained in the Pages directory. The manifest processing algorithm defaults the ID to the resolved start URL and resolves a supplied nonempty ID against the start origin. Inheriting the ID gives each deployment its own scoped identity without a build-time hostname or directory. [Web App Manifest ID processing](https://www.w3.org/TR/appmanifest/#id-member)
