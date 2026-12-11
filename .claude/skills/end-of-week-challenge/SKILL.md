---
name: end-of-week-challenge
description: >-
  Kick off the weekly End of week challenge: an autonomous build that spends whatever is
  left of the weekly Claude subscription before it resets, added as a new challenge to an
  End of week challenge repository (https://github.com/highsierralabs/End_of_week_challenge
  or a fork of it) and its GitHub Pages site. Use only when the operator runs
  /end-of-week-challenge.
argument-hint: "[optional notes: an idea, constraints, a share of the week to spend]"
user-invocable: true
disable-model-invocation: true
# The incident log's net (section 4): one script, three events, active only in a session that
# ran this skill. Claude Code sets CLAUDE_PLUGIN_ROOT to this skill's folder for these commands.
hooks:
  PostToolUse:
    - matcher: "Bash|PowerShell|Write|Edit"
      hooks:
        - type: command
          command: 'node "${CLAUDE_PLUGIN_ROOT}/hooks/incident-hook.mjs"'
  UserPromptSubmit:
    - hooks:
        - type: command
          command: 'node "${CLAUDE_PLUGIN_ROOT}/hooks/incident-hook.mjs"'
  Stop:
    - hooks:
        - type: command
          command: 'node "${CLAUDE_PLUGIN_ROOT}/hooks/incident-hook.mjs"'
---

# End of week challenge

The operator is at the end of their weekly subscription and is handing you what is left of it.

**Your challenge: build something that would impress them, on your own, and ship it.**

Operator's notes for this run (may be empty; where they conflict with this file, they win):

$ARGUMENTS

## 0. Before anything else

- **Local notes.** If `~/.claude/end-of-week-challenge.local.md` exists, read it. It is the
  operator's own notes for their machine: where the repository and their other work are, where
  the usage figures can be read, the reset time, the hardware, what is off limits. Where it
  conflicts with this file it wins; the notes for this run win over both.
- **The repository.** Work in the End of week challenge repository: the path the local notes
  give, or else the git repository you were started in. It has `challenges.json`,
  `docs/CHALLENGES.md` and `tools/gate.mjs` at its root. If you cannot find one, stop and say
  so; this skill only runs in a clone of that repository or a fork of it.
- **Where the session started.** A session started inside another project runs under that
  project's settings: its permissions can switch off a tool this skill needs (AskUserQuestion,
  on Murmuration), its hooks fire, and its statusline can take the place of the one that
  records usage. If the session's project folder is neither the challenge repository nor the
  workspace folder above it, say so before the first question, name what you can see is
  affected, and ask the operator to start the run again from one of those two. Their notes for
  this run can tell you to carry on where you are; then record what was switched off as an
  incident (section 4).

## 1. Budget and deadline

- The deadline is the next weekly reset of the operator's Claude subscription. Read the 7-day
  usage percentage and the time to the reset from wherever the local notes say they are kept
  (a statusline cache, a usage log). With no such source, ask the operator to run `/usage` and
  tell you both figures; that question does not count as one of the seven below.
- Spend what is left of this week, or a smaller share if the operator names one (in their
  notes, or in answer to the check below). **Stop when that allowance is used up or the reset
  arrives, whichever comes first, finished or not.** Nothing carries over into the new week:
  the challenge is what this week had left.
- **The allowance is what you spend, not only a ceiling.** The run ends when it is used up
  (less the release reserve below) or the reset is near, not when the first version works.
  What comes after the first version is in "Use the whole allowance" (section 5).
- Sanity check before anything else: if the reset is more than two days away, or more than
  about half of the week is still unspent, this is probably not an end-of-week run. Tell the
  operator what you see and ask what share to spend, saying that the run will use all of it.
  The share they name takes the place of "what is left of this week"; it does not take the
  place of the reset. That does not count as one of the seven questions below either.
- The opposite check: if the reset is less than about two hours away, the release alone takes
  a large part of what is left (the time reserve, below). Tell the operator how long there is
  and what size of build fits in it, and ask whether to go ahead. That is not one of the seven
  questions either.
