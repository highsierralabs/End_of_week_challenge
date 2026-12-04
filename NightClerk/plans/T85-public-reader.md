# T85 · Share a blank worksheet that opens directly in the browser

Status: complete

Owns: src/reader.html, src/second-reader/public.js, source export in worksheet.js, second-reader.js, desk/optional.js, scripts/pack/station.mjs, offline navigation aliases, browser QA and usage notes

Depends on: T61, T64, T66, T71, T79, T80

## Goal

On Android the native picker restored a private JSON shift, but opening the downloaded worksheet HTML in an interactive browser was unverified. Give an independent reader a normal, shareable web address carrying just the night code. Keep the downloadable and printable versions.

## Approach

A dedicated public reader page uses the same issued papers and receipt formatter as the portable worksheet. Reuse the existing optional bundle at build time. The reader does not enter the duty desk or read/write private storage. It reopens from an explicitly installed offline cache. It allows the clerk to pass its address to someone on a fresh device.

## Acceptance

Exercise full sender-to-recipient receipt return on a narrow screen, all edition codes, identical observations to actual downloaded HTML, fresh and private storage unaffected, invalid codes, interrupted load recovery, offline route with search, and in-browser printing. Check normal first desk request count and final package impact.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

A sender completed the Juniper night and opened or copied its code-only public worksheet address. Three browsers rendered all twenty papers identically to the downloaded file. An independent 320px reader signed five fields, returned a receipt and compared it in the original desk. The sender’s existing storage was unchanged and the fresh reader wrote no private storage. Each engine retained the route offline and recovered a failed optional module. The browser checks also cover clipboard refusal/selection, all five editions, A4 PDF output and the successor worker with a renamed optional bundle. Android 16’s Chrome 134 opened the direct browser route on the local test origin and returned the expected WATCH FILE WAKE WAKE WATCH sequence. This route uses one additional HTML file and reuses the existing optional JavaScript bundle.
