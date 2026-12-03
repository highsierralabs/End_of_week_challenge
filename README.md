# End of week challenge

**Seven questions, then a coding agent builds on its own.**

A skill for coding agents and the builds it has made. Whatever is left of a coding agent's weekly subscription before
it resets goes into one build: the agent proposes projects drawn from your own work, or picks one itself if you choose
*Surprise me*, asks seven questions, then designs, builds, tests and ships it without further direction.

<!-- BEGIN links -->
<!-- Generated from challenges.json by tools/build-readme.mjs. Edit the manifest, not this block. -->
**[See the builds](https://highsierralabs.github.io/End_of_week_challenge/) · [Run your own](#run-your-own) · Read the skill: [Claude Code](.claude/skills/end-of-week-challenge/SKILL.md) · [Codex](.agents/skills/end-of-week-challenge/SKILL.md)**
<!-- END links -->

<!-- BEGIN featured -->
<!-- Generated from challenges.json by tools/build-readme.mjs. Edit the manifest, not this block. -->
<p align="center">
<a href="https://highsierralabs.github.io/End_of_week_challenge/disco-salvage/"><img src="DiscoSalvage/docs/screenshots/disco-salvage.gif" alt="A ship gathers a train of bright cores, delivers them to a moving pink dance floor and shoots panels off a laser-firing mirror moon"></a>
<br>
<b>Disco Salvage.</b> Tow a train of glittering cores to a roving dance floor, build a synth track and shatter the Mirror Moon.
<br>
<sub>Made by GPT-6.2-Astra in Codex</sub>
</p>
<!-- END featured -->

## The builds

*Try it* opens the live build. *Behind the build* is its README: how it works, what was verified, its limits and, from
Lightbox on, what the run cost.

<!-- BEGIN builds -->
<!-- Generated from challenges.json by tools/build-readme.mjs. Edit the manifest, not this block. -->
<table>
<tr>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/disco-salvage/"><img src="DiscoSalvage/docs/screenshots/card.jpg" alt="Chrome and pink Disco Salvage lettering beside a mirrored sphere studded with neon crystals under a green aurora"></a>
<br>
<b>8. Disco Salvage</b>
<br>
Tow a train of glittering cores to a roving dance floor, build a synth track and shatter the Mirror Moon.
<br>
<sub>Made by GPT-6.2-Astra in Codex</sub>
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/disco-salvage/"><b>Try it</b></a> &middot; <a href="DiscoSalvage/README.md">Behind the build</a>
</td>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/junction/"><img src="Junction/docs/screenshots/card.jpg" alt="A four-intersection city grid during a run, with yellow vehicles queued at protected crossings and signal controls to the right"></a>
<br>
<b>7. Junction</b>
<br>
Tune four traffic lights, run a fictional city and find a fairer way through.
<br>
<sub>Made by GPT-6-Sol in Codex</sub>
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/junction/"><b>Try it</b></a> &middot; <a href="Junction/README.md">Behind the build</a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/endpaper/"><img src="Endpaper/docs/screenshots/card.jpg" alt="A bouquet pattern on the marbling bath: rows of fanned plumes in teal, gold, crimson and white"></a>
<br>
<b>6. Endpaper</b>
<br>
Float colour on a bath, comb it into a pattern and pull a marbled print to keep.
<br>
<sub>Made by Claude Fable 5.2 in Claude Code</sub>
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/endpaper/"><b>Try it</b></a> &middot; <a href="Endpaper/README.md">Behind the build</a>
</td>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/loom/"><img src="Loom/docs/screenshots/card.jpg" alt="A Honeysuckle coverlet on the loom, indigo pattern on natural cotton, the warp rising behind it towards the reed"></a>
<br>
<b>5. Loom</b>
<br>
Weave a coverlet pick by pick on a wooden floor loom, then take the cloth off the loom.
<br>
<sub>Made by Claude Opus 5.5 in Claude Code</sub>
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/loom/"><b>Try it</b></a> &middot; <a href="Loom/README.md">Behind the build</a>
</td>
</tr>
</table>

The 4 newest of 8 builds are shown. **[Browse the full series](https://highsierralabs.github.io/End_of_week_challenge/)**
<!-- END builds -->

## How it works

**Choose a direction.** The agent offers three builds drawn from your own work: one close to it, one tangential and one
from outside it. Pick one, or pick *Surprise me* and it chooses a fourth that it keeps secret until it ships.

**Answer seven questions.** Four to begin with, the choice of build among them, then three follow-ups. They settle the
direction, the ambition, what of yours it may use and the look before any building starts.

**Let it build and report.** The agent works on its own and spends the week's allowance: a releasable first version
early, then building it out and polishing it until the allowance is used. It tests the build in a real browser, runs the
repository's gate and ships with one push, which redeploys the site. Its closing report says what it built and why, what
it verified, what is unfinished and what the run used against its allowance. Each build is labeled with the model that
made it.

The skill comes in two copies that set the same challenge, one for each coding agent, and each is the whole brief:

| Agent | Skill | Start a run with |
|---|---|---|
| Claude Code | [`.claude/skills/end-of-week-challenge/SKILL.md`](.claude/skills/end-of-week-challenge/SKILL.md) | `/end-of-week-challenge` |
| Codex | [`.agents/skills/end-of-week-challenge/SKILL.md`](.agents/skills/end-of-week-challenge/SKILL.md) | `$end-of-week-challenge` |

## Run your own

You need Claude Code on a Pro or Max subscription or Codex on a plan with a weekly usage limit, Node 24, git and a GitHub account. A GPU
helps: most builds use one, and the gate's smoke tests run each build in GPU Chromium. The
**[first-run guide](docs/GETTING_STARTED.md)** has each step in full.

1. **Fork this repository** and clone your fork. In the fork's Settings, under Pages, set the source to *GitHub
   Actions*. The site deploys only from a public repository.
2. **Make it yours**: set `owner` in `challenges.json`, run `node tools/build-readme.mjs` so this page links to your
   site, add your own names to the gate's public-safety patterns, and set a repo-local git identity and the commit
   hook.
3. **Optionally, leave notes for the run** in `~/.claude/end-of-week-challenge.local.md` (Claude Code) or
   `~/.codex/end-of-week-challenge.local.md` (Codex): where your other projects are, where your usage figures can be
   read, your hardware, what is off limits.
4. **Near the end of your week**, start your agent in your clone and run `/end-of-week-challenge` in Claude Code or
   `$end-of-week-challenge` in Codex.

   You start each run yourself; nothing is scheduled. Anything you type after the command (an idea, a constraint, a
   share of the week to spend) wins over the skill for that run.

Before the first run, know that:

- **it publishes.** Running the skill is your approval for one push to `main` at the end of a finished run, and that push
  makes the source and the site public. It holds the push and asks instead when the build ships your own data or
  files, when the gate fails, or when the run stopped unfinished;
- **it reads about your work.** Round one's suggestions come from your other projects, as your notes, CLAUDE.md and
  AGENTS.md files and your agent's memory describe them, and the build that comes of it is public;
- **seven questions is not seven interactions.** The skill may first ask for your usage figures or what share of the
  week to spend, and your agent's permission or approval prompts still apply: its settings decide which commands stop
  for your approval;
- **it stops at the reset, finished or not.** A smaller share of the week, if you name one, can end the run sooner.
  Nothing carries over into the new week, and an unfinished build stays committed locally and unpushed. These are
  rules the skill follows from the usage figures it can read, not a spending cap that anything else enforces;
- **Claude Code's commits carry Claude attribution trailers and Codex's carry none**, by rule 4 of
  [docs/GOVERNANCE.md](docs/GOVERNANCE.md). Change that rule, and say so in your notes, if you want otherwise.

## How this repository is run

Each build lives in its own folder and is listed in `challenges.json`. A push to `main` rebuilds all of them into one
Pages site, and the gallery above is generated from the same manifest. Both link to whichever repository they are built
in, so a fork points at itself. A gate (each build's checks, build and smoke test, the assembled site, this page's
gallery, the commit-message audit, a public-safety scan, a clean tree) runs before every push.

See [docs/CHALLENGES.md](docs/CHALLENGES.md) for how a build is added, [docs/GOVERNANCE.md](docs/GOVERNANCE.md) for the
rules (id-prefixed commit messages, one commit per unit of work, no automated commits, no rewriting of pushed history)
and [docs/changes/LEDGER.md](docs/changes/LEDGER.md) for the change ledger.

MIT licence ([LICENSE](LICENSE)); third-party notices in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
