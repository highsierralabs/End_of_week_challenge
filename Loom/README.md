# Loom

**A wooden floor loom in your browser. Thread it, tie up the treadles, weave cloth pick by pick, and take it off the
loom.**

![Picks of a Whig Rose coverlet woven at the fell: the shed opens, the shuttle crosses, the beater packs the pick, then the view draws back over the cloth](docs/screenshots/loom.gif)

Live: **https://highsierralabs.github.io/End_of_week_challenge/loom/** · Validation: [validation.html](https://highsierralabs.github.io/End_of_week_challenge/loom/validation.html)

Cloth is two sets of threads crossing at right angles. On a loom, every warp end passes through the eye of a heddle on
one shaft; each treadle is tied to some shafts and lifts them; the lifted ends part from the rest and the shuttle
carries the weft through the gap. Which shaft each end is on (the threading), which shafts each treadle lifts (the
tie-up) and the order the treadles are pressed (the treadling) decide everything about the cloth. Weavers write those
three down as a draft.

Loom is a jack loom with lams, built to the warp it carries, that weaves whatever draft you give it. Nothing in it is a
picture of cloth. The cloth is drawn from the drawdown, crossing by crossing, by a shader that finds which yarn is on
top at each point and shades a round, plied yarn diving under its neighbours; and whether the cloth will hold
together, come off as two cloths, or open into a tube is worked out from the crossings alone.

It runs on WebGL2 in current desktop and phone browsers. Nothing leaves the device.

## What you can do

- **Weave.** *Weave a pick* (or the space bar) presses the draft's next treadle: the lams pull down, the jacks lift
  the shafts, the shed opens, the shuttle crosses on the race and the beater packs the pick against the fell. *Run*
  keeps weaving at the speed you set; *Unweave* (backspace) takes a pick out. Press a treadle yourself, by clicking it
  or with the number keys, and the cloth records that pick instead: the status line says when the cloth has gone off
  the draft. The fell moves back as you weave and returns when the warp is advanced.
- **Look.** Five views: the weaver's seat, the fell, the side, the treadles and their tie-up cords, the cloth from
  above. Hover any part for its name and what it is doing.
