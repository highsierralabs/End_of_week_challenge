# Incident log

Things that went wrong with a run itself, not with the build: a hook that misfired, a second
session that started, work that had to be stopped or redone, a tool that failed, a process left
running. An incident is written here **when it happens**, with `node tools/incident.mjs add`, so
that it does not depend on anyone remembering it at the closeout. A defect in the build is not an
incident: it goes to the plan that owns the code.

Each row ends as one of:

- `reported`: the operator can read about it, and the last column says where (the build's README,
  the closeout report);
- `fixed`: its cause was removed, and the last column names the change;
- `dismissed`: it needs no report, and the last column says why.

The gate fails while a row is `open` (`docs/GOVERNANCE.md`, rule 12).

| Id | Noted (UTC) | Build | What happened | Status | Reported where, fixed by, or why dismissed |
|---|---|---|---|---|---|
| INC-20261205-001 | 2026-12-05 00:03 | ergosphere | A fallback hook on the build machine took Fable subagents' limit errors for the main session stopping (a subagent's error carries its parent's session id) and started a second, headless orchestrator beside the Opus one. It launched six builders for T26 to T31, saw the original still working, stopped them after about three minutes and ended; nothing was written or committed. The orchestrator noted it only in a temporary scratchpad and said it would be in the closeout; the closeout, the README and the build cost left it out, and the second session's tokens are not in the build cost. | fixed | to the operator in a later session on 2026-12-06, who asked what had happened; not in the Ergosphere README; fixed: EOWC-CHG-20261206-299 (the skill: one orchestrator through a model limit) and version 1.1 of the hook on the build machine, which forks only when the main session itself stopped; this log and its gate member (EOWC-CHG-20261206-300) are the answer to the lost note |
