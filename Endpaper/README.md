# Endpaper

**Marble paper in your browser. Float colour on a bath, rake and comb it, lay a sheet on it and lift off the print.
Then take the print away as a picture up to 7680 pixels across, a pen-plotter drawing, or a tile for a 3D printer.**

![The bench makes a paper by itself: drops set one inside another in rows, a stylus drawn through each row to fold them into hearts, then the sheet laid on the bath and lifted off with the print on it](docs/screenshots/endpaper.gif)

Live: **https://highsierralabs.github.io/End_of_week_challenge/endpaper/**

Marbled paper is made on water. Colours are floated on a tray of thickened water, where each one that lands pushes the
others aside. They are drawn into patterns with a stylus, rakes and combs, and a sheet of paper laid on the surface for
a moment takes the whole pattern up. It is an old craft: floating-ink papers survive in Japan from the early twelfth
century, the earliest dated sheet of the Persian and Turkish kind is from 1496, and in Europe marbled paper has covered
and lined books since the seventeenth century. The lining paper inside a book's cover is its endpaper.

Endpaper is a marbler's bench. Nothing on it is painted, and nothing is a fluid simulation either. Every drop, comb
pass and stroke is a rule for how the surface moves, and the colour at any point of the paper is found by running all
of those rules backwards from that point until it lands inside a drop. A paper is therefore a short list of what was
done, and can be drawn again at any size without going soft.

It runs on WebGL2 in current desktop and phone browsers. Nothing leaves the device.

## What you can do

- **Watch.** The page opens with the bench working by itself through the pattern book: colour thrown from a brush, the
  rake drawn to and fro, the comb pulled through, the sheet laid and lifted, with a line under the tray saying what the
  marbler is doing. Touch the bath at any moment and it is yours as it stands. **H** puts the interface away.
- **Float colour.** Touch the bath to let a drop fall; hold for a bigger one. *Sprinkle* shakes droplets from a brush
  where you drag; *Throw* covers the whole bath. The clear jar is gall water, which lands like colour and leaves a hole.
- **Move it.** Draw through the colour with the *stylus*; drag the *rake*, a row of pins as wide as the bath; swipe to
  pull a fine *comb* straight through; touch to turn a *curl*. Three sizes of each. Undo and redo go back and forward a
  whole action at a time.
- **The pattern book.** Eleven papers written down as the movements that make them: Stone, Italian vein, Gel-git,
  Nonpareil, Bouquet, French curl, Hearts, Shawl, Suminagashi, Spanish wave, and one of the page's own. *Watch it made*
  has the bench make one and hand over the bath; *On the bath now* puts it there at once.
- **Lay the paper.** The sheet goes down across the bath and comes off turned over, so the print is the mirror image of
  what you made, as a real print is. Rock the sheet as it goes down (the wave button) and it prints in bands of light
  and shade: the Spanish wave.
- **Change the colours** at any time, even after the print is pulled: the paper remembers which ink lies where, not
  what colour it was.
- **Save the picture.** A PNG traced afresh at the size you choose, up to 7680 pixels on the long side, or A4 and A3 at
  300 dots per inch, or cut to the shape of your screen.
- **Make it real.** The same print as shapes: an SVG of outlines for a pen plotter, each boundary drawn once and the
  strokes ordered to save pen travel; an SVG hatched in layers, one pen per ink; an SVG of closed shapes in layers for
  a cutter or a laser; a zip of STL solids, one per colour on a base, for a printer that changes filament; or one STL
  with each colour at its own height, for a single nozzle. A picture shows what the file holds before you download it.
- **Keep it.** Papers are kept in the browser as the list of what was done, so a kept paper goes back on the bath to be
  changed, printed again or saved larger. They can also be saved to and opened from a file.
- **Listen.** Two switches, both off until you ask: the sounds of the bath, and music made from what you do.

![The bench: a bouquet on the bath, the inks, the tools and the paper waiting](docs/screenshots/bench.jpg)