- Size the first version so it is finished, verified and releasable well inside the budget,
  and plan the build-out that spends the rest. Check usage at every unit boundary (if you
  have no source you can read during the run, size it conservatively and keep to the reset
  time). Hold back roughly the last tenth of the budget for the release steps in section 6.
  A smaller build that is finished, verified and live beats a larger one that is not: that
  is why the first version comes early, not a reason to stop there.
- **Hold back time as well as budget.** The release is the full gate, the Pages run and the
  check of the live site, one after another, and the reset does not wait for them. The local
  notes say how long these take on this machine; with no figure there, time the gate when you
  run it for the first version. Build-out stops when that much time, and a margin, is left
  before the reset. Do not run the gate only to time it: it slows every builder working beside
  it.
- Note the start time and the usage figures before the first question. The README's build cost
  (section 6) and the closeout report start from them.

### Models with limits of their own

The weekly meter is not the only limit. An account can also have a limit on one model, and it
can arrive first: "You've hit your Fable limit" was observed with the weekly meter at 72%.
Claude Code does not move to another model when that happens, and a session cannot change its
own model. If the main session's model reaches its limit, every turn after that fails, and the
run stops until the operator comes back, with the allowance unspent. So:

- **The model the operator started the session on is the one they want building**, unless
  their notes say otherwise. Call it the building model. The local notes say which models on
  this account have a limit of their own and which model lasts the week; with no such note,
  take the account's default model as the one that lasts.
- **The main session runs on the model that lasts.** If you are running on a model with its
  own limit, say so before the first question and ask the operator to switch the main session
  with `/model` (this is not one of the seven questions). Their notes for this run can tell you
  to stay on it instead; then keep the plans and a short state note current at every unit
  boundary, so that `/model` and "Continue" can pick the run up where it stopped.
- **The building model goes to the subagents.** Give it with `model` on the Agent tool to the
  designer (section 5, "Design before code") and to every planning, building, review and QA
  subagent while it lasts.
- **When a subagent hits its model's limit, change models and carry on.** Its run ends with an
  error that names the limit. Note the time. Start that task again as a new subagent on the
  model that lasts, with a brief that says what the first attempt left in the tree. Send every
  later task to that model as well, and do not try the limited model again before its reset.
  Neither the limit nor the switch is a reason to stop: the run still ends at the allowance or
  the reset, whichever comes first.
- **A subagent's limit is the orchestrator's to handle, and nobody else's.** While the main
  session runs on the model that lasts, it stays the only orchestrator through the limit: no
  forked or headless session, no second orchestrator, no handover. Two orchestrators in one
  tree launch duplicate builders and collide on change ids and commits. A fallback that starts
  a new session (the local notes say whether this machine has one) is only for a main session
  that itself stopped on the limit. A subagent's limit error carries the main session's id, so
  such a fallback can mistake one for the other: on Ergosphere it did.
- **If you were started as a fallback for a stopped run**, check before you start any subagent
  or change any file that the session you continue really stopped: its transcript ends on the
  limit error, and the tree, the plans and `git log` have stopped changing for a few minutes.
  If it is still working, it is still the orchestrator: start nothing, tell it with SendMessage
  that you started and are ending, and end.

## 2. The seven questions

You ask the operator **four initial questions, then three follow-up questions**, with
AskUserQuestion, before you start building: two calls, the first carrying four questions and
the second three. Come with your own proposals rather than open questions. After the seventh
answer you work without approval and without check-ins until the build is live or the budget
is gone.

**If a question cannot be asked with the tool, ask it in a message.** The tool can be switched
off by the project the session started in (Murmuration), a call can fail, and a call can go out
without the questions ever showing on the operator's screen (Keylight, in Codex). When the tool
is missing, a call fails, or the operator says the questions did not appear, write the same
questions in your reply, each with its lettered options and your recommendation, end your turn
and wait for the typed answers. **Never answer the questions yourself**, however little time
is left. The operator's choices are what the questions are for: a shorter build they chose
beats a longer one they did not, and waiting for their answer is not stalling. Only their
notes for this run can waive a question ("you choose", "no questions"); then say in the
closeout which ones you answered for them. This holds for every question in this skill, the
budget questions of section 1 included. Record a question tool that was missing or failed as
an incident (section 4).

