# Proof of the paper volvelle

## The printed instrument

The three one-sided sheets share a 190 × 254 mm artwork rectangle. The print command centres it on A4 (210 × 297 mm) or US Letter (215.9 × 279.4 mm). Each standalone SVG carries its dimensions in millimetres. The base, hands and setting card can be saved separately. The engravings are embedded PNGs. The IM FELL English and EB Garamond typefaces and their SIL Open Font Licenses travel inside each SVG.

The printed hand for each world has one continuous cut outline. A 2 mm marked hole sits at the real pivot of an 11.6 mm hub. The pointer lengths from pivot to planet centre are 16, 24, 32, 40, 48, 56, 64 and 72 mm, in order from Mercury outward. The base prints circles at those same radii. Each 7.4 mm planet tip has 0.6 mm of nominal clearance from its neighbour at an exact conjunction. Neptune belongs at the bottom, Mercury at the top. A single-edged, 79 mm setting rule reaches the one-degree divisions. Its sighting edge extends along a line through the physical pivot.

Sheet I stays whole. Sheet II supplies the eight hands, rule, Sun collar and two optional washers. Sheet III gives the stack order, setting instructions and eight dated bearings. Use card accepted by the printer or mount the sheets on light card, open the centres to fit the fastener and leave enough clearance for the layers to turn. The assembled browser proof also lets the visitor turn each hand and the setting rule independently. Moving the paper proof leaves the dated setting table tied to its astronomical instant.

## Checking the angles

The setting table uses geometric heliocentric longitude on the fixed J2000 ecliptic. Counterclockwise longitude starts at the right-hand zero on the paper base. Longitudes are rounded to a tenth of a degree in the table. A second column rounds to the nearest one-degree mark on the dial. The 12 signs label equal longitude divisions, and the track spacing and printed globe sizes are schematic.

At 00:00 UTC on 8 December 2022, independently downloaded JPL Horizons heliocentric ecliptic vectors give the following longitudes using the angle of the vector’s x and y components. Each program result was checked directly before rounding and again through its drawn polar position. The largest absolute longitude difference in this eight-world check was 0.003603° for Neptune. [JPL fixture and source recipe](../sky/README.md)

| Planet | Horizons longitude | Setting card | Nearest mark |
|---|---:|---:|---:|
| Mercury | 310.937720° | 310.9° | 311° |
| Venus | 282.561415° | 282.6° | 283° |
| Earth | 75.544213° | 75.5° | 76° |
| Mars | 75.660472° | 75.7° | 76° |
| Jupiter | 9.990866° | 10.0° | 10° |
| Saturn | 325.198458° | 325.2° | 325° |
| Uranus | 46.910194° | 46.9° | 47° |
| Neptune | 354.207336° | 354.2° | 354° |

## Checking the paper

The geometric checks are in `tests/paperkit/geometry.test.ts`. The browser proof snapshots the sources into its own folder, makes a production build and serves it under a nested prefix on a fresh loopback port. Chromium, Firefox and WebKit each downloaded the three SVGs and reopened them with external HTTP requests blocked. In each renderer the hand cut shape contained its pivot and planet circle, and the setting rule had a straight edge through the centre line. The checks exercised independent hand movement by pointer and keyboard, workbench setting and restoration, the dated card, the print action, narrow touch and UTC subsecond retention. Standalone type and artwork stayed on the sheet.

Chromium generated one three-page A4 PDF and one three-page Letter PDF at the requested page size. Poppler rasterized the first page at 127 dpi, or five pixels per millimetre. The pixel measurements below locate the printed ink, including stroke width and raster rounding. The three A4 pages were also inspected visually after PDF rendering.

| Page size | Pages | 50 mm bar | 20 mm square, horizontal | 20 mm square, vertical |
|---|---:|---:|---:|---:|
| A4 | 3 | 50.0 mm | 20.0 mm | 20.2 mm |
| US Letter | 3 | 50.0 mm | 20.2 mm | 20.0 mm |

These measurements cover the computer-generated output. The finished card instrument has yet to be printed, cut, pinned and turned by hand. Printer scaling, stock thickness, cut accuracy, hole centring, fastener fit and friction between layers affect an actual assembly. Check the registration bar and square on paper before cutting.

## Repeating the proof

Run `node --test tests/paperkit/geometry.test.ts` from the atlas folder. Run `node tools/paperkit-proof.mjs --engine=chromium` for the print and interaction checks. That run uses Playwright, Vite, Poppler’s `pdfinfo` and `pdftoppm`. Choose `--engine=firefox` or `--engine=webkit` for the portable SVG and interaction checks in those engines. Add `--pictures` to keep the sheets and screen captures in the ignored cache. Use `--integrated` for the real Printing Room → Paper Volvelle route, return to the enclosing dialog and a changed atlas date. Everything was checked on 11 December 2026.
