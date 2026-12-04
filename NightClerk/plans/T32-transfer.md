# T32 · Carry an unfinished shift between phone and desktop

Status: complete

Owns: src/transfer/**, tests/transfer.test.js, scripts/qa/transfer.mjs; authorized narrow integration in coordinator.js, main.js and logbook/view.js.

Depends on: T09, T13, T17, T26

## Goal

A seed-only link correctly gives another player a blank night. A person moving their own unfinished shift from phone to desktop should be able to carry signed calls, opened returns and pencil notes.

## Approach

Use a voluntary local-file transfer in a closed logbook disclosure, with a plain-language note that the file contains calls/notes. Validate before presenting a bounded preview with night identity and signature count. Explicitly open the file on the destination; preserve the prior active shift on the shelf. No network service, no private data in sharing URLs. Reuse the same cross-tab guard as signatures. An identical transfer is idempotent. Respect existing signatures and notes. Refuse attempts to replace a progressed same-night desk with incompatible history; prefer a simple refusal to opaque merging. Avoid including night answers/future readings in transfer data.

## Acceptance

Exercise actual browser download → import between independent desktop/touch contexts, mutable draft, sealed slots, archived different night, invalid file/schema/size, incompatible or stale same-seed tabs, unavailable storage, cancel and retry. Check interaction with normal links, reload, dawn and multiple editions.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Chromium exported a C2 duty file from a 320-pixel phone context and reopened its sealed call, citation and unsigned note on a desktop. The prior night stayed archived. File preview made no network requests, stale-tab and incompatible updates were refused, repeat import was idempotent and unavailable storage still permitted a whole shift.
