# Gravitational Wave Open Science Center: the records used

Address: https://gwosc.org/eventapi/json/allevents/ (the all-events list, JSON).
Retrieved: 2026-12-04. Only the fields below are kept; the file itself is not.
Masses are in the source frame, in solar masses; distances in megaparsecs. "+a/-b" are the
record's `_upper` and `_lower` fields (90 percent credible intervals).

| Record | Catalogue | Primary mass | Secondary mass | Final mass | Total mass | Luminosity distance | Redshift | Effective spin |
|---|---|---|---|---|---|---|---|---|
| GW150914-v3 | GWTC-1-confident | 35.6 +4.7/-3.1 | 30.6 +3.0/-4.4 | 63.1 +3.4/-3.0 | none | 440 +150/-170 | 0.09 +0.03/-0.03 | -0.01 +0.12/-0.13 |
| GW150914-v4 | GWTC-2.1-confident | 34.6 +4.4/-2.6 | 30.0 +2.9/-4.6 | 61.5 +3.4/-2.9 | 64.5 +3.7/-3.2 | 470 +140/-160 | 0.1 +0.03/-0.03 | -0.04 +0.12/-0.14 |
| GW190521-v2 | O3_Discovery_Papers | 85 +21/-14 | 66 +17/-18 | none | 150 +29/-17 | 5300 +2400/-2600 | 0.82 +0.28/-0.34 | 0.08 +0.27/-0.36 |
| GW190521_030229-v4 | GWTC-2.1-confident | 98.4 +33.6/-21.7 | 57.2 +27.1/-30.1 | 147.4 +40.0/-16.0 | 153.1 +42.2/-16.2 | 3310 +2790/-1800 | 0.56 +0.36/-0.27 | -0.14 +0.5/-0.45 |

The records give no final spin, radiated energy or peak strain: those are from the papers
(`data-src/SOURCES.md`). The record v3 names the data release 10.7935/82H3-HH23, the record
v4 of GW150914 names 10.7935/qf3a-3z67.

`src/data/blackholes.ts` uses the GWTC-1 values for GW150914 (they agree with table III of
the catalogue paper) and the discovery paper's values for GW190521 (they agree with record
v2). The later re-analyses are quoted in the notes of each entry, not used as values.
