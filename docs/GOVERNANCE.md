# Repository governance

This repository follows the shared-layer rules of RHACO-SOP-20260708-001 v4
(Git Repository Governance) and its Amendment A1 (gate-then-amend-before-push),
adapted for a small public software project. RHACO-specific machinery (catalog
cards, librarians, CHG routing) is not used.

Since 2026-11-29 it also follows the git governance baseline, at version 1.1 since
2026-12-01 (https://github.com/highsierralabs/Git_Governance/blob/main/BASELINE.md),
which is drawn from the same SOP. The rules below are this repository's settings for it: the
change id of rule 3, attribution on (rule 4), a push that publishes (rules 8 and 11),
gate-then-amend on (rule 9), and its own commit-msg hook and gate, which it keeps, beside
the baseline kit's pre-push hook (since 2026-12-03). Where the
baseline says more than this page does, the baseline applies: adds are path-scoped,
`git status` is read at session open, pushed history is rewritten only through the
baseline's exception procedure, and agents working in parallel share the one working
tree under the baseline's rules for parallel work.

## Rules

1. **Branch.** Work commits directly on `main`. No force-push; `main` is never rewritten
   once pushed. Since 2026-12-03 GitHub protects `main` against force-push and deletion,
   administrators included, and the `pre-push` hook refuses both before they leave the
   machine.
2. **Commit unit.** One commit per deliverable unit (a module, a feature, a fix set),
   each under its own change id.
3. **Message grammar.** Line 1 is `EOWC-<TYPE>-<YYYYMMDD>-<SEQ>: <imperative summary>`,
   72 characters or fewer, TYPE one of CHG (change), FIX, DOC, REL (release). Line 2 is
   blank. The whole message is printable ASCII plus LF: no em dashes, curly quotes or
   ellipsis characters. Enforced by `tools/githooks/commit-msg`
   (`git config core.hooksPath tools/githooks`).
4. **Attribution.** At the owner's direction, commits made in Claude Code carry
   `Co-Authored-By: Claude ...` and `Claude-Session: ...` trailers, and commits made in
   Codex carry no AI attribution. Which model made each build is recorded in its
   manifest entry (`madeBy`, [CHALLENGES.md](CHALLENGES.md)), not in the commits.
5. **No automated commits.** No script, hook or scheduled task stages files or creates
   commits. Hooks validate only.
6. **Tags.** Annotated tags only, forward-only, pushed with `--follow-tags`
   (`<slug>-vX.Y.Z` for releases, for example `cascade-v1.0.0`).
7. **History immutability.** Never amend, rebase or force-push a pushed commit; correct
   forward with a new commit or `git revert`. Local amend of an unpushed commit is
   allowed.
8. **Gate before push.** `node tools/gate.mjs` gives one verdict over: for every challenge in
   `challenges.json`, its check (typecheck, lint, unit tests), its production build and its
   smoke test of the built site in GPU Chromium; the assembled Pages site
   (`tools/build-site.mjs`); the root README's generated gallery
   (`tools/build-readme.mjs --check`); the incident log, with no row open
   (`tools/incident.mjs --check`, rule 12); the commit-message audit; a
   public-safety scan (no user-home paths, host names, device serials, MAC addresses or
   credentials in tracked files), and a clean working tree. The gate is run by hand; the
   `pre-push` hook (`tools/githooks/pre-push`, copied from the baseline's hook kit 1.0 with
   `public-safety.sh` and a `governance.conf` that says `publishes=true`) runs at every push
   and refuses a non-fast-forward, a ref deletion, a moved tag or a lightweight tag, and a
   pushed tree that fails the kit's public-safety scan. It is the floor, not the gate: a
   push still needs the gate's PASS first.
9. **Gate-then-amend (SOP Amendment A1).** The last commit before a push is gated over
   the committed tree, then amended (body only, while still unpushed) to carry the gate's
   own tuple line verbatim, then pushed.
10. **Ledger.** Every change id is listed in `docs/changes/LEDGER.md` with its summary.
11. **Challenges.** Each challenge is one top-level folder and one entry in `challenges.json`,
    under the contract in [CHALLENGES.md](CHALLENGES.md). A challenge does not change another
    challenge's folder. A push to `main` rebuilds and redeploys every listed challenge.
12. **Incidents.** What goes wrong with a run itself, not with the build (a hook that misfired,
    a second session that started, work that had to be stopped or redone, a tool or a gate
    member that failed for no fault of the change, a process left running, anything that
    blocked the run), is written in
    `docs/changes/INCIDENTS.md` when it happens, with
    `node tools/incident.mjs add --build <slug> "<what happened>"`: not in a scratchpad, and not
    as a promise for the closeout. It must be written if any of these holds: it cost more than
    about five minutes; work was lost, overwritten or reverted; something outside the build's
    folder was touched; a rule of the skill or of this file was worked around, or something
    the skill asks for could not be done; the operator had to step in, or will have to act; a
    session, an agent or a process started that should not have, or was left running. A
    command that failed and worked on the next try, with nothing changed, is not an incident,
    and neither is a guard that stopped a mistake before anything was written. When in doubt,
    write it and dismiss it later: a row too many costs a line, and a row too few is what this
    rule is for. Before the push each row is `reported` (the last column says where the
    operator can read it: the build's README, the closeout), `fixed` (its cause was removed,
    and the last column names the change: a retry or a way round is not a fix) or `dismissed`
    (it needs no telling, and the last column says why). The build's README tells every row
    of its run that is not dismissed; a dismissed row stays in the log and nowhere else. The
    gate fails while a row is `open`. Like the
    ledger, the log is written only by the session that commits; a subagent puts an incident in
    its report. A defect in a build is not an incident: it goes to the plan that owns the code.
    Added 2026-12-06, after the Ergosphere run's only record of a misfired hook was a line in a
    temporary folder that its closeout never read (INC-20261205-001). In Claude Code the
    skill's session hooks watch for such notes and promises and point at the log
    (`.claude/skills/end-of-week-challenge/hooks/incident-hook.mjs`, tested by
    `node tools/incident.test.mjs`); they are a net, and the gate is the rule.
    Amended 2026-12-11 on the operator's ruling (what must be written and what is not, what
    `fixed` means, dismissed rows kept out of the README), after two runs logged retried
    commands that cost from seconds to two minutes and changed nothing, told them in a public
    README and marked them `fixed` (six of the seven rows INC-20261210-001 to
    INC-20261210-007), while a question that never reached the operator went unrecorded.
    Rows written before that date stay as they are.
