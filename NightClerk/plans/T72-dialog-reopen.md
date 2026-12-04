# T72 · Preserve a newly opened sheet when a previous dialog finishes closing

Status: complete

Owns: main.js dialog lifecycle, optional src/desk/dialog.js and scripts/qa/dialog-reopen.mjs

Depends on: T52, T58, T69

## Goal

A clerk closing the logbook and opening a signed slip immediately can receive an open, empty dialog. The queued close event from the old sheet removes the new sheet and can release its recorder.

## Approach

Reproduce the failure on a packed build. Give each presentation unambiguous ownership of its cleanup, focus return and post-close actions. Preserve existing incoming-night navigation, manual loading, recorder release and keyboard behavior.

## Acceptance

Test real Escape/Enter, deterministic same-task close/reopen, repeated replacements, focus and action state on the surviving view, prior recorder disposal, async manual failure and retry, practice fragment handling and all three engines at mobile and desktop widths.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

A synchronous logbook dismissal and press of a signed event reproduced an open dialog with zero children on the prior packed build. Separate native dialogs now own their cleanup, focus return and close actions. Chromium, Firefox and WebKit kept a succession of four playing sealed sheets intact. Native Escape/Enter, reopening the manual, the original signed bench return, delayed optional loads and disconnected browser restarts also passed.
