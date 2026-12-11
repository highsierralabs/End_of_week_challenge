# 11 · Impressions

Status — complete

Owns — src/impressions/, tests/impressions/, tools/impression-proof.mjs and plans/11-Impressions.md. Lead handles navigation entry.

Depends on — 01–04

## Goal

Let visitors keep a meaningful dated observation as a self-contained antique atlas plate.

## Approach

Compose a print-native bookplate with exported fine linework, true planet and star positions, engraved planet portrait, two dates or a specimen note, a scale key and unobtrusive attribution. Export portable SVG, a high-resolution PNG and a one-sheet browser print. Offer a restorable link preserving UTC and selected target and label what travels. Use no external upload or font at viewing time.

## Acceptance

Open exported SVG offline under a new browser context, inspect dimensions and visible images, check PNG and print rendering, confirm valid deep links and hostile or malformed notes safely treated as plain text.

## Progress

The Printing Room makes a one-sheet dated impression with a rebuilt instrument and star map, an optional private note, two inks and a portable link. SVG art and four font faces are embedded. Chromium, Firefox and WebKit each exported a 4410 × 3045 PNG and reopened the SVG offline with no secondary HTTP requests. A markup-like note remained text. The print action supplied a separate document and Chromium rendered exactly one A4 landscape page. No physical printer was tested.

## Decision log

Use the first-edition instrument, checked positions and established paper vocabulary.