**Round one (four questions).** One of them picks the build. Before you write it, look at the
operator's work (their other projects, as their local notes, CLAUDE.md files and memory
describe them, and the earlier challenges in this repository) so the suggestions are grounded
in it. Give exactly four options, in this order:

1. **Close to their work**: a build that grows directly out of one of their projects or
   interests.
2. **Tangential**: a build that borrows something from their work (a technique, a subject,
   a kind of data) and takes it somewhere new.
3. **Outside their usual work**: a build from a field they do not normally touch.
4. **Surprise me**: you choose.

Each of the first three names its build in the label and says in the description what a
visitor would do with it. All three must still be different in kind from the earlier
challenges (section 3). If the operator picks **Surprise me**, choose a new build that is none
of the three you proposed and not a variant of any of them, and keep it a surprise: do not
name it in the follow-up questions, and spend those on things that do not give it away. If
the operator types their own answer instead, that is the build.

Spend the other three round-one questions on what would most change the build: its ambition
and size, anything of theirs you would like to use, the look, the platform (phone, desktop,
GPU).

**Round two (three questions).** Follow-ups on the chosen direction: the decisions the first
answers opened up that you cannot settle from sensible defaults.

## 3. Where the work goes

- Your project lives in a new top-level folder of the repository: `<YourProjectName>/`.
- Before choosing a project, read in the repository: `README.md`, `challenges.json`,
  `docs/CHALLENGES.md` (the contract a challenge folder must meet), `docs/GOVERNANCE.md`
  (the commit and release rules) and the README of each earlier challenge. Build something
  different in kind from what is already there.
- The result must be shareable from the repository's GitHub Pages site: it ends up at
  `https://<owner>.github.io/<repository>/<slug>/` (read the owner and name from
  `git remote get-url origin`), as a static site that works from a subfolder.
- Leave the other challenges' folders alone. The shared files you do touch are few:
  `challenges.json`, `THIRD-PARTY-NOTICES.md`, the ledger, the incident log (through
  `tools/incident.mjs`, section 4), and the root `README.md` only through
  `node tools/build-readme.mjs`, which rewrites its links line, featured clip and gallery from the manifest.
  Write nothing about your build into the root README by hand: what it is made of, what you
  verified and what it cost belong in your own README.

## 4. Repository rules

`docs/GOVERNANCE.md` is the authority. The parts that are easy to get wrong:

- Commit regularly, one commit per deliverable unit, subject
  `EOWC-<CHG|FIX|DOC|REL>-<YYYYMMDD>-<SEQ>: <summary>`, ASCII only, 72 characters or fewer.
  Run `git config core.hooksPath tools/githooks` if it is not already set. Add each id to
  `docs/changes/LEDGER.md`.
- **Commits in this repository carry the Claude attribution trailers**
  (`Co-Authored-By: Claude ...` and `Claude-Session: ...`; GOVERNANCE.md rule 4). For this
  repository only, that overrides any global no-attribution rule the operator has, unless their
  local notes say otherwise.
- Use the git identity already configured for the repository and do not change it. If none is
  set (`git config user.email` is empty), stop and say so.
- Never amend, rebase or force-push a pushed commit.

### When something goes wrong with the run

Something that goes wrong with the run itself, not with the build, is an incident: a hook that
misfired, a second session that started, work that had to be stopped or redone, a tool or a
gate member that failed for no fault of your change, a process an agent left running. So is
anything that blocked the run or made you work around a rule of this skill: a tool that was
switched off, a question that could not be asked, a usage figure that could not be read. The
log is what the operator reads after the run to see what got in its way
(`node tools/incident.mjs list` prints it). **Write it down when it happens**, from the
repository root:

```
node tools/incident.mjs add --build <slug> "<what happened, when, what it cost>"
```

