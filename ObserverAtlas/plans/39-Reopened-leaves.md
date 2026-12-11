# 39 · Returning to a leaf immediately

Status — implemented and verified

Owns — the open/close lifetime of deferred leaves, the register, relief, star chart and supplements, plus tools/reopen-proof.mjs. Depends on their finished mount and disposal contracts.

## Finding

A keyboard visit to Saturn’s study sometimes returned an empty plate when the visitor immediately reopened it after transferring the date. A native dialog may already be open again before the previous close event is delivered.

## Verification

First reproduce a close followed by immediate re-entry on a private production copy. Exercise both a fetched instrument and an already-loaded one. Verify the new sheet stays populated, acts on the shared date and closes normally. Preserve disposal of workers, GPU resources and observers when the visitor truly leaves. Repeat in all three engines and repeat the original integrated handoff.

## Result

The old production copy reliably lost Saturn’s instrument when the close and next activation happened in one event-loop turn. Three animation frames later the dialog was open but empty. Delayed close handlers now leave a currently open dialog alone. A fresh mount disposes the preceding instrument before replacing its host. The print-kit browser check also waits for the lazy control to exist and become enabled before using it. Seven reopening routes passed in Chromium, Firefox and WebKit, including the globe and relief.

The separate keyboard proof waits for the Printing Room to be visibly open before focussing its kit button, and waits for the named dialog and restored focus to appear. This avoids testing WebKit before it dispatches the keyboard activation. That route then passed in all three engines.
