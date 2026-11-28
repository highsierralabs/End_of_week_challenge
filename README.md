# End of week challenge

**Seven questions, then Claude builds on its own.**

A Claude Code skill and the builds it has made. Whatever is left of a week's Claude subscription before it resets goes
into one build: Claude proposes projects drawn from your own work, or picks one itself if you choose *Surprise me*,
asks seven questions, then designs, builds, tests and ships it without further direction.

**[See the builds](#the-builds) · [Run your own](#run-your-own) · [Read the skill](.claude/skills/end-of-week-challenge/SKILL.md)**

<!-- BEGIN featured -->
<!-- Generated from challenges.json by tools/build-readme.mjs. Edit the manifest, not this block. -->
<p align="center">
<a href="https://highsierralabs.github.io/End_of_week_challenge/wheelwork/"><img src="Wheelwork/docs/screenshots/orrery.gif" alt="The orrery runs, its case parts to show the gear train turning, and the view closes in on the Earth and Moon"></a>
<br>
<b>Wheelwork.</b> Open a clockwork solar system, change its gears and see how it drifts against the sky.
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
<a href="https://highsierralabs.github.io/End_of_week_challenge/wheelwork/"><img src="Wheelwork/docs/screenshots/card.jpg" alt="A brass orrery with its walnut case open: a tower of spoked gear wheels under an engraved plate, the planets on stalks above"></a>
<br>
<b>4. Wheelwork</b>
<br>
Open a clockwork solar system, change its gears and see how it drifts against the sky.
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/wheelwork/"><b>Try it</b></a> &middot; <a href="Wheelwork/README.md">Behind the build</a>
</td>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/lightbox/"><img src="Lightbox/docs/screenshots/card.jpg" alt="Seven thin beams of white light skim a table, cross behind a glass rod and fan out fringed with colour"></a>
<br>
<b>3. Lightbox</b>
<br>
Arrange glass, gems and mirrors, then watch the light settle into a picture.
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/lightbox/"><b>Try it</b></a> &middot; <a href="Lightbox/README.md">Behind the build</a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/drumhead/"><img src="Drumhead/docs/screenshots/card.jpg" alt="The two isospectral twin drums, struck, with vermilion and blue contours of their vibration"></a>
<br>
<b>2. Drumhead</b>
<br>
Draw a shape. Strike it. Hear the drum you made.
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/drumhead/"><b>Try it</b></a> &middot; <a href="Drumhead/README.md">Behind the build</a>
</td>
<td width="50%" valign="top">
<a href="https://highsierralabs.github.io/End_of_week_challenge/cascade/"><img src="Cascade/docs/screenshots/card.jpg" alt="A 1 PeV proton shower striking the ground under a night sky"></a>
<br>
<b>1. Cascade</b>
<br>
Follow a cosmic-ray shower down through the atmosphere and onto the high desert.
<br>
<a href="https://highsierralabs.github.io/End_of_week_challenge/cascade/"><b>Try it</b></a> &middot; <a href="Cascade/README.md">Behind the build</a>
</td>
</tr>
</table>

**[Browse the full series](https://highsierralabs.github.io/End_of_week_challenge/)**
<!-- END builds -->

## How it works

[`.claude/skills/end-of-week-challenge/SKILL.md`](.claude/skills/end-of-week-challenge/SKILL.md) is the whole brief.
Run as `/end-of-week-challenge`, Claude:

1. **Reads the budget**: the week's usage and the time to the reset. If more than half the week is left, it asks before
   spending it. It sizes the build to what is left, keeps the last tenth for the release and stops at the reset.
2. **Asks seven questions**, in two rounds. Round one offers three builds grounded in your own work (one close to it,
   one tangential, one from outside it) and *Surprise me*, which picks a fourth it keeps secret until it ships, plus
   questions on ambition, your material and the look. Round two has three follow-ups on the chosen direction.
3. **Builds on its own**: no check-ins, one commit per unit of work, tested in a real browser on the production build
   served from a subfolder.
4. **Ships**: a README with a lead GIF and a closing build cost, third-party notices, a manifest entry with a card
   picture and clip, the gate, a release tag and one push, which redeploys the site. Then it opens the live pages to
   confirm they work.
5. **Reports** what it built and why, what it verified, what is unfinished and the usage at start and finish.

## Run your own

You need Claude Code on a Pro or Max subscription, Node 24, git and a GitHub account. A GPU helps: most builds use one,
and the gate's smoke tests run each build in GPU Chromium. The **[first-run guide](docs/GETTING_STARTED.md)** has each
step in full.

1. **Fork this repository** and clone your fork. In the fork's Settings, under Pages, set the source to *GitHub
   Actions*. The site deploys only from a public repository.
2. **Make it yours**: set `owner` in `challenges.json`, run `node tools/build-readme.mjs` so this page links to your
   site, add your own names to the gate's public-safety patterns, and set a repo-local git identity and the commit
   hook.
3. **Optionally, leave notes for the run** in `~/.claude/end-of-week-challenge.local.md`: where your other projects
   are, where your usage figures can be read, your hardware, what is off limits.
4. **Near the end of your week**, start Claude Code in your clone and run:

   ```text
   /end-of-week-challenge
   ```

   You start each run yourself; nothing is scheduled. Anything you type after the command (an idea, a constraint, a
   share of the week to spend) wins over the skill for that run.

Before the first run, know that:

- **it publishes.** Running the skill is your approval for one push to `main` at the end of a finished run, and that push
  makes the source and the site public. It holds the push and asks instead when the build ships your own data or
  files, when the gate fails, or when the run stopped unfinished;
- **it reads about your work.** Round one's suggestions come from your other projects, as your notes, CLAUDE.md files
  and Claude Code memory describe them, and the build that comes of it is public;
- **seven questions is not seven interactions.** The skill may first ask for your usage figures or what share of the
  week to spend, and Claude Code's permission prompts still apply: your permission mode decides which commands stop for
  your approval;
- **it stops at the reset, finished or not.** A smaller share of the week, if you name one, can end the run sooner.
  Nothing carries over into the new week, and an unfinished build stays committed locally and unpushed. These are
  rules the skill follows from the usage figures it can read, not a spending cap that anything else enforces;
- **commits carry Claude attribution trailers**, by rule 4 of [docs/GOVERNANCE.md](docs/GOVERNANCE.md). Change that
  rule, and say so in your notes, if you want otherwise.

## How this repository is run

Each build lives in its own folder and is listed in `challenges.json`. A push to `main` rebuilds all of them into one
Pages site, and the gallery above is generated from the same manifest. Both link to whichever repository they are built
in, so a fork points at itself. A gate (each build's checks, build and smoke test, the assembled site, this page's
gallery, the commit-message audit, a public-safety scan, a clean tree) runs before every push.

See [docs/CHALLENGES.md](docs/CHALLENGES.md) for how a build is added, [docs/GOVERNANCE.md](docs/GOVERNANCE.md) for the
rules (id-prefixed commit messages, one commit per unit of work, no automated commits, no rewriting of pushed history)
and [docs/changes/LEDGER.md](docs/changes/LEDGER.md) for the change ledger.

```bash
git config core.hooksPath tools/githooks   # enable the commit-message hook
node tools/build-site.mjs                  # build every challenge and assemble the site in _site/
node tools/build-readme.mjs                # rewrite this page's gallery from challenges.json
node tools/gate.mjs                        # the closeout gate
```

MIT licence ([LICENSE](LICENSE)); third-party notices in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