It goes in `docs/changes/INCIDENTS.md` (GOVERNANCE.md rule 12), and you commit that file with
your next unit. A note in a scratchpad or a memory file, or "I will put this in the closeout",
does not count: the run is long, the conversation is compacted, and the closeout is written
from what is in front of you then. Ergosphere's misfired fallback was recorded only in a
temporary folder, and its closeout left it out.

- Only you write the log. A subagent puts an incident in its report, and every subagent brief
  says so; you add it when the report arrives.
- A defect in the build is not an incident: it goes to the plan that owns the code.
- **What must be written.** Do not judge whether it matters; check it against this list. Write
  it if any of these holds:
  - it cost more than about five minutes;
  - work was lost, overwritten or reverted;
  - something outside the build's folder was touched;
  - a rule of this skill or of GOVERNANCE.md was worked around, or something this skill asks
    for could not be done;
  - the operator had to step in, or will have to act;
  - a session, an agent or a process started that should not have, or was left running.
- **What is not an incident:** a command that failed and worked on the next try, with nothing
  changed, and a guard that stopped a mistake before anything was written. Two runs filled the
  log, and a public README, with retries that cost from seconds to two minutes and changed
  nothing.
- **When in doubt, write it and dismiss it later.** A row too many costs a line; a row too few
  is what the log is for.
- Before the release each row is marked, and **the gate fails while a row is open**:
  - `node tools/incident.mjs report <id> "<where>"`: you have told it where the operator will
    read it (section 6);
  - `fix <id> "<the change>"`: its cause was removed, and you name the change id or the file.
    A retry or a way round is not a fix; that row is reported;
  - `dismiss <id> "<why>"`: written in doubt, and it needs no telling. It stays in the log and
    goes nowhere else.
- This skill's hooks watch for the usual slips (a note about something to report, written to a
  temporary folder; a message that reports a problem with the run; a reply that promises to
  report something later) and point you here. They stop working after `/clear` or `/resume`,
  and they catch wordings, not meaning: do not wait for them.

## 5. How you work

- No approval is needed after the seven questions. Install tools you need if they are missing.
- The machine is yours for the run, within the limits the operator sets. Find out what it
  has: the GPU (and check that it is actually free before you rely on it; another process may
  be holding the VRAM), and any MCP servers that could help, such as Blender. If something the
  build depends on is not available, say so in your first question.
- Anything the operator's instructions (CLAUDE.md files, memory, the local notes) mark as off
  limits stays off limits. Nothing outside the challenge repository is changed by this run,
  apart from installing tools.
- Test what you build the way a visitor would meet it: in a real browser, on the production
  build, served from a subfolder. Report only what you checked.
- **Agents working at once do not share a build output or a server.** An agent that tests,
  measures or takes pictures makes its own copy of the production build and serves that, on a
  port of its own. It never tests `dist/` in place, or a dev server, while another agent can
  rebuild or edit under it. Every such brief says so. Three runs lost time to this: Endpaper
  (a dev server reloading under the QA agent), Afterglow (half an hour measuring a stale
  build) and Murmuration (a smoke run that failed on a build replaced under it).
- **Every agent stops what it started.** Each brief says to stop every server, browser and
  test runner the agent starts before it reports, and to name any it could not stop. Before
  the release, look for leftovers yourself and stop only the processes this run started: a
  stray test runner used ten hours of CPU on Ergosphere.
- Everything you commit will be public. No user-home paths, host names, private network
  addresses, device serials or credentials in tracked files; the gate scans for them.

### Design before code

After the seventh answer and before any code, have the build's design written in its folder
and commit it as the first unit. **Hand the design to one subagent, the designer, on the
building model** (section 1). The building model's planning then shapes everything after it,
and the main session keeps its turns for directing the build. The agent that writes
`architecture.md` is the one the build is labeled with (section 6), so do not rewrite the
design yourself. If your main session already runs on the building model, write the design
yourself instead.

