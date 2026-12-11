# 27 · Saturn’s ring plane

Status — implemented and verified through the integrated cabinet

Owns — src/saturn/, tests/saturn/, references/saturn/, tools/saturn-proof.mjs and this plan. The lead provides a native modal and an entry from the cabinet.

## Experiment

Turn a dated ring model from a wide opening to an Earth ring-plane crossing. Compare Earth’s elevation with the Sun’s elevation. Study which half of the rings passes behind the tilted globe and which half hides the near limb, identify the bounded ring zones and Cassini Division, and measure the apparent diameter and pole position angle.

## Method and acceptance

Use a published Saturn pole model, physical ring radii and oblate globe dimensions. Render north up and east left with correct physical scaling, project ellipses to the calculated Earth elevation, and distinguish the Sun’s ring-plane crossing from the Earth’s. Record distance, epoch, retarded direction and orientation conventions. Use an independent JPL Horizons verification for ring opening, pole position angle and distance across several epochs. Check geometry and chronology, look closely at desktop and phone output, test all three browser engines via a private production build, then close every process.

## Results

The cabinet opens a dated measured Earth view. Bounded C, B and A rings surround a sparse Cassini Division. The cutaway lifts a reduced globe to expose the hidden ink. A polar inclinometer, a linked date ruler over one orbit or six months, and independent Earth and solar crossing searches distinguish viewing from illumination. The position angle is east from true celestial north of date, and positive elevation shows the northern face. A 10 arcsecond scale stays fixed as Earth distance changes.

Three science tests passed. Across 33 independent Horizons rows, the maximum residuals were 0.00411° Earth opening, 0.00459° solar opening, 0.000257° north-pole position angle, 0.000428 au range and 0.000932 arcseconds globe diameter. Three crossings fell inside the independent daily brackets and within 1.41 hours of their interpolated zeroes. The 1995–96 triple, date fences, layer order and bounded annular dimensions were also checked. [Sources and conventions](../references/saturn/README.md)

Chromium, Firefox and WebKit passed fresh integrated production copies. At both wide openings, a point on the near B ring hit ring ink, a point along the far B ring hit the globe, and then hit the far ring when the globe was lifted. Other checks cover nested keyboard focus, touch, date transfer, named zone selection, 2009/2025 Earth crossings, the 2025 solar equinox, both date fences and the season scrubber. Desktop, cutaway, edge and phone captures were inspected. The shared check passed 90 tests during this unit. The plate models projected shape; actual photometry and telescope visibility remain outside its scope.
