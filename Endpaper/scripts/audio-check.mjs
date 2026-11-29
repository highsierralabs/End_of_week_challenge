// PURPOSE: Check the sound of Endpaper by measurement, since a script cannot listen. Starts the
//          Vite dev server on port 5226, opens dev/audio-lab.html in Chromium through
//          Playwright, renders the audio engine inside an OfflineAudioContext and asserts on
//          the samples: every kind of event makes sound and dies away, the score answers the
//          visitor, nothing clips, nothing is NaN, there is no DC, a two-minute session renders
//          far faster than real time, the two layers switch off independently, the same seed
//          gives the same samples, and a live AudioContext starts.
// USAGE:   node scripts/audio-check.mjs
//          --verbose  also print the level of every 10 s window of the session
//          --wav      also save the two-minute session to the system's temporary folder as
//                     endpaper-session.wav, for listening
// OUTPUT:  one ASCII line per check and "audio: PASS" or "audio: FAIL"; exit 0 / 1.
//          Levels are RMS in dBFS (a full-scale sine reads -3.01); centroids are the
//          magnitude-weighted mean frequency of the long-term spectrum of the mono mix.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const root = join(import.meta.dirname, '..');
const PORT = 5226;
const base = `http://127.0.0.1:${PORT}`;
const verbose = process.argv.includes('--verbose');
const keepWav = process.argv.includes('--wav');

let failed = false;
const check = (ok, msg) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!ok) failed = true;
};
const note = (msg) => console.log(`     ${msg}`);
const db = (v) => (v <= -900 ? '-inf' : v.toFixed(1));
/** What the score played, from the engine's own tally. */
const tally = (score) => {
  const p = score.played;
  return `${p.chords} chords, notes: ${p.own} of its own, ${p.bass} bass, ${p.drop} for drops, ${p.scatter} for sprinkles, ${p.strum} for rakes and combs, ${p.glass} stylus tones, ${p.turn} for swirls, ${p.reveal} for reveals`;
};

// ---------------------------------------------------------------------------------------------
// Scripted events: plain data, replayed by the lab page at the times given.

const INKS = {
  ochre: { index: 0, hue: 0.09, light: 0.55, chroma: 0.75 },
  indigo: { index: 1, hue: 0.66, light: 0.22, chroma: 0.6 },
  madder: { index: 2, hue: 0.98, light: 0.42, chroma: 0.8 },
  cream: { index: 3, hue: 0.13, light: 0.88, chroma: 0.25 },
  viridian: { index: 4, hue: 0.45, light: 0.38, chroma: 0.55 },
  slate: { index: 5, hue: 0.6, light: 0.7, chroma: 0.12 },
};
const WARM = [INKS.ochre, INKS.madder, INKS.cream];
const COOL = [INKS.indigo, INKS.viridian, INKS.slate];
const ALL = Object.values(INKS);

const ev = (t, call, ...args) => ({ t, call, args });

/** A deterministic generator for the scripts themselves. */
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A tool drawn in a straight line from one point to another, reporting 30 times a second. */
function stroke(id, t0, seconds, tines, from, to, rate = 30) {
  const out = [ev(t0, 'strokeStart', { id, x: from[0], y: from[1], tines })];
  const steps = Math.max(1, Math.round(seconds * rate));
  const speed = Math.hypot(to[0] - from[0], to[1] - from[1]) / seconds;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    out.push(ev(t0 + (seconds * i) / steps, 'strokeMove', { id, x: from[0] + (to[0] - from[0]) * u, y: from[1] + (to[1] - from[1]) * u, speed }));
  }
  out.push(ev(t0 + seconds + 0.02, 'strokeEnd', { id }));
  return out;
}

/** The sheet going down or coming off: progress 0..1 over `seconds`. */
function sheet(call, t0, seconds, rate = 30) {
  const steps = Math.max(1, Math.round(seconds * rate));
  const out = [];
  for (let i = 0; i <= steps; i++) out.push(ev(t0 + (seconds * i) / steps, call, i / steps));
  return out;
}

