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
<a href="https://highsierralabs.github.io/End_of_week_challenge/muon-hunt/"><img src="MuonHunt/docs/screenshots/muon-hunt.gif" alt="The camera comes down from the sky to a stone block; a telescope counts for a week while the radiograph sharpens to a bright patch, a marker goes onto the room and the stone opens on it"></a>
<br>
<b>Muon Hunt.</b> Count cosmic-ray muons through a pyramid, a mine or a volcano and find the chamber hidden inside, then hide a room of your own for a friend.
<br>
<sub>Made by Claude Sonnet 5.5 in Claude Code</sub>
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
<a href="https://highsierralabs.github.io/End_of_week_challenge/muon-hunt/"><img src="MuonHunt/docs/screenshots/card.jpg" alt="A limestone block in the desert at dusk, its hidden room found: a glowing cyan plume rises along the telescope's line of sight beside a radiograph with a bright patch"></a>
<br>
<b>13. Muon Hunt</b>
<br>
Count cosmic-ray muons through a pyramid, a mine or a volcano and find the chamber hidden inside, then hide a room of your own for a friend.
<br>
<sub>Made by Claude Sonnet 5.5 in Claude Code</sub>
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/muon-hunt/"><b>Try it</b></a> &middot; <a href="MuonHunt/README.md">Behind the build</a>
</td>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/ergosphere/"><img src="Ergosphere/docs/screenshots/card.jpg" alt="A black hole's shadow with a thin bright ring, behind a white disk of gas whose far side is bent by gravity into an arch over the shadow and a second arc beneath it"></a>
<br>
<b>12. Ergosphere</b>
<br>
Open a real black hole or build your own, fly round it, feed it stars and planets, and merge holes to see and hear the waves.
<br>
<sub>Made by Claude Fable 5.2 in Claude Code</sub>
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/ergosphere/"><b>Try it</b></a> &middot; <a href="Ergosphere/README.md">Behind the build</a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/night-clerk/"><img src="NightClerk/docs/screenshots/card.jpg" alt="A lit mountain observatory above two blue and amber recorder traces and the clerk’s three standing orders."></a>
<br>
<b>11. Night Clerk</b>
<br>
Work the night desk at a mountain observatory and decide which signals are worth waking the scientist for.
<br>
<sub>Made by GPT-6.2-Astra in Codex</sub>
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/night-clerk/"><b>Try it</b></a> &middot; <a href="NightClerk/README.md">Behind the build</a>
</td>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/afterglow/"><img src="Afterglow/docs/screenshots/card.jpg" alt="The studio playing a demo song: six coloured tracks across the song's sections, the drum grid of the chorus with the playhead, and a striped neon sun over a glowing grid"></a>
<br>
<b>10. Afterglow</b>
<br>
Write an 80s synthwave track on a step grid and piano roll, mix it, and take it away as a WAV, a link or a video.
<br>
<sub>Made by Claude Fable 5.2 in Claude Code</sub>
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/afterglow/"><b>Try it</b></a> &middot; <a href="Afterglow/README.md">Behind the build</a>
</td>
</tr>
</table>

The 4 newest of 13 builds are shown. **[Browse the full series](https://highsierralabs.github.io/End_of_week_challenge/)**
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
  [docs/GOVERNANCE.md](docs/GOVERNANCE.md). Change that rule, and say so in your notes, if you want otherwise;
- **the Claude Code skill brings three session hooks**, declared in its own file and active only in a session that ran
  it. They run one script from the skill's folder, which reads the agent's notes and messages for signs of something
  gone wrong with the run and points it at the incident log. It writes nothing but a small memory of what it has
  already asked, in the system's temporary folder.

## How this repository is run

Each build lives in its own folder and is listed in `challenges.json`. A push to `main` rebuilds all of them into one
Pages site, and the gallery above is generated from the same manifest. Both link to whichever repository they are built
in, so a fork points at itself. A gate (each build's checks, build and smoke test, the assembled site, this page's
gallery, the incident log, the commit-message audit, a public-safety scan, a clean tree) runs before every push.

See [docs/CHALLENGES.md](docs/CHALLENGES.md) for how a build is added, [docs/GOVERNANCE.md](docs/GOVERNANCE.md) for the
rules (id-prefixed commit messages, one commit per unit of work, no automated commits, no rewriting of pushed history),
[docs/changes/LEDGER.md](docs/changes/LEDGER.md) for the change ledger and
[docs/changes/INCIDENTS.md](docs/changes/INCIDENTS.md) for what went wrong with a run itself: an agent writes that down
when it happens, and the gate fails until each entry has been reported, fixed or dismissed.

MIT licence ([LICENSE](LICENSE)); third-party notices in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