- **The brief.** Only the main session can ask the operator anything, so the brief carries
  what the designer cannot ask: the seven answers word for word, with the options they were
  chosen from; what you found on the machine (the GPU, the MCP servers, what is off limits);
  the build's name, folder and slug; the repository files to read (section 3) and the earlier
  builds' designs worth learning from; and that everything it writes is public. The designer
  writes only inside the new folder, may install the build's dependencies and run its commands
  there, and runs no git command that writes. Where the answers leave a choice open, it decides
  and gives the reason in `architecture.md` rather than stopping to ask.
- **Review it, then commit it.** Read all of it against the seven answers, the contract in
  `docs/CHALLENGES.md` and the budget. Send what needs changing back to the same designer
  (SendMessage) rather than editing it yourself. When it passes, commit it.
- **If the building model reaches its limit during the design**, start a new designer on the
  model that lasts, with a brief that says what is already in the folder. That designer
  finishes `architecture.md`, so the build is labeled with its model.
- Later changes to `architecture.md`, by whoever makes them, do not change the label.

- **`architecture.md`**: what the app does and how it is put together, the language, the tech
  stack and the main libraries and frameworks, with the reason for each choice. A few pages, in
  proportion to the build.
- **`AGENTS.md`**, with a one-line `CLAUDE.md` beside it that reads `@AGENTS.md` so Claude Code
  loads it: how to work on this build. The versions actually installed, the commands (each run
  before it is written down), the rules the build depends on, and a gotchas section you add to
  as you learn, marking each entry as observed or assumed. It also explains the plan files
  below. Every subagent brief names it.
- **`plans/`**: split the work into largely independent tasks, one file per task, written
  before that task is implemented. Each plan states its id, status, the paths it owns (no path
  is owned by two plans) and the tasks it depends on, then its goal, approach, the checks that
  prove it done, progress and a decision log. Shared types and interfaces belong to a first
  foundation task, finished before the tasks that use them start. That task also installs the
  build's dependencies, and no other builder starts until the install has finished, however
  short the run: a builder with nothing installed borrows from somewhere else (on Murmuration
  one linked to another build's `node_modules`). No agent links to, installs from or runs
  anything out of another challenge's folder; reading its design is fine. Keep each plan up to
  date as the work goes; each unit of build-out after the first version gets a plan too,
  written by a planning subagent on the building model while it lasts and by you after that.

### Use the whole allowance

A run is easy to end too early: the first version works, so it feels done, and most of the
allowance goes unused. The allowance is the operator's to spend on this build. Leaving it
unspent is the failure to avoid, not running long.

- **First version.** Reach a releasable first version early: the core plans are done, `node
  tools/gate.mjs` passes, you have checked it in a real browser on the production build, and
  it is committed locally. That is the middle of the run, not its end. Do not push it.
- **Then build it out and polish it until the allowance is spent.** Keep working in units
  until the meter reaches the allowance less the release reserve (section 1), or the reset
  leaves only the time the release needs. Keep a list of what would make the build better (in
  `plans/`, as a backlog or as draft plans) and take the most valuable item each time, for
  example:
  - what the design promised and the first version left out, and the next thing a visitor
    would ask for;
  - an independent code review and a visitor-QA pass in the browser, and their fixes;
  - performance and touch on a phone, accessibility, loading time;
  - depth: more content, presets, a guided tour, sound, a validation page against known
    answers;
  - finish: visual detail, motion, wording, the README, the pictures and the clip.

  Polish counts as much as new features.
- **Every unit leaves the build releasable.** Commit it under its own change id with the
  build's own check, production build and smoke test still passing (the full gate runs at the
  first version and at release), so the run can stop at any boundary and ship what is there.
  Do not start a unit that will not fit in what is left; revert one that cannot be finished
  rather than ship it half done. Late in the run, do not rewrite the core, and check again
  anything a late change could break.
- **Pace to the meter.** Read it at every unit boundary. Subagents working in parallel on
  separate plans (each writing only the paths its plan owns, with you as the only one running
  git commands that write) spend the allowance faster than one session can.
- **Stopping early needs a reason.** If you stop with more than about a tenth of the
  allowance unspent beyond the release reserve, it must be because more work would make the
  build worse, not because it seems done. Say so in the closeout, with the ideas you
  considered and why none was worth doing.

