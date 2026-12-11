# Opening the instrument

The measurements below are from a 1366 × 768 CSS-pixel Chromium page with a fresh context and a private production copy served under the repository prefix. The first pass included the original full engravings and eagerly bundled cabinet and printing code. The second pass also included entry points to the new globe, catalogue of returns and offline edition. The instrument was paused on its opening date in both passes.

| Resources fetched before opening any drawer | Earlier build, bytes | Deferred build, bytes |
|---|---:|---:|
| JavaScript | 416,293 | 288,040 |
| JavaScript, local gzip level 9 | 163,723 | 115,027 |
| CSS | 68,654 | 32,130 |
| CSS, local gzip level 9 | 16,895 | 8,964 |
| Images | 749,552 | 285,988 |
| Fonts | 207,284 | 207,284 |

The harness sums response bodies after the network goes idle. The gzip column applies Node’s gzip to each response. It is an estimate of compressed body size and excludes HTTP headers. These are two development snapshots, not a measured download time or a universal device benchmark. On the finished field edition, the opening requested 308,440 bytes of JavaScript (121,935 bytes with local gzip level 9), 36,909 bytes of CSS (10,266 bytes with gzip), 285,988 bytes of images and 207,284 bytes of fonts. Neither field PDF was requested on the opening spread. Visitors can fetch one paper size separately or save the complete travelling edition. Run `node tools/loading-proof.mjs` to repeat the opening measurements.

The wheel uses small derivatives of the same engravings at normal magnification. Zooming to 1.5× or using a device pixel ratio above 2.4 selects the original planetary plates. Corner vignettes offer responsive 320- and 627-pixel sources. Detached impressions and the three-dimensional instrument retain their original art.

The folded paper studies, transit data, print code, 3D stage and illustrated guide can be requested separately. Reader notes and bench settings stay on the sheets designed to hold them. The Two Sights bench is remounted for a fresh comparison. A delayed load cannot mount a closed sheet. If an import fails, the first spread keeps working and offers a dated reload inside the affected drawer.

Run `node tools/lazy-proof.mjs --all` for fetch interruption, recovery, a refused module and high-resolution zoom. `node tools/reader-proof.mjs --all` exercises guide visits and restores the original observation after each complete itinerary.
