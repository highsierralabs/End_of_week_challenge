# 19 · Credits for detached plates
Status — complete

Owns — src/press-credits/, tests/press-credits/ and this plan. The lead adjusts existing SVG writers and proofs.

## Goal and approach
A downloaded plate can travel without the rest of the site. Keep full typeface licences alongside the embedded fonts in every detached SVG and link the source catalogue wherever its points are reproduced. Filter XML-disallowed characters in the reader’s margin note while preserving Unicode and punctuation.

## Acceptance
Parse exported SVGs offline. Verify type families, OFL notices, catalogue address, attribution and licence survive. Test XML special characters, emoji and invalid scalar values, and measure each downloadable print at its existing dimensions.

## Progress
Detached atlas and eyepiece plates parsed with the complete font licences in Chromium, Firefox and WebKit. The atlas SVG opened offline without network requests and its margin note survived as text. Its large PNG measured 4410 × 3045. The Unicode unit test covers forbidden controls, unpaired surrogates and valid supplementary characters.

## Decision log
The metadata is machine-readable and does not obscure the engravings.