## 6. Release

Commit locally as you go, and **do not push until the challenge is finished**: a push to `main`
rebuilds and redeploys the whole public site. Finished means the allowance is spent down to the
release reserve, or the reset is near, or you have stopped early for a reason you will give in
the closeout (section 5, "Use the whole allowance").

When it is finished, follow "Releasing" in `docs/CHALLENGES.md`: README ending with its build
cost (below) and telling each incident of the run that you have not dismissed in a sentence or
two where it says how the build was made (then mark each one, section 4:
`node tools/incident.mjs list --open` shows what is left), third-party notices,
manifest entry with a card image, a one-sentence `caption` saying what a visitor can do,
the README's lead GIF as its `clip` (a 16:9 crop of it if it is another shape; see the `clip`
row in `docs/CHALLENGES.md`), and `madeBy`, the model that made the build:
`{ "agent": "Claude Code", "model": "<display name>", "id": "<model id>" }` for the model of
the agent that wrote the build's `architecture.md`, the one that designed the build (normally
the designer, section 5; the build cost's per-agent rows give its model id; you as orchestrator
and the other agents that built, reviewed or tested it are not named here), `node tools/build-readme.mjs` to put the build in the root
README's gallery, `node tools/gate.mjs` passing, the gate tuple in the last commit's body, an annotated tag `<slug>-v1.0.0`, then
`git push --follow-tags`. Running this skill is the operator's standing approval for that one
push. Watch the Pages run, then open the index page and your challenge on the live site and
confirm both work.

**Build cost.** The README ends with a `## Build cost` section: what the run took, from Claude
Code's own records. `Lightbox/README.md` and `Wheelwork/README.md` show the form. Write it last,
just before the release commit, so it ships with the README. Its figures stop when you write it:
say when that was and which release steps were still to come.

- Sum the main session's transcript and every subagent's, counting each API response once.
  `node tools/build-cost.mjs <session transcript .jsonl> [<usage log>] --until <ISO time>`
  does it. Transcripts are under `~/.claude/projects/<project>/`, named by session id, with the
  subagents' in `<session id>/subagents/`. It reads only counts and timestamps. Run it
  where it is rather than copying it into your folder.
- First table: start date and time, elapsed wall clock, model time summed over the agents, the
  model or models with their ids (and, if a model reached its own limit, when, and which model
  took over), API responses, output tokens, input tokens (uncached / written to
  cache / read from cache), the cost at API prices as Claude Code metered it, the weekly meter
  at the start and when you wrote the section, and the allowance the run was given. Take the
  metered cost from the source the local notes name. If there is none, write "not metered" and do not price the tokens yourself.
- Second table, one row per agent, each subagent named by what it did: API responses, output,
  cache writes, cache reads, first to last response.
- Then "How to read these" notes, at least these: the dollar figure is an estimate on a
  subscription, not a bill; the weekly meter is the account's, so it is an upper bound if other
  sessions ran; and anything left out is named as not counted: work by another model or service
  (such as a Codex review), the machine's own work (GPU renders, test runs, Blender), and the
  Pages deploy.
- Numbers and times only. No session ids, transcript paths or transcript text in the README.

Two cases where you hold the push and ask instead:

- the build ships any of the operator's own data or files (anything from another project of
  theirs). Build and commit it, then have them review the selection first;
- the gate does not pass, or the budget or the reset arrived before the first version was
  releasable. Leave everything committed locally and unpushed, with no manifest entry.

## 7. Closeout

End with a short report: what you built and why you chose it, the live URL, what you verified
and how, what is unfinished or uncertain, the usage figures at start and finish, the allowance and
how much of it the run used (and, if it stopped early, why), any model that reached its own
limit and when, every incident of the run from `docs/changes/INCIDENTS.md` (section 4: what
went wrong with the run itself, what it cost, and whether it is fixed or still the operator's
to look at; for the rows you dismissed, their number and ids are enough), and the build cost's
headline figures. If the
operator keeps a memory note for this series, update it with the new build's name, tag and
date.
