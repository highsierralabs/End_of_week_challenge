# T73 · State and recovery release review

Status: complete

Owned paths: this plan, the draft and journal changes in src/main.js, src/coordination/coordinator.js, src/desk/recovery.js, src/margins/margin.js and src/transfer/{logbook,view}.js, plus tests/draft-consistency.test.js and scripts/qa/draft-consistency.mjs. The release owner separately handles the active pointer and release integration.

Dependencies: T00 foundation, current integration, local browser tooling and synthetic records.

## Plan and acceptance

Trace transfer, shelf, pending draft, guard and history paths. Check edition identity wherever work can be restored or replaced. Exercise credible user routes at the nested release prefix in temporary browser contexts, compare visible and stored results, and report a bounded outcome with a minimal repeatable route for any defect. Keep fixtures outside the published gallery and existing checks intact.

## Progress

Read the project instructions, architecture and foundation contract before investigation.

## Correction scope

The release owner authorized corrections to the two observed sibling-tab workflows. T73 now also owns narrow changes to src/main.js, src/transfer/{logbook,view}.js, src/margins/margin.js, src/coordination/coordinator.js if required, and new scoped regressions. Preserve pending and quota-limited active drafts, select a later saved unsigned draft from a read-only tab, refuse ambiguous branches explicitly, and synchronize visible and remembered editor state after a guarded merge. Recheck the original failures on the corrected production build.

The owner extended this scope to restoration of per-night journals on shelf selection and import, plus private-logbook handling of pending inactive nights. An immediate reload while a guard was busy and a shelf round trip under genuine Chromium quota both exposed a recoverable note being overwritten. The owner separately handles last-selected posting behavior when its pointer cannot be written.

## Findings and decisions

- In two ordinary Chromium tabs on the staged T100 build, the second tab saved “Confirm clocks before dawn” against an unsigned comparison slip. A private logbook downloaded by the untouched first tab contained an empty note for that same code. Export now compares the desk and the shared shelf against the revision the desk observed. A later shared draft survives a read-only tab’s export. A quota-limited private edit survives when the shelf still matches its original revision. Two competing edits produce an explicit conflict, and the active shift can be downloaded separately.
- Opening a clock reading in the stale tab merged the saved margin into memory but left the editor blank with “Saved on this device” displayed. Following that with a citation and a new note replaced the other desk’s note. The editor now refreshes its text, character count and citations together with the baseline used by the following guarded edit.
- With a guard held through immediate reload, the journal treated a sibling’s already-saved note as the basis for an edit from an older display. Recovery replaced the sibling’s note. Journal entries now track the shared revision actually seen. A separate queued-typing check reloads after this tab’s first edit commits and before its second can write. A verified same-tab predecessor advances the later journal entry while the write still holds the guard. The revised text survives, and a competing sibling note remains protected.
- At actual Chromium storage capacity, a longer note survived in its tab journal. Switching to a previously shelved night, reloading and opening the first night exposed its old note. Signing then sealed the old text and replaced the still-recoverable journal. Startup, shelf selection and confirmed transfer now reconcile the selected night’s journal. Private-logbook download can carry an inactive pending night without writing its journal. An older import cannot replace that night’s private draft.
- In an unchanged T100 candidate with only the active-record write refused, a generic fresh tab opened 0000VSN after the previous tab signed on C2-06MQ183. The comparison record still opened from the shelf with one signature. The release owner received this separate selection-persistence finding.

## Verification

The project source gate passed with 143 unit tests in the integrated working source, including the new inactive-signature and competing-draft assertions. A fresh, isolated production build passed the Chromium draft-consistency, storage-capacity, logbook, tabs, margins, transfer, logbook-file and practice-return programs. The same draft-consistency browser assertions also passed against Firefox and WebKit. They cover two real quota fills per engine, ordinary sibling tabs, controlled guard contention, actual downloaded JSON and the signed note after reload.

The stored baseline reproduction used the exact T100 candidate. Corrected checks used disposable local profiles and synthetic nights at the project’s Pages prefix. The twelve-night restore check included five editions sharing one numeric seed. Browser history coverage included cross-document and fragment return through the practice bench. These observations concern the exercised browser routes and persistence states.