| | |
|---|---|
| ![The show: a rake half way down a bath of stones](docs/screenshots/show.jpg) | ![The sheet going down on a bath of hearts](docs/screenshots/lay.jpg) |
| *The show. The rake is half way down the tray: colour behind it is drawn out, colour ahead is untouched.* | *The sheet going down. The colour shows faintly through the wet paper.* |
| ![Make it real: a stepped tile of French curls for a 3D printer, with a picture of what the file holds](docs/screenshots/make.jpg) | ![On a phone](docs/screenshots/phone.jpg) |
| *Make it real: French curls as a stepped coaster, with the shapes the file is made from.* | *On a phone the sheet stands upright.* |

## The papers

| | | |
|---|---|---|
| ![Stone](docs/screenshots/paper-stone.jpg) | ![Italian vein](docs/screenshots/paper-vein.jpg) | ![Gel-git](docs/screenshots/paper-getgel.jpg) |
| *Stone (Turkish; battal): colour thrown, nothing more.* | *Italian vein: a rain of gall water crowds the colour into veins.* | *Gel-git: a rake drawn to and fro, both ways.* |
| ![Nonpareil](docs/screenshots/paper-nonpareil.jpg) | ![Bouquet](docs/screenshots/paper-bouquet.jpg) | ![French curl](docs/screenshots/paper-curl.jpg) |
| *Nonpareil: gel-git, then a fine comb once.* | *Bouquet (peacock): a two-row comb drawn through a nonpareil in waves.* | *French curl: whorls on a ground of stones.* |
| ![Hearts](docs/screenshots/paper-hearts.jpg) | ![Shawl](docs/screenshots/paper-shawl.jpg) | ![Suminagashi](docs/screenshots/paper-suminagashi.jpg) |
| *Hearts: nested drops, a stylus through each row.* | *Shawl: rows of S-curves through a gel-git.* | *Suminagashi: rings of ink, and a breath across them.* |
| ![Spanish wave](docs/screenshots/paper-spanish.jpg) | ![Frost](docs/screenshots/paper-frost.jpg) | ![The outlines of a bouquet, as a plotter file](docs/screenshots/outlines.png) |
| *Spanish wave: an ordinary stone pattern, the sheet rocked as it is laid.* | *Frost: the page's own.* | *A bouquet as the pen plotter gets it.* |

Every picture above is the page's own PNG export of that paper.

## The look

