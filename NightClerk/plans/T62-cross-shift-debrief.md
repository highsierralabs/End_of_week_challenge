# T62 · Compare signed calls across completed nights

Status: complete

Owns: src/filing/**, scoped integration in src/logbook/view.js, tests/cross-shift.test.js and scripts/qa/cross-shift.mjs

Depends on: T09, T35, T50

## Goal

Help a returning clerk find every completed slip with a particular combination of their own call and the duty crew’s ruling.

## Approach

Add an optional comparison inside the existing filing drawer after two distinct completed local nights. Use the full edition-aware public night code and the signed slip number as identity. Show the nine counts with clerk rows and crew columns. For an occupied cell list the actual titles, times, night identities, local shelf dates and evidence behind the day crew’s ruling. Build the comparison only on request, using the existing completed records and crew evidence.

## Acceptance

Check all nine cells, same-number editions, duplicate slip titles, empty cells and a partial night whose crew evidence must remain sealed. Test discoverability, keyboard operation, text safety, a 320 px layout and reopening the completed comparisons offline. Keep the existing search, signed records and active shift intact.

## Progress

The filing drawer offers a collapsed comparison after two completed shelf entries. Its nine cells pair the clerk's actual signature with the day crew's ruling. Occupied buttons select matching slips in shelf order. Each entry prints the edition-aware night code, slip number, station time, shelf-save date, deciding evidence and the crew member's reply to the signed call. The displayed date is the shelf record's saved date, the only date the existing record supplies. Text enters the page through DOM text nodes.

Unit checks covered all nine call pairs across all five editions, including repeated titles, and confirmed the comparison never opened an incomplete night's records. A 320 px Chromium visit completed the same numeric seed on both comparison postings and left a third night partly signed. The matrix contained ten slips. Its eight file/watch entries included both copies of The held contact with separate night codes. Each selected entry matched its own source evidence and reply. Enter and Space operated the occupied cells, unoccupied counts had no button, and a scoped axe WCAG A/AA check reported no violations. The visit compared every local storage value before and after browsing and returned to the same active desk after an installed offline reload. A separate existing regression exercised the ordinary signed search in both durable and refused storage.

## Decisions

The filing disclosure supplies signed evidence in place, so comparing an older night need not change the active desk.