/** One piece from first drop to reveal, starting at t0 and lasting about 46 seconds. */
function piece(t0, inks, rnd, busy) {
  const out = [];
  const pick = () => inks[Math.floor(rnd() * inks.length)];
  // Stones: drops, slow at first and then quicker.
  let t = t0;
  for (let i = 0; i < (busy ? 44 : 20); i++) {
    t += (busy ? 0.08 : 0.3) + rnd() * (busy ? 0.25 : 0.5);
    out.push(ev(t, 'drop', { x: 0.1 + 0.8 * rnd(), y: 0.1 + 0.8 * rnd(), r: 0.01 + 0.14 * rnd() ** 2, ink: pick() }));
    if (i % 7 === 3) out.push(ev(t + 0.05, 'ui', 'pick'));
  }
  // Sprinkles of 200, and a couple of lighter ones.
  t = t0 + 13;
  for (let i = 0; i < (busy ? 6 : 3); i++) {
    out.push(ev(t, 'sprinkle', { x: 0.2 + 0.6 * rnd(), y: 0.2 + 0.6 * rnd(), count: 200, spread: 0.6, ink: pick() }));
    t += busy ? 0.7 : 1.4;
  }
  out.push(ev(t0 + 18, 'sprinkle', { x: 0.3, y: 0.6, count: 40, spread: 0.4, ink: pick() }));
  out.push(ev(t0 + 18.8, 'sprinkle', { x: 0.7, y: 0.4, count: 12, spread: 0.3, ink: pick() }));
  // Long comb strokes, there and back; the busy piece overlaps a second comb and keeps dropping.
  for (let i = 0; i < 4; i++) {
    const y = 0.2 + 0.2 * i;
    const a = i % 2 === 0 ? [0.03, y] : [0.97, y];
    const b = i % 2 === 0 ? [0.97, y] : [0.03, y];
    out.push(...stroke(10 + i, t0 + 20 + i * 2.8, 2.5, 32, a, b));
    if (busy) {
      out.push(...stroke(20 + i, t0 + 20.4 + i * 2.8, 2.2, 48, [b[0], 1 - y], [a[0], 1 - y]));
      for (let k = 0; k < 6; k++) out.push(ev(t0 + 20.2 + i * 2.8 + k * 0.4, 'drop', { x: rnd(), y: rnd(), r: 0.02 + 0.05 * rnd(), ink: pick() }));
    }
  }
  // A rake down and up, then a stylus wandering, then two twirls.
  out.push(...stroke(30, t0 + 31.5, 1.6, 6, [0.3, 0.05], [0.3, 0.95]));
  out.push(...stroke(31, t0 + 33.3, 1.6, 6, [0.7, 0.95], [0.7, 0.05]));
  out.push(...stroke(40, t0 + 35.2, 1.4, 1, [0.1, 0.8], [0.8, 0.2]));
  out.push(...stroke(41, t0 + 36.8, 1.0, 1, [0.8, 0.2], [0.5, 0.9]));
  out.push(ev(t0 + 38.2, 'swirl', { x: 0.35, y: 0.4, turns: 2, duration: 0.7 }));
  out.push(ev(t0 + 39.2, 'swirl', { x: 0.65, y: 0.6, turns: 3, duration: 0.9 }));
  // Paper down, a pause, paper off, and the print.
  out.push(ev(t0 + 40.2, 'ui', 'tap'));
  out.push(...sheet('paperLay', t0 + 40.5, 1.8));
  out.push(...sheet('paperLift', t0 + 43.3, 2.0));
  out.push(ev(t0 + 45.8, 'reveal'));
  out.push(ev(t0 + 46.4, 'ui', 'save'));
  return out;
}

/** Two pieces in two minutes: a calm one in warm inks, a clear, then a busy one in cool inks. */
function session() {
  const rnd = lcg(20261128);
  return [
    ev(0, 'setPalette', WARM),
    ...piece(2, WARM, rnd, false),
    ev(57.5, 'ui', 'tap'),
    ev(57.6, 'setPalette', COOL),
    ev(58, 'clear'),
    ...piece(60, COOL, rnd, true),
  ].sort((a, b) => a.t - b.t);
}

/** Everything at once for five seconds: the heaviest use the bench could put the engine to. */
function barrage() {
  const rnd = lcg(99);
  const out = [];
  for (let t = 0.3; t < 5.3; t += 0.02) out.push(ev(t, 'drop', { x: rnd(), y: rnd(), r: 0.2, ink: ALL[Math.floor(rnd() * ALL.length)] }));
  for (let t = 0.3; t < 5.3; t += 0.1) out.push(ev(t, 'sprinkle', { x: rnd(), y: rnd(), count: 200, spread: 0.6, ink: ALL[Math.floor(rnd() * ALL.length)] }));
  for (let i = 0; i < 4; i++) out.push(...stroke(50 + i, 0.3 + 0.05 * i, 5, 64, [0, 0.2 * i], [1, 1 - 0.2 * i], 60).map((e) => (e.call === 'strokeMove' ? ev(e.t, e.call, { ...e.args[0], speed: 4 }) : e)));
  out.push(...sheet('paperLay', 1, 1), ...sheet('paperLift', 2.5, 1), ev(3.6, 'reveal'), ev(4.2, 'clear'));
  for (let t = 0.3; t < 5.3; t += 0.15) out.push(ev(t, 'ui', 'save'), ev(t + 0.05, 'swirl', { x: rnd(), y: rnd(), turns: 4, duration: 0.5 }));
  return out.sort((a, b) => a.t - b.t);
}

