# Reading the finished atlas

The guide contains the main wheel and seventeen further destinations. Its three routes operate the real paper controls. Each route can return to the original date, planet and orbital framing. The Venus route sets an 80 arcsecond eyepiece field. The scale route puts Jupiter beside Earth even if a reader previously left the cabinet on a different specimen. The handling sheet also links the independent reference archive.

## Production checks

- `node tools/reader-proof.mjs --all` visited every listed destination and completed all three routes in Chromium, Firefox and WebKit. It used reduced motion, a 320-pixel exit and a saved Jupiter observation on 24 March 1991.
- `node tools/edition-proof.mjs --all` exercised Mercury through Neptune across eight dates from 1800 to 2050. Each journey opened the constellation register and globe, adopted an almanac row and checked the main clock and planet. The proof covered inner/outer framing, the Earth observer page, nested dialogs, a phone-width trip from the clock to the chart, and the read-only plate with JavaScript disabled. It saw no external request or service-worker registration during those visits.
- `node tools/access-proof.mjs` and `--narrow` ran axe-core 4.14.1 on 22 screens at 1366 and 320 CSS pixels. The selected WCAG A/AA rule tags reported no violations in the inspected Chromium, Firefox and WebKit views. WebKit’s original 21-pixel fold tab was enlarged to 28 CSS pixels, then checked at both widths in all three engines. A one-pixel layout tolerance accommodates fractional SVG and border rounding.
- `node tools/access-keyboard.mjs --all` verified skip controls, nested focus return, names, narrow-window close controls and a native eyepiece date in all three engines. Focused controls are brought below the sticky header when travelling by keyboard. A pointer press does not shift the paper out from beneath a click.
- `node tools/lazy-proof.mjs --all` delayed an instrument fetch, closed and reopened its sheet, then refused a different module. The main clock remained usable. The magnified wheel selected its higher-resolution portraits.
- The [independent publication reading](../review/README.md) included a slow network, disabled WebGL, a 320-pixel touch view, instrument values and printed files. It led to a corrected diameter label.

The release field batch ran 64 invocations. Sixty-two passed in the complete pass. Two checks read browser state before the requested interaction had settled. After correcting the proof scripts, the keyboard route passed in all three engines and the Firefox chart route passed again. Twenty additional Firefox visits picked the intended star. The offline save, cold restart, update, deliberate short-transfer rejection and repair checks passed in all three engines. A subsequent 109.6-second endurance visit released all 12 WebGL contexts and 24 workers it opened.

The assertions inspect the static production application on a private server below a nested path. They are repeatable browser checks. They cannot certify a screen reader, a physical printer or a particular handset.