The look was left to the build. A marbler's bench is dark wood and one tray of colour, so that is all there is: the
bench is dark and plain, the interface is a few cream marks in a bookish serif (no font is shipped; the page asks for
the reader's own Palatino, Iowan or Georgia), and every strong colour on the screen is ink on the bath. The panels are
the colour of the paper. Nothing is drawn from a picture file: the wood, the water's light, the grain of the paper and
the tools are shaders and a canvas.

## How it works

**A bath of maps** (`src/core/ops.ts`). Colour floating on thickened water is pushed aside but never squeezed away, so
every action is a map of the plane that keeps areas and can be run backwards.

- *A drop* of radius r at C moves every point P outward to C + (P - C) sqrt(1 + r^2 / |P - C|^2): exactly the room the
  new drop needs. This is the drop of Lu, Jaffer, Jin, Zhao and Mao, "Mathematical Marbling" (2012).
- *A comb pulled straight through* slides colour along its travel by z times the sum over its teeth of exp(-d / L), d
  being the distance from a tooth: Jaffer's exponential form of the tine line, summed over the teeth in closed form.
  A slide along one direction by an amount that depends only on the position across it keeps areas exactly.
- *A stylus* drawn along any path carries the water round it like a small cylinder moving through still water. Its
  step has the stream function c n L^2 / (L^2 + r^2), with n the distance to the side of the path; since it comes
  from a stream function the flow has no sources or sinks. Each step of 0.7 L is taken with the implicit midpoint
  rule, which keeps area exactly, solved by six rounds of substitution, which leaves an error in area of under 0.2%
  right beside the tine. This flow is the page's own choice. It is not Jaffer's Oseen-like stroke (stream function
  U y exp(-r / L)), which he fitted to a tank experiment.
- *A rake* is a row of such pins across the whole bath. The sum of the flow over an endless row has a closed form (the
  classical sums of 1 / ((x - k s)^2 + b^2) over all k), so a rake of any number of pins costs what a stylus does. That
  closed form is why the stylus is a cylinder and not something else.
- *A curl* turns colour about a point by an angle that falls away exponentially with distance from a small ring: a
  simpler cousin of that paper's circular tine. *A breath* is a gentle drift made of three plane waves, written as a
  stream function.

**Tracing back.** The colour at a point is found by running the operations backwards from the last. Before a drop, a
point outside it was at C + (P - C) sqrt(1 - r^2 / |P - C|^2); a point inside it has that drop's ink, and the search
ends. A point that survives to the beginning is bare. The same code in double precision (the reference, used by the
tests) and in GLSL (`src/gl/glsl.ts`) is compared point for point in the smoke test.

**Three passes** (`src/gl/renderer.ts`). Tracing every pixel through every operation on every frame costs pixels
times operations, too much once a paper has a thousand drops. So the bath is kept as a texture of ink labels: the
newest operations run live per pixel, so that a drop spreads and a comb crosses smoothly; older ones are *folded* into
the labels with a filter that never invents a label (of the four texels round a point, the label with the most weight
wins), so edges stay edges however often it is done; and whenever the bath is left alone, an *exact* pass from the
first operation replaces the folded labels a few tiles a frame. The picture at rest is always the true one. Pictures
and files are always traced exactly, at whatever size is asked.

**A paper is a list** (`src/core/gestures.ts`). What is saved, undone and replayed is the list of gestures: a drop
here, a flick of forty droplets with this seed, a stroke along this path, a comb pass at this angle. The operations
are worked out from the gestures the same way every time, each measure kept to the four decimals a saved piece
holds, so what is on screen is exactly what a saved piece gives back. Most kept papers are a few kilobytes.

**The print** is the bath seen from below: the sheet takes the colour on its underside and is turned over, so left and
right change places. A sheet rocked as it is laid meets the bath unevenly: paper at distance a along the laying
direction lands at a + (A / 2) sin(2 pi a / w), and where it is stretched over the bath the pigment lies thinner. The
print's colour c becomes 1 - (1 - c)^g with g = 1 + (pi A / w) cos(2 pi a / w), the shading rule of Jaffer's "Pigment
Transport in Paint Marbling" (2019), with the sideways part of his motion left out.

**Shapes from pixels** (`src/core/fab/`). For a plotter, a cutter or a printer the print is traced exactly as one ink
label per pixel at four pixels to the smallest feature wanted, cleaned (a majority filter removes what is too thin to
make; islands too small are given to a neighbour), and turned into a planar partition: every boundary between two
regions is one chain of points, smoothed once, shared by both, and checked not to cross any other. From the partition
come the SVG files (outlines drawn once and ordered greedily to shorten pen-up travel; hatching clipped to each ink's
regions; closed shapes in layers) and the solids (each region faced and extruded; the stepped tile's walls built in
bands so that neighbouring heights share their vertices). STL, a store-only ZIP and a streaming PNG encoder are
written here too, so a phone can save a picture larger than any canvas it could make.

**Sound** (`src/audio/`). Nothing is recorded; every sound is made in the page with Web Audio. A drop is a short
tone whose pitch rises as it dies, the way a bubble rings in water, with a tick for the splash; bigger drops are lower
and longer. A tool through the bath is filtered noise that follows its speed and is silent when it stops. The music is
made from what is done: a quiet pad moves through the chords of a mode chosen from the colours on the bench, and
every action plays notes drawn from the chord of the moment, set on a loose grid, so nothing a visitor does can sound
wrong. A drop is a plucked note, its octave from the lightness of the ink; a rake is a roll and a glide that follows
the tool; a stylus is one held tone; laying the paper hushes everything; the print arrives with a small cadence.

## What was verified, and how

- **`npm run check`**: typecheck, lint and 420 unit tests (one more, a 16,000-pixel PNG, runs only when asked).
  - *The maps and the piece* (54): every operation keeps areas, measured as the determinant of its backward map at
    4,000 points each, half of them crowded round the tine (to rounding for the drop, the comb, the curl and the shimmy;
    within 0.3% for the stepped flows); a drop's forward and backward maps undo each other; the comb's closed form
    against the plain sum over its teeth; the endless row against 4,001 single tines; fourteen drops keep their areas
    to within 4% on a 520-pixel grid through later drops, a comb, a stroke and a curl; a piece written and read back
    gives exactly the same operations, for a hand-drawn stroke and for all eleven papers; files that are not pieces,
    or would never finish drawing, are refused; every paper plays on both shapes of sheet with inks its palette has.
  - *The file makers* (245): region areas equal pixel counts exactly before smoothing and the regions still tile the
    sheet after it; no boundary crosses another on hard inputs (threads one pixel wide, checkerboards, masks) or in a
    fuzz over random sheets; every triangulation is proved before use; solids are closed with the
    expected volumes, by index and with coincident points joined; SVG read back by a strict XML parser, ZIP by
    Python's `zipfile`, PNG by `node:zlib`; timing bounds.
  - *The sound* (121): scales and chords, the mapping from ink and place to pitch, the grid, voice stealing, bounded
    voices under a flood of calls, `resume()` and `suspend()` against contexts that refuse or answer late.
- **`npm run smoke`**: the production build served from `/endpaper/` in GPU Chromium at 1440 x 900, on a phone
  viewport with touch, at eight window sizes from 320 to 1280 pixels wide, and on the software renderer: 80 checks.
  Every tool by pointer; a held drop; undo and redo; hurried hands (two taps before the first has spread, a tool
  changed in mid-press); a bath cleared and brought back, the same piece operation for operation; all eleven papers put on the bath, the shader agreeing with
  the double-precision reference at 5,184 points on each (worst under 0.2% of points in the runs made here, all on boundaries); a set of colours with
  fewer inks; the sheet laid and lifted; a saved picture decoded and compared pixel by pixel with the mirror image of
  the bath (over 99.5% of pixels inside the range of colour predicted for their ink, grain off); an A4 picture
  downloaded; all five kinds of file downloaded and read back (SVG sized in millimetres with no bad numbers; every
  zip checksum; every STL, with coincident points joined, having each edge shared by exactly two faces); a paper
  kept, put back and removed; the show playing, printing, stopping on a print and handing the bath over; the Spanish
  wave handed over to be laid rocked; the sounds switching on; no page errors anywhere. It passes.
- **`node scripts/browsers.mjs`**: Playwright's Firefox and WebKit builds boot with a paper, draw it, agree with the
  reference (0 of 4,096 points differ), lay the paper, trace and encode a picture and prepare a plotter file in the
  worker, with no page errors.
- **`node scripts/audio-check.mjs`**: the sound rendered in an offline audio context in Chromium, 61 checks: each
  kind of event sounds and decays to silence; a two-minute session of 1,596 events peaks at 0.45 of full scale with
  no clipping, NaN or offset; the same seed gives the same samples; each layer switches off to exact silence.
- **Reviews.** Three read-only Codex reviews and a visitor QA pass, each of which found real defects.
  - The first review, of the engine and the page, found ten: a crafted file that would freeze the page, a second tap
    cutting the first drop short, a drop left on the bath but out of the piece when the tool was changed in mid-press,
    the print's buttons lost after stopping the show, a saved stroke coming back with a different number of steps,
    and others. Nine were fixed; the tenth, that a comb in mid-pass does not keep areas, is stated under Limits.
  - The second, of the file makers and the sound, found eight: solids reported closed that a slicer would find
    pinched, music voices growing without bound when switched quickly, a check on holes that could take cubic time,
    `resume()` resolving when the browser had refused, an ink name that could make an SVG invalid, lengths sent to
    the sound in the wrong units, a preview described as the file itself, and two tests that proved less than they
    said. All were fixed, the first by opening every corner where four shapes meet before solids are raised.
  - The third, of the fixes themselves, found eleven: the show pushing the visitor's put-by bath off the shelf, a
    held drop escaping a change of colours, files that could be delivered after the paper had changed, and others.
    All were fixed.
  - The QA pass, at desktop, laptop, tablet and phone sizes by mouse and by touch, found 24: a smaller set of colours
    turning an ink black and making the paper impossible to reopen; work wiped by Skim or Watch with no way back;
    Space pressing the last button again; hidden controls reachable from the keyboard; a file that contradicted the
    panel when the kind was changed in mid-preparation; the top bar cut off at some widths; a phone on its side left
    with a bath the size of a stamp. They were fixed or answered as the ledger lists (EOWC-FIX-20261128-018), bar two
    that are stated under Limits: the bath cannot be drawn on from the keyboard, and single precision has an end.
- **By eye**: every paper, the show at several moments, the sheet going down and coming up, the panels, and the
  layouts at desktop, tablet and phone sizes were looked at in screenshots during the build.

Not verified:

- **No real phone or tablet.** Touch was Chromium's emulation, and speed on a real phone is unmeasured. On the
  software renderer, the slowest stand-in to hand, a nonpareil settled to its exact picture in about 15 seconds and
  the show ran at a few frames a second.
- **No Safari.** WebKit's Playwright build stands in for it.
- **The sound has not been listened to.** Its levels, spectra, decay and keys were measured; whether a drop sounds
  like water, or the music is pleasant, nobody has judged.
- **Nothing has been made.** No file was opened in a slicer or in plotter or cutter software, and nothing was
  plotted, cut or printed. The SVGs were drawn by browsers and parsed by a strict XML reader; the STLs were read back
  only by this repository's own readers.
- **The papers were written from descriptions**, not checked against real sheets by measure, and their author has
  never marbled. Where the sources disagree on a recipe, one reading was taken.

## Limits

- **It is geometry, not fluid.** Each action moves the surface at once, by a rule. There is no inertia, no
  viscosity to set, and colours never mix, thin or sink. A drop always spreads to the size asked, however full the
  bath is; on a real bath colours spread less as the surface fills, and the walls of the tray push back.
- **The stylus and the rake are this page's own flow**, chosen because it can be summed over a row of pins in
  closed form, not fitted to a tank. Each step keeps area to within 0.2%, not exactly.
- **A comb in mid-pass is a picture for the eye.** While it crosses, the half-made pass does not keep areas; the
  finished pass does, exactly, and only finished passes are part of a piece.
- **Single precision has an end.** On the papers in the book the shader and the double-precision reference agree to
  within 0.2% of points. After many comb passes across one another, colour is drawn into threads finer than single
  precision can follow, and the two part company on the finest of them: in one long hand-made session about 4% of
  sample points differed. Pictures and files come from the shader.
- **Files are made from pixels.** For a plotter, a cutter or a printer the print is traced at up to 2,048 pixels
  across and cleaned first, so lines thinner than the stated width are gone, and a pattern as fine as a nonpareil
  becomes blobs on a coaster. No allowance is made for the width of a cut or of a nozzle. The bands of a Spanish wave
  are shading, and are not in the files.
- **Up to sixteen inks, one shape of sheet** (very nearly the proportions of an A-size page, upright or on its side).
- **The bath cannot be drawn on from the keyboard.** The pattern book, Throw, laying the paper, saving and keeping
  all work from it.
- **The Spanish wave** uses the shading rule of the source and the lengthwise motion of the sheet only.

## Run it

```bash
npm ci
npm run dev        # http://127.0.0.1:5220/   (?show=0 opens on a clean bath, ?make=bouquet puts a paper on it)
npm run check      # typecheck, lint, unit tests
npm run build      # dist/
npm run smoke      # the production build in GPU Chromium, from a subfolder, desktop and phone
node scripts/browsers.mjs      # Firefox and WebKit (needs npx vite preview, and npx playwright install firefox webkit)
node scripts/audio-check.mjs   # the sound, measured in an offline audio context
node scripts/clip.mjs all      # the README pictures and clip (needs ffmpeg)
```

## Sources

- Shufang Lu, Aubrey Jaffer, Xiaogang Jin, Hanli Zhao and Xiaoyang Mao, "Mathematical Marbling", *IEEE Computer
  Graphics and Applications* 32(6), 2012, pp. 26-35, doi:10.1109/MCG.2011.51: marbling as a composition of
  area-keeping maps traced backwards, and the drop.
- Aubrey Jaffer, "Oseen Flow in Paint Marbling", arXiv:1702.02106: the exponential fall-off of a tine line, and that
  the pulls of parallel tines add. His notes at https://people.csail.mit.edu/jaffer/Marbling/ and "Pigment Transport
  in Paint Marbling" (2019), on the same site: the paper moved as it is laid, and the shading that follows.
- For how the papers are made: M. Ugur Derman, "Ebru", *TDV Islam Ansiklopedisi* 10 (1994), pp. 80-82; the Turkish
  Ministry of Education's textbook *Ebru-I* (Ankara, 2025); Roberts and Etherington's dictionary of bookbinding terms,
  as hosted on Conservation OnLine (cool.culturalheritage.org); the University of Washington Libraries' Decorated and
  Decorative Paper Collection, pattern guide; and the published instructions of the marbler Galen Berry
  (marbleart.us). Where they disagree (whether gel-git is raked one way or both; peacock or bouquet) the recipe here
  takes one reading and the pattern book gives both names.
- For the dates in the opening paragraph: the *Sanjurokunin-shu* of 1112 (suminagashi), a sheet dated 1496, and
  Roberts and Etherington on Europe ("in use in Holland by 1598 ... England from about 1655").
- Richard J. Wolfe, *Marbled Paper: Its History, Techniques, and Patterns* (University of Pennsylvania Press, 1990) is
  the standard history. It was not read for this build; what is said here does not rest on it.

No code, text or image from any of these is reproduced. The formulas are theirs; the programs are this repository's.

## Build cost

What the build took, from Claude Code's own records of the session: its usage meter, and the transcripts of the main
session and its subagents, summed by [`tools/build-cost.mjs`](../tools/build-cost.mjs). The run started on 28 November
2026 at 15:35 Pacific. The figures stop at 19:09, when this section was written: the code, the pictures and the rest
of this README were done, and the manifest entry, the release commit, the gate, the push and the check of the live site
were still to come.

| | |
|---|---|
| Elapsed, wall clock | 3 h 35 min |
| Model time, as metered (API time, subagents included; several ran in parallel) | 5 h 33 min |
| Models | Claude Fable 5.2 (`claude-fable-5-2`) for the main session and four subagents; Claude Sonnet 5.5 (`claude-sonnet-5-5`) for the three thin subagents that handed the reviews to Codex |
| API responses | 733 |
| Output tokens | 2,006,814 |
| Input tokens: uncached / written to cache / read from cache | 1,488 / 4,683,958 / 306,336,264 |
| Cost at API prices, as metered by Claude Code | $191.18 |
| The account's weekly meter (all models) during the run | from 24% to 41% |

| Agent | API responses | Output | Cache writes | Cache reads | First to last response |
|---|---:|---:|---:|---:|---:|
| Main session (design, the maps, shaders and renderer, bench, show, recipes, panels, fixes, release) | 212 | 587,750 | 895,528 | 115,583,002 | 215 min |
| Subagent: the file makers (tracing, SVG, solids, ZIP, PNG) | 152 | 553,575 | 1,464,764 | 73,556,539 | 118 min |
| Subagent: the sound (foley and score) | 93 | 476,499 | 662,721 | 35,614,491 | 98 min |
| Subagent: visitor QA in the browser | 147 | 184,397 | 504,512 | 50,411,943 | 77 min |
| Subagent: marbling's mathematics, recipes and history, read from the sources | 101 | 153,444 | 979,769 | 30,296,925 | 37 min |
| Subagent: first Codex review (hand-off only) | 6 | 9,995 | 37,702 | 148,572 | 7 min |
| Subagent: second Codex review (hand-off only) | 15 | 31,011 | 58,480 | 573,289 | 11 min |
| Subagent: third Codex review (hand-off only) | 7 | 10,143 | 80,482 | 151,503 | 12 min |

How to read these:

- **The dollar figure is an estimate, not a bill.** The run was on a subscription. $191.18 is what Claude Code's meter
  says the same calls would cost at API prices.
- **The three code reviews are not in these figures.** They were done by Codex on its own account; only the small
  Claude subagents that passed the brief over and brought the report back are counted here. What Codex spent was not
  measured.
- **Almost all input is cache reads.** Every API call re-reads the conversation so far, so 733 calls read 306 million
  tokens from cache while writing under 4.7 million new ones.
- **The weekly meter is the account's, not this session's.** If any other session ran on the account during the
  build, the seventeen points are an upper bound on this build's share. The operator set a ceiling of 40 points for
  the run.
- **Not counted:** the build machine's own work (tracing on the GPU, the unit, smoke, browser and audio runs, the
  pictures and the clip), and the GitHub Actions run that deploys the site.

The same hours by commit time: the bath (maps, renderer, bench and show) at 16:45; the sound at 17:50; the file
makers, and the print, files and wave that use them, at 18:12; the fixes from the visitor pass at 18:52; the fixes from
the review of those fixes at 19:04.