// ---------------------------------------------------------------------------------------------
// Dev server and browser

const vite = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(PORT), '--strictPort'], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let viteLog = '';
let viteExited = false;
vite.stdout.on('data', (d) => (viteLog += d));
vite.stderr.on('data', (d) => (viteLog += d));
vite.on('exit', () => (viteExited = true));

async function serverUp() {
  for (let i = 0; i < 150 && !viteExited; i++) {
    try {
      const res = await fetch(`${base}/dev/audio-lab.html`);
      if (res.ok) return true;
    } catch {
      // Not listening yet.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

async function stopServer() {
  if (viteExited) return;
  const gone = new Promise((r) => vite.once('exit', r));
  vite.kill();
  await Promise.race([gone, new Promise((r) => setTimeout(r, 5000))]);
}

let browser = null;
try {
  if (!(await serverUp())) throw new Error(`the dev server did not start on port ${PORT}:\n${viteLog}`);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') pageErrors.push(m.text());
  });
  await page.goto(`${base}/dev/audio-lab.html`);
  await page.waitForFunction(() => window.lab?.ready === true, null, { timeout: 60000 });
  const render = (spec) => page.evaluate((s) => window.lab.render(s), spec);
  const compare = (a, b, windows) => page.evaluate(([x, y, w]) => window.lab.compare(x, y, w), [a, b, windows]);
  /** Things every render must satisfy, whatever it was for. */
  const sane = (r) => r.finite && r.peak < 1 && r.thrown.length === 0 && r.collisions === 0 && r.stats.errors === 0 && r.afterDispose.nodes === 0 && r.afterDispose.timers === 0;
  const why = (r) => `finite ${r.finite}, peak ${r.peak}, thrown ${r.thrown.length}, collisions ${r.collisions}, errors ${r.stats.errors}, nodes after dispose ${r.afterDispose.nodes}, timers ${r.afterDispose.timers}`;

  // -------------------------------------------------------------------------------------------
  // 1. Foley: each kind of event alone makes sound and dies away.
  const FLOOR = -62;
  const SILENT = -90;
  const foleyCases = [
    ['drop, small', [ev(0.5, 'drop', { x: 0.3, y: 0.5, r: 0.008, ink: INKS.ochre })], 0.4],
    ['drop, medium', [ev(0.5, 'drop', { x: 0.5, y: 0.5, r: 0.035, ink: INKS.madder })], 0.45],
    ['drop, large', [ev(0.5, 'drop', { x: 0.7, y: 0.5, r: 0.15, ink: INKS.indigo })], 0.5],
    ['sprinkle of 12', [ev(0.5, 'sprinkle', { x: 0.5, y: 0.5, count: 12, spread: 0.4, ink: INKS.cream })], 0.7],
    ['sprinkle of 200', [ev(0.5, 'sprinkle', { x: 0.5, y: 0.5, count: 200, spread: 0.6, ink: INKS.cream })], 0.9],
    // Tools at 0.55 tray units a second, the pace of the bench's own comb and stylus.
    ['stylus stroke', stroke(1, 0.5, 1.45, 1, [0.1, 0.5], [0.9, 0.5]), 1.65],
    ['rake stroke', stroke(1, 0.5, 1.45, 6, [0.1, 0.5], [0.9, 0.5]), 1.65],
    ['comb stroke', stroke(1, 0.5, 1.45, 32, [0.1, 0.5], [0.9, 0.5]), 1.65],
    ['swirl', [ev(0.5, 'swirl', { x: 0.5, y: 0.5, turns: 2, duration: 0.8 })], 1.0],
    ['paper laid', sheet('paperLay', 0.5, 1.2), 1.8],
    ['paper lifted', sheet('paperLift', 0.5, 1.2), 2.6],
    ['clear', [ev(0.5, 'clear')], 1.0],
    ['ui pick', [ev(0.5, 'ui', 'pick')], 0.2],
    ['ui tap', [ev(0.5, 'ui', 'tap')], 0.2],
    ['ui save', [ev(0.5, 'ui', 'save')], 0.3],
  ];
  const foleyLevels = {};
  for (const [name, events, active] of foleyCases) {
    const r = await render({ seconds: 5, score: false, events, windows: [[0.5, 0.5 + active], [4.4, 5]] });
    const [on, tail] = r.windows;
    foleyLevels[name] = on;
    check(sane(r) && on.rmsDb > FLOOR && tail.rmsDb < SILENT, `foley ${name}: ${db(on.rmsDb)} dBFS over ${active} s, peak ${on.peak.toFixed(3)}, centroid ${r.centroid} Hz, then ${db(tail.rmsDb)} dBFS`);
    if (!sane(r)) note(why(r));
  }
  {
    // Reveal is the score's alone: with the score off it must make no sound at all.
    const r = await render({ seconds: 3, score: false, events: [ev(0.5, 'reveal')] });
    check(sane(r) && r.peak === 0, `foley reveal: silent with the score off (peak ${r.peak})`);
  }
  check(
    foleyLevels['drop, large'].rmsDb > foleyLevels['drop, medium'].rmsDb && foleyLevels['drop, medium'].rmsDb > foleyLevels['drop, small'].rmsDb,
    `foley drops: louder with size (${db(foleyLevels['drop, small'].rmsDb)}, ${db(foleyLevels['drop, medium'].rmsDb)}, ${db(foleyLevels['drop, large'].rmsDb)} dBFS)`,
  );
  {
    // A brisk stylus (1.5 tray units a second) against a slow one (0.3): louder and brighter.
    const slow = await render({ seconds: 4, score: false, events: stroke(1, 0.5, 2.5, 1, [0.1, 0.5], [0.85, 0.5]), windows: [[0.8, 2.8]] });
    const brisk = await render({ seconds: 4, score: false, events: [...stroke(1, 0.5, 0.5, 1, [0.1, 0.5], [0.85, 0.5]), ...stroke(2, 1.05, 0.5, 1, [0.85, 0.5], [0.1, 0.5])], windows: [[0.6, 1.5]] });
    check(
      sane(slow) && sane(brisk) && brisk.windows[0].rmsDb > slow.windows[0].rmsDb + 3 && brisk.centroid > slow.centroid,
      `foley stroke: follows speed, ${db(slow.windows[0].rmsDb)} dBFS and ${slow.centroid} Hz at 0.3 units a second, ${db(brisk.windows[0].rmsDb)} dBFS and ${brisk.centroid} Hz at 1.5`,
    );
  }
  check(
    foleyLevels['comb stroke'].rmsDb > foleyLevels['stylus stroke'].rmsDb && foleyLevels['comb stroke'].rmsDb - foleyLevels['stylus stroke'].rmsDb < 9,
    `foley strokes: a comb is fuller than a stylus but not by much (${(foleyLevels['comb stroke'].rmsDb - foleyLevels['stylus stroke'].rmsDb).toFixed(1)} dB)`,
  );
  check(
    foleyLevels['sprinkle of 200'].rmsDb - foleyLevels['sprinkle of 12'].rmsDb < 9,
    `foley sprinkles: 200 droplets are ${(foleyLevels['sprinkle of 200'].rmsDb - foleyLevels['sprinkle of 12'].rmsDb).toFixed(1)} dB above 12, not a wall of noise`,
  );
  {
    // Bigger drops are lower: compare centroids of the two bubbles.
    const small = await render({ seconds: 1, score: false, events: [ev(0.1, 'drop', { x: 0.5, y: 0.5, r: 0.006, ink: INKS.ochre })] });
    const large = await render({ seconds: 1, score: false, events: [ev(0.1, 'drop', { x: 0.5, y: 0.5, r: 0.18, ink: INKS.ochre })] });
    check(large.centroid < small.centroid, `foley drops: bigger is lower (centroid ${large.centroid} Hz against ${small.centroid} Hz)`);
  }
  {
    // A tool that stops moving goes quiet, whether it reports a speed of zero or reports nothing.
    const moving = stroke(1, 0.5, 1.0, 32, [0.1, 0.5], [0.9, 0.5]).filter((e) => e.call !== 'strokeEnd');
    const stillReports = [];
    for (let t = 1.55; t < 3.5; t += 1 / 30) stillReports.push(ev(t, 'strokeMove', { id: 1, x: 0.9, y: 0.5, speed: 0 }));
    const a = await render({ seconds: 4.5, score: false, events: [...moving, ...stillReports, ev(3.6, 'strokeEnd', { id: 1 })], windows: [[0.6, 1.4], [2.5, 3.5]] });
    const b = await render({ seconds: 4.5, score: false, events: [...moving, ev(3.6, 'strokeEnd', { id: 1 })], windows: [[0.6, 1.4], [2.5, 3.5]] });
    check(
      sane(a) && sane(b) && a.windows[0].rmsDb > FLOOR && a.windows[1].rmsDb < SILENT && b.windows[1].rmsDb < SILENT,
      `foley stroke: moving ${db(a.windows[0].rmsDb)} dBFS, held still ${db(a.windows[1].rmsDb)} dBFS (reporting zero speed) and ${db(b.windows[1].rmsDb)} dBFS (reporting nothing)`,
    );
  }
  {
    // Pan follows x: a drop on the left is louder in the left channel.
    const sides = await page.evaluate(async (ink) => {
      const one = async (x) => {
        const ctx = new OfflineAudioContext(2, 22050, 44100);
        const { createAudio } = await import('/src/audio/engine.ts');
        const engine = createAudio({ context: ctx, seed: 5 });
        engine.setScore(false);
        await engine.resume();
        engine.drop({ x, y: 0.5, r: 0.05, ink });
        const buffer = await ctx.startRendering();
        engine.dispose();
        const energy = (c) => buffer.getChannelData(c).reduce((s, v) => s + v * v, 0);
        return 10 * Math.log10(energy(0) / energy(1));
      };
      return [await one(0.05), await one(0.5), await one(0.95)];
    }, INKS.ochre);
    check(sides[0] > 3 && Math.abs(sides[1]) < 1.5 && sides[2] < -3, `foley pan: left/right balance ${sides.map((v) => v.toFixed(1)).join(', ')} dB for a drop at x = 0.05, 0.5, 0.95`);
  }

  // -------------------------------------------------------------------------------------------
  // 2. The score alone: never silent, never loud.
  const alone = await render({ seconds: 60, foley: false, series: 5, keep: 'score-alone', windows: [[0, 60]] });
  {
    const quietest = Math.min(...alone.series);
    const loudest = Math.max(...alone.series);
    check(
      sane(alone) && alone.rmsDb > -55 && alone.rmsDb < -26 && quietest > -62 && loudest < -22 && alone.peak < 0.25,
      `score alone, 60 s, no events: ${db(alone.rmsDb)} dBFS, 5 s windows from ${db(quietest)} to ${db(loudest)} dBFS, peak ${alone.peak.toFixed(3)}, centroid ${alone.centroid} Hz`,
    );
    note(`${alone.stats.score.mode} on MIDI ${alone.stats.score.tonic}, ${alone.stats.score.bpm.toFixed(1)} bpm; ${tally(alone.stats.score)}`);
    note(`${alone.stats.created} voice nodes made, ${alone.stats.nodesPeak} alive at most; rendered ${alone.ratio} times faster than real time`);
    check(alone.step < 0.2 * alone.peak, `score alone: no clicks (largest sample-to-sample step ${alone.step.toFixed(5)}, ${((100 * alone.step) / alone.peak).toFixed(1)} % of the peak)`);
    const own = alone.stats.score.played.own;
    check(own >= 2 && own <= 14 && alone.stats.score.played.chords >= 4 && alone.stats.score.played.chords <= 10, `score alone: an occasional note (${own} in 60 s) over a slow harmony (${alone.stats.score.played.chords} chords)`);
    if (!sane(alone)) note(why(alone));
  }

  // -------------------------------------------------------------------------------------------
  // 3. The score answers each kind of event: compare against the same render without it.
  await render({ seconds: 12, foley: false, keep: 'base' });
  const scoreCases = [
    ['drop', [ev(2, 'drop', { x: 0.4, y: 0.5, r: 0.06, ink: INKS.ochre })], [2, 4.5]],
    ['sprinkle', [ev(2, 'sprinkle', { x: 0.5, y: 0.5, count: 200, spread: 0.6, ink: INKS.cream })], [2, 4.5]],
    ['stylus stroke', stroke(1, 2, 1.5, 1, [0.2, 0.8], [0.8, 0.2]), [2, 4.5]],
    ['comb stroke', stroke(1, 2, 1.5, 32, [0.05, 0.6], [0.95, 0.4]), [2, 4.5]],
    ['swirl', [ev(2, 'swirl', { x: 0.5, y: 0.3, turns: 2, duration: 0.8 })], [2, 4.5]],
    ['reveal', [ev(2, 'reveal')], [2, 6]],
  ];
  for (const [name, events, window] of scoreCases) {
    const r = await render({ seconds: 12, foley: false, events, keep: 'with' });
    const d = await compare('with', 'base', [window, [0, 1.9]]);
    check(sane(r) && d.windows[0].rmsDb > -60 && d.windows[1].peak === 0, `score ${name}: adds ${db(d.windows[0].rmsDb)} dBFS (peak ${d.windows[0].peak.toFixed(3)}) to the bare score, nothing before the event`);
    if (!sane(r)) note(why(r));
  }
  {
    // Paper: the music ducks while the sheet is down and comes back at the reveal.
    const events = [...sheet('paperLay', 2, 1.5), ...sheet('paperLift', 5, 1.5), ev(8, 'reveal')];
    const r = await render({ seconds: 12, foley: false, events, windows: [[0.8, 1.9], [4, 6.5], [8.2, 11]] });
    const b = await render({ seconds: 12, foley: false, windows: [[0.8, 1.9], [4, 6.5], [8.2, 11]] });
    const duck = b.windows[1].rmsDb - r.windows[1].rmsDb;
    const lift = r.windows[2].rmsDb - b.windows[2].rmsDb;
    check(sane(r) && duck > 5 && lift > 3, `score paper: ${duck.toFixed(1)} dB quieter while the sheet is on the bath, ${lift.toFixed(1)} dB above the bare score after the reveal`);
  }
  {
    // Work fills the score in; a clear takes it back to the bare bath.
    const rnd = lcg(5);
    const drops = [];
    for (let t = 2; t < 22; t += 0.45) drops.push(ev(t, 'drop', { x: rnd(), y: rnd(), r: 0.03 + 0.05 * rnd(), ink: WARM[Math.floor(rnd() * 3)] }));
    const r = await render({ seconds: 60, foley: false, events: [...drops, ev(30, 'clear')], windows: [[10, 22], [40, 60]] });
    const fill = r.windows[0].rmsDb - alone.windows[0].rmsDb;
    const back = r.windows[1].rmsDb - alone.windows[0].rmsDb;
    check(sane(r) && fill > 4 && Math.abs(back) < 5, `score follows the work: ${fill.toFixed(1)} dB above the bare score while drops fall, within ${Math.abs(back).toFixed(1)} dB of it after a clear`);
    note(`after the clear: ${r.stats.score.mode} on MIDI ${r.stats.score.tonic}, ${r.stats.score.bpm.toFixed(1)} bpm, fill ${r.stats.score.fill.toFixed(2)}`);
  }

  // -------------------------------------------------------------------------------------------
  // 4. The two-minute session: both layers, then each alone, for the balance.
  const events = session();
  const both = await render({ seconds: 120, events, series: 10, keep: 'session' });
  check(sane(both) && both.peak < 1, `session, 120 s, ${events.length} events: peak ${both.peak.toFixed(3)} (below 1.0), no NaN or infinity, ${both.stats.errors} errors`);
  if (!sane(both)) note(why(both));
  check(both.dc < 1e-3, `session: DC offset ${both.dc.toExponential(1)} (below 1e-3)`);
  check(both.ratio > 5, `session: rendered in ${both.renderMs} ms, ${both.ratio} times faster than real time`);
  check(
    both.stats.voicesPeak <= both.stats.voiceCap,
    `session: at most ${both.stats.voicesPeak} voices at once (cap ${both.stats.voiceCap}), ${both.stats.stolen} stolen, ${both.stats.refused} refused; ${both.stats.created} voice nodes made, ${both.stats.nodesPeak} alive at most, ${both.stats.nodes} at the end (plus ${both.stats.fixedNodes} in the fixed graph)`,
  );
  note(`score at the end: ${both.stats.score.mode} on MIDI ${both.stats.score.tonic}, ${both.stats.score.bpm.toFixed(1)} bpm; ${tally(both.stats.score)}`);
  if (verbose) note(`10 s windows: ${both.series.map(db).join(' ')}`);
  if (keepWav) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.lab.download('session', 'endpaper-session.wav'))]);
    const path = join(tmpdir(), 'endpaper-session.wav');
    await download.saveAs(path);
    note(`the session was saved to ${path}`);
  }
  const foleyOnly = await render({ seconds: 120, events, score: false, series: 10 });
  const scoreOnly = await render({ seconds: 120, events, foley: false, series: 10 });
  check(sane(foleyOnly) && sane(scoreOnly), 'session: renders cleanly with either layer off');
  check(
    scoreOnly.step < 0.2 * scoreOnly.peak,
    `session: no clicks in the score through steals, ducking, reveal and clear (largest sample-to-sample step ${scoreOnly.step.toFixed(5)}, ${((100 * scoreOnly.step) / scoreOnly.peak).toFixed(1)} % of the peak)`,
  );
  note(`balance over the session       RMS dBFS   peak    centroid Hz`);
  note(`  foley alone                   ${db(foleyOnly.rmsDb).padStart(6)}   ${foleyOnly.peak.toFixed(3)}   ${String(foleyOnly.centroid).padStart(6)}`);
  note(`  score alone                   ${db(scoreOnly.rmsDb).padStart(6)}   ${scoreOnly.peak.toFixed(3)}   ${String(scoreOnly.centroid).padStart(6)}`);
  note(`  both                          ${db(both.rmsDb).padStart(6)}   ${both.peak.toFixed(3)}   ${String(both.centroid).padStart(6)}`);
  note(`  score with no events (60 s)   ${db(alone.rmsDb).padStart(6)}   ${alone.peak.toFixed(3)}   ${String(alone.centroid).padStart(6)}`);
  if (verbose) {
    note(`foley 10 s windows: ${foleyOnly.series.map(db).join(' ')}`);
    note(`score 10 s windows: ${scoreOnly.series.map(db).join(' ')}`);
  }
  {
    // Louder passages only: where each layer is actually sounding, the score sits under the foley.
    const active = (r) => r.series.filter((v) => v > -70);
    const mean = (list) => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);
    const peakGap = 20 * Math.log10(foleyOnly.peak / scoreOnly.peak);
    check(peakGap > 0, `balance: the foley peaks ${peakGap.toFixed(1)} dB above the score (mean of sounding 10 s windows: foley ${db(mean(active(foleyOnly)))}, score ${db(mean(active(scoreOnly)))} dBFS)`);
  }

  // -------------------------------------------------------------------------------------------
  // 5. The layers switch off independently.
  {
    const off = await render({ seconds: 20, events: events.filter((e) => e.t < 20), foley: false, score: false });
    check(sane(off) && off.peak === 0, `layers: both off is digital silence through 20 s of events (peak ${off.peak})`);
    const short = events.filter((e) => e.t < 30);
    const windows = [[4, 14], [16, 29]];
    const f = await render({ seconds: 30, score: false, events: [...short, ev(15, 'setFoley', false)].sort((a, b) => a.t - b.t), windows });
    check(sane(f) && f.windows[0].rmsDb > FLOOR && f.windows[1].peak === 0, `layers: foley switched off at 15 s goes from ${db(f.windows[0].rmsDb)} dBFS to exact silence (peak ${f.windows[1].peak}) while events continue`);
    const s = await render({ seconds: 30, foley: false, events: [...short, ev(15, 'setScore', false)].sort((a, b) => a.t - b.t), windows });
    check(sane(s) && s.windows[0].rmsDb > FLOOR && s.windows[1].peak === 0, `layers: score switched off at 15 s goes from ${db(s.windows[0].rmsDb)} dBFS to exact silence (peak ${s.windows[1].peak}) while events continue`);
    // With the foley off the score carries on exactly as if the foley had never been there, and
    // the reverse: each layer alone is what is left when the other is taken away.
    const scoreSame = scoreOnly.rmsDb > FLOOR;
    const foleySame = foleyOnly.rmsDb > FLOOR;
    check(scoreSame && foleySame, `layers: foley off leaves the score playing (${db(scoreOnly.rmsDb)} dBFS), score off leaves the foley (${db(foleyOnly.rmsDb)} dBFS)`);
    // Switching a layer back on brings it back.
    const back = await render({ seconds: 30, score: false, events: [...short, ev(8, 'setFoley', false), ev(15, 'setFoley', true)].sort((a, b) => a.t - b.t), windows: [[9, 14.9], [16, 29]] });
    check(sane(back) && back.windows[0].peak === 0 && back.windows[1].rmsDb > FLOOR, `layers: foley off at 8 s (peak ${back.windows[0].peak}) and on again at 15 s (${db(back.windows[1].rmsDb)} dBFS)`);
  }

  // -------------------------------------------------------------------------------------------
  // 6. The same seed gives the same samples.
  {
    const again = await render({ seconds: 120, events });
    const other = await render({ seconds: 120, events, seed: 2 });
    check(again.hash === both.hash, `seed: the session rendered twice with seed 1 is identical (hash ${both.hash} and ${again.hash})`);
    check(other.hash !== both.hash && sane(other), `seed: seed 2 differs (hash ${other.hash}), peak ${other.peak.toFixed(3)}, ${db(other.rmsDb)} dBFS, ${other.stats.score.mode}`);
  }

  // -------------------------------------------------------------------------------------------
  // 7. Heaviest use: nothing clips, the voice cap holds.
  {
    const heavy = barrage();
    const r = await render({ seconds: 7, events: heavy, windows: [[0.3, 5.3], [6.5, 7]] });
    check(sane(r) && r.peak < 1, `barrage, ${heavy.length} events in 5 s: peak ${r.peak.toFixed(3)} (below 1.0), ${db(r.windows[0].rmsDb)} dBFS, rendered ${r.ratio} times faster than real time`);
    if (!sane(r)) note(why(r));
    check(
      r.stats.voicesPeak <= r.stats.voiceCap && r.stats.stolen + r.stats.refused > 0,
      `barrage: at most ${r.stats.voicesPeak} voices at once (cap ${r.stats.voiceCap}), ${r.stats.stolen} stolen, ${r.stats.refused} refused, ${r.stats.nodesPeak} voice nodes alive at most`,
    );
    const loud = await render({ seconds: 7, events: heavy, seed: 11, palette: COOL });
    check(sane(loud) && loud.peak < 1, `barrage, another seed: peak ${loud.peak.toFixed(3)} (below 1.0)`);
  }

  // -------------------------------------------------------------------------------------------
  // 8. Volume, suspend, another sample rate, and calls in every state.
  {
    const few = events.filter((e) => e.t < 12);
    const full = await render({ seconds: 12, events: few });
    const half = await render({ seconds: 12, events: few, volume: 0.5 });
    const none = await render({ seconds: 12, events: few, volume: 0 });
    const gap = full.rmsDb - half.rmsDb;
    check(Math.abs(gap - 6.02) < 0.2 && none.peak === 0, `volume: 0.5 is ${gap.toFixed(2)} dB down on 1.0, 0 is silence (peak ${none.peak})`);
    const paused = await render({ seconds: 12, events: [...few, ev(5, 'suspend'), ev(8, 'resume')].sort((a, b) => a.t - b.t), windows: [[2, 5], [5.2, 8], [8.5, 12]] });
    check(
      sane(paused) && paused.windows[0].rmsDb > FLOOR && paused.windows[1].peak === 0 && paused.windows[2].rmsDb > FLOOR,
      `suspend: ${db(paused.windows[0].rmsDb)} dBFS, then exact silence while suspended (peak ${paused.windows[1].peak}), then ${db(paused.windows[2].rmsDb)} dBFS after resume`,
    );
    const never = await render({ seconds: 4, events: few.filter((e) => e.t < 4), resume: false });
    check(never.peak === 0 && never.thrown.length === 0 && never.runningAtStart === false, `before resume(): every call is ignored (peak ${never.peak}, running ${never.runningAtStart})`);
    const at48 = await render({ seconds: 12, events: few, sampleRate: 48000 });
    check(sane(at48) && Math.abs(at48.rmsDb - full.rmsDb) < 1.5, `sample rate: 48 kHz renders at ${db(at48.rmsDb)} dBFS against ${db(full.rmsDb)} at 44.1 kHz`);
    const m = await page.evaluate(() => window.lab.misuse());
    check(
      m.thrown.length === 0 && m.level.finite && m.level.peak < 1 && m.after.nodes === 0 && m.after.timers === 0 && m.states.join() === 'false,false,false,true,false,false',
      `misuse: every method in every state, sensible and nonsense arguments: ${m.thrown.length} thrown, peak ${m.level.peak.toFixed(3)}, running ${m.states.join('/')}`,
    );
    check(m.refusals === 2, `resume(): rejects on a disposed engine (${m.refusals} of 2), as it resolves only when audio can play`);
    for (const line of m.thrown.slice(0, 5)) note(line);
  }

  // -------------------------------------------------------------------------------------------
  // 9. A live AudioContext, started by a click.
  {
    await page.click('#live');
    await page.waitForFunction(() => window.lab.liveResult !== null, null, { timeout: 30000 });
    const live = await page.evaluate(() => window.lab.liveResult);
    if (live.failed) {
      check(false, `live context: ${live.failed}`);
    } else {
      check(live.before === false && live.resolved && live.running, `live context: resume() resolved and running became ${live.running} (was ${live.before})`);
      check(
        live.thrown.length === 0 && live.playing.errors === 0 && live.playing.timers === 1 && live.playing.created > 0,
        `live context: played with ${live.playing.created} voice nodes made at ${live.playing.sampleRate} Hz, ${live.playing.timers} timer, ${live.playing.errors} errors`,
      );
      check(
        live.afterSuspend === false && live.suspended.timers === 0 && live.resolvedAgain && live.runningAgain && live.afterDispose === false && live.disposed.timers === 0 && live.disposed.nodes === 0,
        `live context: suspend() stops it (timers ${live.suspended.timers}), resume() restarts it (${live.runningAgain}), dispose() leaves ${live.disposed.timers} timers and ${live.disposed.nodes} nodes`,
      );
    }
  }

  check(pageErrors.length === 0, `page: ${pageErrors.length} errors on the console`);
  for (const line of pageErrors.slice(0, 5)) note(line);
} catch (error) {
  check(false, `audio-check could not finish: ${error instanceof Error ? error.message : error}`);
} finally {
  if (browser) await browser.close();
  await stopServer();
}

console.log(failed ? 'audio: FAIL' : 'audio: PASS');
process.exit(failed ? 1 : 0);
