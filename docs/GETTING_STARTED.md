# First run

How to run the End of week challenge on your own subscription, in your own fork. The [README](../README.md#run-your-own)
has the short form; this page has each step in full.

## What you need

- A coding agent with a weekly usage limit: Claude Code on a Pro or Max subscription, or Codex. The skill spends what
  is left of the agent's week. Each has its own copy of the skill, `.claude/skills/end-of-week-challenge/` for Claude
  Code and `.agents/skills/end-of-week-challenge/` for Codex; they set the same challenge and differ where the agents
  do (how usage is read, the build cost, commit attribution).
- Node 24, git and a GitHub account.
- A GPU helps. Most builds use one, and the gate's smoke tests run each build in GPU Chromium;
  `node tools/gate.mjs --no-smoke` skips them.

## 1. Fork and turn on Pages

Fork this repository and clone your fork. In the fork's Settings, under Pages, set the source to *GitHub Actions*. The
site deploys only from a public repository, at `https://<your account>.github.io/<repository name>/`.

## 2. Make it yours

**Your name.** In `challenges.json`, set `owner` to your name: it heads the index page.

**Your links.** Run `node tools/build-readme.mjs` and commit the result. The root README's links line, featured clip and
gallery are generated from `challenges.json`, and their live links are worked out from your `origin` remote, so this is
what points the README at your site instead of the one you forked. The gate fails until it has been done. If your site
is not at the usual GitHub Pages address (a custom domain, say), set `site` at the top of `challenges.json` first.

**The example builds.** Keep them, or start your own series at No. 1:

- To keep them, install their dependencies once, because the gate checks and builds every listed build:
  `node tools/build-site.mjs --install` runs `npm ci` in each and assembles the site.
- To start at No. 1, delete their folders, their entries in `challenges.json` and their notices in
  `THIRD-PARTY-NOTICES.md`, then run `node tools/build-readme.mjs`. The site cannot be assembled from an empty manifest,
  so the gate fails until your first build is listed; the skill adds the entry before it runs the gate.

**What must not be published.** The gate scans every tracked file for user-home paths, host names, MAC addresses,
credentials and a few names of the original owner's. Add patterns for your own account name, host names and device
serials to `PATTERNS` in `tools/gate.mjs`, so a run cannot publish them. That file is public too, so write a pattern
that matches without spelling out more than it must. The scan matches known patterns; it does not guarantee that
nothing private is published.

**Git identity and the hook.** Set a repo-local identity (`git config user.name`, `git config user.email`; a GitHub
no-reply address keeps your email out of a public history) and `git config core.hooksPath tools/githooks`, which
checks each commit message against the grammar in [GOVERNANCE.md](GOVERNANCE.md). The skill stops if no identity is
set.

## 3. Notes for the run (optional)

The skill reads its notes file first, if it exists: `~/.claude/end-of-week-challenge.local.md` in Claude Code,
`~/.codex/end-of-week-challenge.local.md` in Codex. It is yours, it is not in the repository, and it is where anything
about your machine goes:

- where your other projects are. Round one's suggestions are drawn from them;
- where your weekly usage figures can be read during a run: in Claude Code, a file your statusline or a usage log
  keeps, with the 7-day usage percentage and the time to the reset (Codex reads its own usage limits when it can).
  Without one the skill asks you for both figures, sizes the build conservatively and keeps to the reset time;
- where the metered cost of a session can be read, for the README's build cost. Without one that line says "not
  metered";
- your hardware, and anything that may be holding the GPU;
- anything on the machine that is off limits.

Three things can steer a run, and the later wins where they differ: the skill, then your notes, then anything you type
after the command.

## 4. Start a run

Near the end of your week, start your agent in your clone and run, in Claude Code:

```text
/end-of-week-challenge
```

or in Codex:

```text
$end-of-week-challenge
```

Either takes notes for this run only after the command:

```text
/end-of-week-challenge something with sound; phone first; spend no more than 10% of the week
```

You start each run yourself. Nothing is scheduled, and neither agent can start the skill on its own.

Both copies are project skills, so each is there whenever its agent starts in the clone. To run one from anywhere, copy
`.claude/skills/end-of-week-challenge/` into `~/.claude/skills/`, or `.agents/skills/end-of-week-challenge/` into
`~/.codex/skills/`, and give the clone's path in your notes.

## What a run does

**It publishes.** Running the skill is your approval for one push to `main` at the end of a finished run. That push makes
the source public and redeploys the whole site. The skill holds the push and asks you instead when:

- the build ships any of your own data or files (anything from another project of yours): it builds and commits, then
  has you review what was selected;
- the gate does not pass;
- the run stopped unfinished. Everything stays committed locally, unpushed, with no manifest entry.

**It reads about your work.** To ground its suggestions, the skill looks at your other projects as your notes,
CLAUDE.md and AGENTS.md files and your agent's memory describe them. What it builds from that becomes public, so use your notes to say
what is off limits.

**It asks seven questions, and may ask a little more.** Four questions, then three follow-ups, then no check-ins. Before
those it may ask for your usage figures, or what share of the week to spend if the reset is more than two days away or
more than about half the week is unspent. Your agent's permission or approval prompts still apply throughout: its
settings decide which commands stop for your approval.

**It stops at the reset, finished or not.** If you name a smaller share of the week, it stops when that share is used
up or the reset arrives, whichever comes first. Nothing carries over into the new week.

**It designs before it codes.** After the questions, the agent writes the build's `architecture.md`, an `AGENTS.md`
on how to work on it, and a plan for each largely independent task in `plans/`, and commits them before any code.

**It spends the allowance, not just stays under it.** The agent reaches a releasable first version early, then keeps
building it out and polishing it, one committed unit at a time with its tests passing, until the allowance is used. It
checks usage at each unit of work when it has a source to read, holds back about the last tenth for the release, and
may stop early only with a reason it gives in its closing report. These are rules the skill follows, not a spending cap that anything else enforces.

**Claude Code's commits carry Claude attribution trailers; Codex's carry none**, by rule 4 of
[GOVERNANCE.md](GOVERNANCE.md). Change that rule, and say so in your notes, if you want otherwise. Either way the build
is labeled with the model that made it.

## Afterwards

The run ends with a report: what it built and why, the live address, what it verified and how, what is unfinished or
uncertain, and the usage at start and finish. The new build is in its own folder with its own README, listed in
`challenges.json`, on the index page and in the root README's gallery. [CHALLENGES.md](CHALLENGES.md) is the contract a
build meets, if you want to add one by hand.
