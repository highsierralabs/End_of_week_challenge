# The Westward Passage of Mars

The [A4 field set](../../public/field/mars-a4.pdf) and [US Letter field set](../../public/field/mars-letter.pdf) are the 8 December 2022 edition. Print one-sided at actual size. Sheets I to III are the working volvelle from the Printing Room. Sheet IV is its facing sky chart. Use its two turning points to trace the apparent motion, then compare the dated geometric bearings in the reading below it.

## Reproducing the paper

Run `npm run build` and `node tools/paper-edition.mjs` from the atlas folder. The exporter opens a private copy of the real production atlas, captures the expanded star chart and asks the live kit for its millimetre-scaled print source. It renders the four pages through Chromium and checks them with Poppler and Python’s pypdf. Rebuild the project afterwards to package changed PDFs. These are optional downloads from the Printing Room, included in the travelling ZIP and the opt-in complete offline edition. The opening wheel does not fetch them.

Both editions contained four correctly sized pages. The 50 mm test rule on Sheet I spanned 50.12 mm in the A4 raster and 50.20 mm in the US Letter raster at 254 dpi. The dark stroke includes the marks at the endpoints. Page IV’s text, dated labels, bearings and catalogue attribution were checked, and each page was rendered for visual inspection. Rebuilding on a different date can change the PDF creation metadata.

These are digital prepress checks. Measure your own printed rule. The [kit’s construction notes](../paperkit/PROOF.md) explain the hub, washers and clearances. The wheel uses schematic track spacing. A true-scale Earth-to-Mars sight is available in the digital atlas.
