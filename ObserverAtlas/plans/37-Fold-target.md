# 37 · The star leaf’s closing tab

Status — implemented and verified

Owns — the size and placement of the existing fold control in src/spread/atlas.css. Depends on the finished two-leaf spread and its opening-view accessibility proof.

## Finding and approach

The wide WebKit opening reported only 21 CSS pixels of safe clickable height on “Fold leaf”. Enlarge its actual button box and keep its centre close to the printed caption. Check the opening at desktop and phone widths across all three engines, including the working fold and reopen sequence.

## Results

The actual button measured 28 CSS pixels high at widths of 1366 and 320 in Chromium, Firefox and WebKit. All six opening screens passed the selected axe rules. Clicking the button closed the leaf, and its opener restored the expanded state in all six visits.
