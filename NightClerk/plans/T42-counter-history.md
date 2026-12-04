# T42 · Read an early space counter against its records

Status: complete

Owns: src/history/** and limited guide integration

Depends on: T33

## Goal

Connect the desk's question about a quiet record to an actual instrument investigation.

## Approach

Read contemporary published accounts and a mission archive. Put a short optional sequence in the manual, with independently attributable facts and sources, clearly distinct from the fictional station.

## Acceptance

Verify each printed claim, link and descriptive label against a primary source. Test disclosure by keyboard and on narrow screens; ensure the account works offline.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.
## Literature grounding

Correctness check on 2026-12-04 using primary-paper scans, Poppler and numerical substitution. The [structured record](T42-source-record.json) preserves the search strings and comparison.

- **Claim.** An orbit tape and a laboratory test helped explain quiet Explorer telemetry. Two proposed Explorer I input rates give the same rounded apparent rate.
- **Sources.** [Van Allen, Ludwig, Ray and McIlwain, 1958, pp. 588–591](https://space.physics.uiowa.edu/plasma-wave/ProfVanAllen/1958_VanAllen_ObservationOfHighIntensityRadiationBySatellites1958AlphaAndGamma_JPL_28_588-592.pdf) and [Ludwig, 1961, p. iv](https://ntrs.nasa.gov/api/citations/19620000986/downloads/19620000986.pdf#page=4).
- **Compared.** Read sections 1–3 and figures 4, 6 and 8 of the 1958 paper. Visually read equation 1 and the spare and flight parameter choices on the 1961 scan. Substituted 2,130 and 13,300 into the suggested flight curve.
- **Outcome.** Confirmed. The results are 1,502.01 and 1,501.65 counts/s against the printed approximation of 1,500. The UI rounds both to 1,502 and keeps the published approximate comparison distinct.
- **Limits.** The flight-curve parameter was inferred. The drawing uses the equation as a teaching example. No orbit has been reconstructed.

The two historical readings, original computed response plot, independent sample cases, keyboard slider and offline mobile flow passed production verification. All prose and the path are original. The papers are linked and no source images were copied.
