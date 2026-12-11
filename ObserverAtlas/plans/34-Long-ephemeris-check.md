# 34 · Long ephemeris check

Status — completed and verified

Owns — references/long-ephemeris/, tests/long-ephemeris/ and this plan.

## Scope

Sample the supported centuries at 97-day intervals from 2 January 1800, 00:00 UT, ending at the last cadence date in 2050. For eight heliocentric and seven geocentric targets, request Horizons vectors in the same centres, axes and correction modes as the existing thirteen-date plate. Preserve finite verified epochs and full-precision source components in a compact file accessible only to development tools.

## Acceptance

Inspect the epoch grid and returned table headers. Compute independent great-circle separation and relative range error for each target and view, recording median, 95th percentile, maximum and worst date. Check longitude wrap with signed circular differences and examine the local production motion across sampled boundary occurrences. Retain the existing sampled comparison budgets of 60 arcseconds heliocentric, 90 arcseconds geocentric and 0.1% range. Report any larger discrepancy, its cause if identified and the limits of sparse sampling. A deterministic offline test must reproduce the report. No runtime changes are planned.

## Result

Retrieved fifteen full vector series from Horizons. The 946 midnight epochs extend through 22 December 2050, totalling 7,568 heliocentric and 6,622 geocentric positions. Every angular and range comparison passed the original budgets. The observed largest angular differences were 33.726″ heliocentric for Mercury and 22.426″ geocentric for Saturn. The largest relative distance differences were 0.010636% heliocentric for Mercury and 0.015752% geocentric for Jupiter. The offline test reproduces every dated maximum and quantile and checks a local crossing of the angular origin for each series. The overlapping 2 January 1800 vectors also reproduced the interactive reference exactly.

A private production build excluded the reference payload from its offline catalogue and reference-table ZIP inputs. Its temporary output was removed. The typecheck and 102 atlas tests passed. The development data cannot establish accuracy between epochs. [Methods](../references/long-ephemeris/README.md) · [Per-planet results](../references/long-ephemeris/RESULTS.md)
