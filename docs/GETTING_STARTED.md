# First run

How to run the End of week challenge on your own subscription, in your own fork. The [README](../README.md#run-your-own)
has the short form; this page has each step in full.

## What you need

- Claude Code on a Pro or Max subscription. The skill spends what is left of the subscription's week.
- Node 24, git and a GitHub account.
- A GPU helps. Most builds use one, and the gate's smoke tests run each build in GPU Chromium;
  `node tools/gate.mjs --no-smoke` skips them.

## 1. Fork and turn on Pages

Fork this repository and clone your fork. In the fork's Settings, under Pages, set the source to *GitHub Actions*. The
site deploys only from a public repository, at `https://<your account>.github.io/<repository name>/`.

## 2. Make it yours

**Your name.** In `challenges.json`, set `owner` to your name: it heads the index page.

**Your links.** Run `node tools/build-readme.mjs` and commit the result. The root README's featured clip and gallery are
generated from `challenges.json`, and their live links are worked out from your `origin` remote, so this is what points
the README at your site instead of the one you forked. The gate fails until it has been done. If your site is not at
the usual GitHub Pages address (a custom domain, say), set `site` at the top of `challenges.json` first.

**The example builds.** Keep them, or start your own series at No. 1:

- To keep them, install their dependencies once, because the gate checks and builds every listed build:
  `node tools/build-site.mjs --install` runs `npm ci` in each and assembles the site.
- To start at No. 1, delete their folders, their entries in `challenges.json` and their notices in
  `THIRD-PARTY-NOTICES.md`, then run `node tools/build-readme.mjs`. The site cannot be assembled from an empty manifest,
  so the gate fails until your first build is listed; the skill adds the entry before it runs the gate. The script
  the skill uses to sum a run's cost is `Lightbox/scripts/build-cost.mjs`; without that folder the skill sums the
  transcripts itself.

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

The skill reads `~/.claude/end-of-week-challenge.local.md` first, if it exists. It is yours, it is not in the
repository, and it is where anything about your machine goes:

- where your other projects are. Round one's suggestions are drawn from them;
- where your weekly usage figures can be read during a run: a file your statusline or a usage log keeps, with the
  7-day usage percentage and the time to the reset. Without one the skill asks you to run `/usage` and tell it both
  figures, sizes the build conservatively and keeps to the reset time;
- where the metered cost of a session can be read, for the README's build cost. Without one that line says "not
  metered";
- your hardware, and anything that may be holding the GPU;
- anything on the machine that is off limits.

Three things can steer a run, and the later wins where they differ: the skill, then your notes, then anything you type
after the command.

## 4. Start a run

Near the end of your week, start Claude Code in your clone and run:

```text
/end-of-week-challenge
```

or, with notes for this run only:

```text
/end-of-week-challenge something with sound; phone first; spend no more than 10% of the week
```

You start each run yourself. Nothing is scheduled, and Claude cannot start the skill on its own.

The skill is a project skill, so it is there whenever Claude Code starts in the clone. To run it from anywhere, copy
`.claude/skills/end-of-week-challenge/` into `~/.claude/skills/` and give the clone's path in your notes.

## What a run does

**It publishes.** Running the skill is your approval for one push to `main` at the end of a finished run. That push makes
the source public and redeploys the whole site. The skill holds the push and asks you instead when:

- the build ships any of your own data or files (anything from another project of yours): it builds and commits, then
  has you review what was selected;
- the gate does not pass;
- the run stopped unfinished. Everything stays committed locally, unpushed, with no manifest entry.

**It reads about your work.** To ground its suggestions, the skill looks at your other projects as your notes,
CLAUDE.md files and Claude Code memory describe them. What it builds from that becomes public, so use your notes to say
what is off limits.

**It asks seven questions, and may ask a little more.** Four questions, then three follow-ups, then no check-ins. Before
those it may ask for your usage figures, or what share of the week to spend if the reset is more than two days away or
more than about half the week is unspent. Claude Code's permission prompts still apply throughout: your permission mode
decides which commands stop for your approval.

**It stops at the reset, finished or not.** If you name a smaller share of the week, it stops when that share is used
up or the reset arrives, whichever comes first. The skill sizes the build to the allowance it has, checks usage at each
unit of work when it has a source to read, and holds back about the last tenth for the release. Nothing carries over
into the new week. These are rules the skill follows, not a spending cap that anything else enforces.

**Its commits carry Claude attribution trailers**, by rule 4 of [GOVERNANCE.md](GOVERNANCE.md). Change that rule, and
say so in your notes, if you want otherwise.

## Afterwards

The run ends with a report: what it built and why, the live address, what it verified and how, what is unfinished or
uncertain, and the usage at start and finish. The new build is in its own folder with its own README, listed in
`challenges.json`, on the index page and in the root README's gallery. [CHALLENGES.md](CHALLENGES.md) is the contract a
build meets, if you want to add one by hand.
