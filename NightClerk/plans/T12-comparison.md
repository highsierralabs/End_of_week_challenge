# T12 · Comparison nights

Status: complete

Owns: src/comparison/**, tests/comparison.test.js

Depends on: T00, T01, T04

## Goal

Give returning visitors fresh problems where the measurements themselves decide the call.

## Approach

Create an optional five-slip comparison shift. Derive hut traces, Juniper observations, clock marks, gates, test results and the day crew assessment from one seeded physical record per slip. Use fictional instrument response, explicit timing tolerances and a transparent standing order. The default duty shift remains intact. Return ordinary Slip records with four checks; add optional self-contained exhibits for each. No external assets.

## Acceptance

Properties across at least 500 seeds: records deterministically explain their ruling, all dispositions occur, uncertainty intervals and units agree, false matches and missing information appear, and all fields are valid. Verify the desk can render the shift at 320px.

## Progress

Implemented five independently generated comparison problems: clock transfer, switch rise and release, beat accounting, range calibration and aperture coverage. Each has four instrument returns with tables. The time and exposure plots use the same records as their tables and the two main strips. The day crew explains the numeric result and replies to the call the visitor actually signed.

Seven comparison tests passed. A second solver using only the visitor-visible tables reproduced all 3,000 rulings across 600 seeds. All five problem families produced all three possible dispositions. Additional checks cover inclusive thresholds, incomplete inputs, replay, partial exposure, archive loss, repeated out-of-range readings, unit conversion, physical sample alignment and seed bounds.

Chromium displayed the actual desk and recorder components in a source fixture at 320, 390 and 1,260 px. All five slips and twenty exhibits fit each width without horizontal overflow or script errors. The 320 px exposure worksheet was visually inspected. The full project check passed with 56 tests at this unit boundary.

## Decisions

The classifier operates on measured values and acquisition paths. A clock match must hold for the whole stated uncertainty band. A missing record does not imply a quiet field. Unmasked live trials use an independent input meter. Routine acceptance before each slip allows a fresh interval on a working module after a previous recorder fault. The comparison code imports no original duty incidents.

Verified its normal visitor entry point and end-to-end handover at 320 CSS pixels. The nested-route smoke confirmed all five signed rulings, all twenty exhibits, an active-shift reload, export, sharing and return through the logbook.

## Revision · First-visit comparison evidence

Status: complete.

The blind C-00SABLE phone shift exposed an equal-range premise, an ambiguous patch-bay route and four near-identical watch replies. Describe range settings without assuming they differ. Label the possible routes and the route selected during this event. Put the case’s calculated comparison beside the response to the signed call at dawn.

Acceptance: replay C-00SABLE, verify both 3 div/mV settings and the isolated key route, and check that all five dawn replies give their own measured evidence for every signed disposition. Run the existing 600-seed visitor solver, type/lint and unit checks. Preserve generated identities and check the changed-path scope.

The range slip now explains how to use each setting. The clock slip labels the key route selected during the event and gives the possible patch-bay routes separately. Each comparison dawn reply opens with evidence from that slip and closes with the crew response to the signed call.

The C-00SABLE regression checks the two settings, the isolated connection and five distinct measured findings across all three possible signatures. TypeScript, ESLint and all 60 tests passed, including the independent solver across 3,000 rulings. A 390 × 844 touch Chromium replay on the nested route used the revised comparison modules with the existing build, matched all five calls and showed each measured finding on the dawn cards. The document width at dawn was 390 px. The revision changes two comparison source modules, their test and this plan.