- **The pattern book.** Twenty-eight drafts: plain weave, basket, twills, herringbone, point twill diamonds, rosepath,
  five- and eight-shaft satins, houndstooth and log cabin, summer and winter, four double cloths, and twelve drafts
  read from two public-domain weaving books: eight overshot coverlets (Whig Rose, Lily of the Valley, Honeysuckle,
  Single Chariot-Wheels, Butternut, Turkey-Foot, Monk's Belt from Mary Meigs Atwater's *Shuttle-Craft Book* of 1928, The
  Big Diamond from Edward Worst's *Foot-Power Loom Weaving* of 1918), M's and O's, Huck, and Atwater's Goose-Eye and
  Herring-Bone.
- **Draw your own blocks.** Fill squares on a small grid. Loom finds the blocks the picture needs (columns filled in the
  same rows are one block), says what each structure would take (overshot: four blocks at most, one per pattern pick;
  summer and winter: two shafts plus one per block; double weave: four per block) and writes the draft.
- **The draft.** Click the threading, tie-up, treadling and colour strips to change any of it; the drawdown, the
  verdict and the loom follow. Up to 24 shafts and 24 treadles, or a liftplan. Open and save WIF, the Weaving
  Information File that weaving programs exchange drafts in.
- **Will it hold?** A line at the top of the panel says whether the cloth hangs together, comes apart (and which threads
  fall out), or is two layers, and in that case whether the weft joins them into a tube or a cloth woven double width.
  It also gives the longest float, in threads and millimetres.
- **Yarns and cloth.** Colour, fibre, thickness and twist of every yarn; the sett and the beat, with the share of the
  cloth each set of threads covers.
- **Off the loom.** The draft woven to the size of a scarf over a rail, a table runner or a stuffed cushion, and draped
  by a particle cloth simulation. *Close up* builds twelve ends by twelve picks of the cloth from real yarn geometry,
  forty times life size: each yarn two plies twisted round each other, each ply its fibres twisted the other way.
- **The tour.** Thirteen stops for someone who has never seen a loom, from what a shed is to why there is no satin on
  six shafts.

## How it works

**The draft and the drawdown** (`src/core/draft.ts`). A draft is a threading (shaft per end), a rising-shed tie-up
(shafts per treadle), a treadling (treadles per pick) or a liftplan, and the yarns. The drawdown is the Boolean product
of the three: end *e* lies on pick *p* exactly when its shaft is one the pick lifts.

**Hanging together** (`src/core/fabric.ts`). At every crossing Loom draws an arrow from the lower thread to the upper.
A set of threads can be lifted clean off the rest when no arrow leaves it, so the cloth hangs together exactly when the
arrow graph is strongly connected (Tarjan's algorithm). When it is not, the strongly connected pieces are the layers,
in order from the top. A thread that is a piece on its own is not woven in. Two layers are then followed along each
shuttle: the picks of one shuttle are one thread turning at the selvedges, so a turn between picks in different layers
joins them at that edge. Joined at neither edge, two cloths; at one, a cloth woven double width; at both, a tube.

**Block weaves** (`src/core/blocks.ts`). Overshot, summer and winter and block double weave are generated from a
profile (blocks across, blocks up): overshot threads each block alternating its two shafts so that odd and even shafts
alternate across the whole warp and the tabby always weaves; summer and winter threads each unit 1, pattern, 2,
pattern, and ties the pattern weft down at every fourth end; double weave gives each block four shafts and a layer on
top.

**The historical drafts** (`src/core/historical.ts`, `data-src/`). Each was read from a page scan of the book, with a
pixel reader and by eye, and checked thread by thread: overshot threadings alternate odd and even shafts and their
blocks are pairs of adjacent shafts. The books write a sinking shed; Loom ties the blanks instead, which is Atwater's
own rule for a loom that only lifts and opens the same sheds. Threadings start at the book's right, as the books say to
read them. Printed treadlings are used as printed (including a probable misprint in Whig Rose, which is kept and
named); "as drawn in" is worked out by Atwater's rule of one pattern shot fewer than the ends under each block,
counted round the end of the repeat. `data-src/drafts-notes.md` says what was read where, with page numbers, links to
the scans and a confidence for every field.

**The loom** (`src/app/view/loom3d.ts`). The frame, beams, shafts, heddles, reed, lams, jacks, treadles and cords are
built in three.js to the warp's width and the draft's shafts and treadles; the cords show the tie-up. Each pick is
animated in four phases (press, throw, beat, release), and the model only records the pick when the beater lands. The
warp between the fell and the heddles, the heddles on each shaft and the wires of the reed are drawn as sheets of
analytically anti-aliased stripes that fade to their mipmapped average coverage far away, so a hundred threads a
centimetre neither vanish nor shimmer.

**The cloth shader** (`src/app/view/weave.ts`). The drawdown, a face colour per crossing (mipmapped, for distance),
and per-thread colour and width live in textures, the picks in a ring so a long cloth needs no more texture than it
shows. For each pixel the shader finds its crossing, which yarn is on top, how far across that yarn it is and whether
the yarn dives under its neighbour there, and shades a round, plied yarn; the back face is the same with over and under
exchanged. Two local rules fill in what a flat drawdown cannot show: a crossing whose threads both lie under another
layer (double weave) shows the threads spreading over it, and a fine tabby between two thick pattern floats (overshot)
is covered by them.

**Off the loom** (`src/core/drape.ts`, `src/app/view/offloom.ts`). The cloth is a grid of particles whose rows and
columns are its threads. Each substep moves them under gravity, then solves every thread at once as one linear system,
so a thread keeps its length under its own weight instead of stretching by a few per cent as plain position-based
cloth does; shear, bending, contact with the rail, table or bench, and Coulomb friction follow. The cushion is two
sheets sewn at their edges and held at a stuffed volume. The pieces start draped and come to rest in a second or two,
and the pattern on them is the draft repeated to their size, drawn by the same cloth shader. The close-up builds each
yarn along a crimped path over and under its neighbours, winds its plies round that path at the yarn's twist, and
winds fibres round each ply the other way.

## Validation

The [validation page](https://highsierralabs.github.io/End_of_week_challenge/loom/validation.html) runs Loom's own
modules in the browser and sets each result beside a known answer. All 42 agree:

- **The drawdown**: every floor-loom draft in the pattern book drawn down by Loom and by a plain integer matrix
  product of its threading, tie-up and treadling.
- **Satins**: a brute force over every step on 3 to 16 shafts finds no regular satin on 4 or 6 shafts and agrees with
  Loom's list of steps for every *n*; the number of steps is Euler's phi(*n*) - 2; an 8-shaft satin hangs together.
- **Hanging together**: plain weave, a twill and a satin hang together; the three published designs that fall apart
  although every strand goes over and under (Hoskins and Thomas 1991, Figure 1.1) fall apart; the three double cloths
  are told apart as two cloths, a tube and double width.
- **Block weaves**: 200 random overshot profiles alternate odd and even shafts; 100 random summer and winter designs
  never float more than three.
- **Historical drafts**: Honeysuckle woven "as drawn in" by Atwater's rule gives back the treadling she prints; the
  blocks of Turkey-Foot come in the order of its printed treadling; and each of the twelve drafts, as transcribed, is
  sound, has tabby picks that weave plain all the way across, and hangs together. That last check is one of internal
  consistency: it cannot catch a misread thread that still makes sound cloth.
- **WIF files**: every draft written and read back unchanged; a hand-written WIF 1.1 file with a sinking shed, a 0-999
  colour range and inches read and converted.
- **The cloth simulation**: a strip hung between two pins lies within 0.02% of its span of the catenary of the same
  length, with the expected sag; a scarf hung as the app hangs it stretches its threads by well under 2% and comes to
  rest; a runner on a table stays finite and at rest; a stuffed cushion holds its target volume to within 3%.

![The validation page](docs/screenshots/validation.png)

## Pictures

| | |
|---|---|
| ![Honeysuckle at the fell with the shed open](docs/screenshots/fell.jpg) | ![A Whig Rose coverlet from above](docs/screenshots/coverlet.jpg) |
| *Honeysuckle (Atwater No. 6) at the fell, the shed open.* | *Whig Rose, woven rose fashion from Atwater's printed treadling.* |
| ![The draft editor](docs/screenshots/draft.jpg) | ![Double weave squares](docs/screenshots/doubleweave.jpg) |
| *The draft: threading, tie-up, treadling and drawdown.* | *Double weave: each square one colour's cloth over the other.* |
| ![The treadles and their tie-up cords](docs/screenshots/treadles.jpg) | ![The loom from the side](docs/screenshots/side.jpg) |
| *Under the loom: treadles, tie-up cords and lams.* | *Lily of the Valley on the loom, from the side.* |
| ![A houndstooth scarf over a rail](docs/screenshots/scarf.jpg) | ![A Whig Rose table runner](docs/screenshots/runner.jpg) |
| *Off the loom: a houndstooth scarf.* | *A Whig Rose runner on a walnut table.* |
| ![A cushion on a bench](docs/screenshots/cushion.jpg) | ![The yarn close-up](docs/screenshots/yarn.jpg) |
| *A double weave cushion cover, lightly stuffed.* | *Close up: plied yarns in a 2/2 twill, forty times life size.* |

## What was verified, and how

- **`npm run check`**: typecheck, lint and 60 unit tests: the draft model, drawdown and floats; the hangs-together
  analysis, layers and selvedge joins; satins; overshot, summer and winter and double weave; WIF reading and writing
  (sinking shed, comments after values, ends on two shafts refused); the historical drafts, including Honeysuckle's
  printed treadling; the block designer; double width opened out; and 24 tests of the cloth simulation (catenary,
  stretch, rest, determinism, cushion volume, friction, a timing bound).
- **`npm run smoke`**: the production build served from `/loom/` in GPU Chromium at 1440x900 and at 390x844 with
  touch. Boot and a drawn picture; weaving by button, space bar, number key and a treadle clicked in the scene;
  unweaving, Run and Pause, a whole repeat, the fell moving back; all five views; all 28 drafts; the verdict on a double
  cloth; editing the threading, tie-up and treadling; a yarn colour and the sett; the scarf, runner and cushion settling;
  the close-up; all 13 tour stops; untying a shaft; a WIF file saved and opened again; the validation page (42 of 42);
  no page errors anywhere. Then a boot on the software renderer. It passes.
- **`node scripts/browsers.mjs`**: Playwright's Firefox and WebKit builds boot, draw, weave a pick, load a historical
  draft, drape a scarf and pass the validation page, with no page errors.
- **Reviews.** Two read-only Codex reviews of the code: the first found eight problems (among them the drape never
  stepping in the live app, yarn colours converted to linear twice, and picks recorded from the draft rather than as
  thrown), of which seven were fixed and one was not a defect (WIF allows no comment on a text line); the second found
  nine (a texture ring too short at the densest beat, undisposed textures, a reversed `smoothstep`, an infinite loop in
  `settle` for a zero step, wording), all fixed. A visitor QA pass at desktop, two tablet sizes and phone found 23 (a
  drag that drifted to the wrong shaft, touch scrolling that edited the draft, the hidden loom answering the pointer off
  the loom, panels opening scrolled past their content, a WIF error shown out of view, double width not opening out,
  and others); all were fixed or answered in the app, as listed in the ledger (EOWC-FIX-20261128-010 and
  EOWC-CHG-20261128-011).
- **By eye**: every view, every family of drafts, the three pieces off the loom and the close-up were looked at in
  screenshots during the build.

Not verified:

- No real phone or tablet: touch was Chromium's emulation. No Safari: WebKit's Playwright build stands in for it.
- The sound was switched on and checked for errors, not listened to.
- The cloth simulation was checked against the catenary and against its own invariants, not against measurements of
  real cloth. Its stiffness is scaled from yarn size only.
- The historical drafts rest on one scan of each book; they were read by a pixel reader and checked by eye in parts,
  not thread by thread throughout (`data-src/drafts-notes.md` says which).
- Frame rate on a slow device: only a boot on the software renderer.

## Limits

- The loom is drawn to look right, not built to measure. Every lifted shaft rises the same height, so the shed is
  idealised, and the jack-and-lam linkage is drawn, not simulated.
- Yarn widths come from their diameters and the sett. Real cloth settles: yarns flatten, crimp is shared between warp
  and weft, and thick and thin picks take different room. Loom gives every pick the same height and fills in the two
  cases where that matters most (double weave, overshot) with local rules, not by solving the yarn paths.
- The drape uses one stiffness model for every fibre, scaled by yarn size, and does not handle the cloth touching
  itself.
- Loom does not plan a warp: no yarn quantities, take-up, shrinkage or warping order.
- The historical drafts rest on one scan of each book. Worst's text gives The Big Diamond a repeat of 168 ends where 130
  are drawn; Loom threads the 130. Atwater prints no treadling for Monk's Belt; Loom weaves it as drawn in.

## Run it

```bash
npm ci
npm run dev        # http://127.0.0.1:5210/
npm run check      # typecheck, lint, unit tests
npm run build      # dist/
npm run smoke      # the production build in GPU Chromium, from a subfolder, desktop and phone
node scripts/browsers.mjs           # Firefox and WebKit (needs npx vite preview on 5211, and npx playwright install firefox webkit)
node scripts/build-historical.mjs   # regenerate src/core/historical-data.ts from data-src/drafts.json
node scripts/clip.mjs all           # the README stills and clip (needs npx vite preview on 5211, and ffmpeg)
```

## Sources

- Mary Meigs Atwater, *The Shuttle-Craft Book of American Hand-Weaving*, The Macmillan Company, New York, 1928. Public
  domain in the United States since 1 January 2024. Scan: https://archive.org/details/shuttlecraftbook028554mbp
- Edward F. Worst, *Foot-Power Loom Weaving*, The Bruce Publishing Company, Milwaukee, 1918. Scan:
  https://archive.org/details/loomweafootpower00worsrich
- J. A. Hoskins and R. S. D. Thomas, "The patterns of the isonemal two-colour two-way two-fold fabrics", *Bulletin of
  the Australian Mathematical Society* 44 (1991) 33-43, Figure 1.1: the fabrics that fall apart on the validation page.
- B. Grunbaum and G. C. Shephard, "Satins and twills: an introduction to the geometry of fabrics", *Mathematics
  Magazine* 53 (1980) 139-161, and C. R. J. Clapham, "When a fabric hangs together", *Bulletin of the London
  Mathematical Society* 12 (1980) 161-164. Neither could be read for this build (both closed access); what Loom uses
  from them, the lift-off criterion and its graph form, is stated in Hoskins and Thomas and in R. E. Griswold's notes
  "When a Fabric Hangs Together (Or Doesn't)" (2004) and "Satin Counters" (2004), and proved directly in the code's
  comments.
- WIF, the Weaving Information File, version 1.1 (Maple Hill Software, 1997), http://www.mhsoft.com/wif/wif1-1.txt .
  Loom implements it; the specification is not reproduced here.

## Build cost

What the build took, from Claude Code's own records of the session: its usage meter, and the transcripts of the main
session and its subagents, summed by [`tools/build-cost.mjs`](../tools/build-cost.mjs). The run started on 28 November
2026 at 11:53 Pacific. The figures stop at 14:38, when this section was written: the README, the manifest entry and the
pictures were done, and the release commit, the gate, the push and the check of the live site were still to come.

| | |
|---|---|
| Elapsed, wall clock | 2 h 45 min |
| Model time, as metered (API time, subagents included; some ran in parallel) | 3 h 20 min |
| Models | Claude Opus 5.5 (`claude-opus-5-5`) for the main session and four subagents; Claude Sonnet 5.5 (`claude-sonnet-5-5`) for the two thin subagents that handed the reviews to Codex |
| API responses | 764 |
| Output tokens | 1,192,699 |
| Input tokens: uncached / written to cache / read from cache | 1,552 / 2,374,421 / 282,758,148 |
| Cost at API prices, as metered by Claude Code | $94.20 |
| The account's weekly meter (all models) during the run | from 19% to 24% |

| Agent | API responses | Output | Cache writes | Cache reads | First to last response |
|---|---:|---:|---:|---:|---:|
| Main session (design, core, loom, shader, editor, tour, fixes, release) | 290 | 449,237 | 719,063 | 142,005,482 | 165 min |
| Subagent: the cloth simulation | 154 | 429,213 | 655,126 | 60,165,968 | 85 min |
| Subagent: public-domain drafts and the mathematics of fabrics, read from the sources | 221 | 191,602 | 548,485 | 61,520,488 | 40 min |
| Subagent: visitor QA in the browser | 86 | 105,672 | 374,403 | 18,746,993 | 30 min |
| Subagent: first Codex review (hand-off only) | 7 | 9,573 | 41,579 | 175,733 | 5 min |
| Subagent: second Codex review (hand-off only) | 6 | 7,402 | 35,765 | 143,484 | 6 min |

How to read these:

- **The dollar figure is an estimate, not a bill.** The run was on a subscription. $94.20 is what Claude Code's meter
  says the same calls would cost at API prices.
- **The two code reviews are not in these figures.** They were done by Codex on its own account; only the small
  Claude subagents that passed the brief over and brought the report back are counted here. What Codex spent was not
  measured.
- **Almost all input is cache reads.** Every API call re-reads the conversation so far, so 764 calls read 283 million
  tokens from cache while writing under 2.4 million new ones.
- **The weekly meter is the account's, not this session's.** Another session was running on the same account during
  the build, so the five points are an upper bound on this build's share. The operator set a ceiling of 20 points for
  the run.
- **Not counted:** the build machine's own work (rendering on the GPU, test, smoke and browser runs, the stills and the
  clip), and the GitHub Actions run that deploys the site.

The same hours by commit time: the weaving core at 12:48; the loom, the cloth shader, the editor, the historical
drafts, the tour, the cloth simulation and the validation page at 13:52; the fixes from the second review and the
visitor pass at 14:31; double width opened out at 14:34.
