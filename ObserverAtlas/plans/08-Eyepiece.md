# 08 · Eyepiece

Status — complete

Owns — src/eyepiece/, tests/eyepiece/, references/eyepiece/ and plans/08-Eyepiece.md. Lead handles cabinet entry points.

Depends on — 01, 03

## Goal

Connect the phase and proportions studies through a dated set of discs a visitor can measure.

## Approach

Build a hinged comparison plate with a real angular ruler and up to five pinned, dated observations at one angular scale. Play or drag through a Venus apparition and see the planet grow into a crescent. Preserve manual bench settings when returning, and label modelled size, limb orientation and projected phase. Include a repeatable measuring action and a useful paper record. Use actual mean diameters plus ephemeris distances and dates; no false precision.

## Acceptance

Test angular size, phase geometry, consistent scale across pins, dates, controls and local-only records. Compare an apparition with an independent source. Inspect interaction on small and wide screens and support keyboard measurement.

## Progress

The working eyepiece opens with a dated Venus disc and two labelled reference slips from its 2024–25 apparition. A visitor can move through UTC dates, change magnification, roll the brass screw, drag either measuring wire, check the reading, pin up to five observations, compare actual and measured diameters, and save the array as a standalone illustrated SVG. Seven planets are available. The cabinet’s specimen and bench settings are independent of this study.

Five geocentric Venus samples from JPL Horizons gave a maximum discrepancy of 0.0027 arcseconds in angular diameter and 0.01199 percentage points in illumination. The reproducible query, definitions and limits are in references/eyepiece/SOURCES.md. The unit tests also cover tangent geometry, the calibrated wire spacing and ruler, date limits and storage decoding.

The integrated edition also passed Chromium, Firefox and WebKit. The narrow-touch caliper check allows one physical CSS pixel of input quantization at the selected magnification, plus half a readout increment. Independent private production fixtures passed under a nested Pages path in Chromium, Firefox and WebKit. The checks exercised the screw grip, wire control and date replay, recalls, field clipping, five-slip limit, reload, touch operation at a 360-pixel viewport, files containing embedded images and fonts, and reopening the SVG with secondary HTTP requests blocked. Desktop, narrow and saved-plate screenshots were inspected. Reproduce with `node tests/eyepiece/browser.mjs --engine=chromium`, using `firefox` or `webkit` for the other engines. Pass `--integrated` after the atlas entry is connected to test through the actual cabinet.

## Decision log

Every blue slip spans the same 80 arcseconds. Each exposure is calculated for 00:00 UTC at the centre of Earth, using the JPL mean radius and ephemeris distance for a spherical globe. The bright limb faces right to make comparisons easier. A dark outline lets the visitor set the measuring wires even across a crescent. The eyepiece magnifies independently. The pinned slips remain on the device, grouped by planet and date, and the SVG can be read offline.
