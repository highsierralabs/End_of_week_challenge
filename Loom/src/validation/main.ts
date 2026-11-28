// The validation page: Loom's own modules against known answers.

import './validation.css';
import { type Draft, drawdown, ends, floats, picks, problems } from '../core/draft';
import { designHangs, hangs } from '../core/fabric';
import { satinMoves, satinDesign, marksIsolated } from '../core/structures';
import { overshotThreading, summerAndWinter, doubleCloth } from '../core/blocks';
import { readWif, writeWif } from '../core/wif';
import { LIBRARY } from '../core/library';
import { HISTORICAL, asDrawnInTreadling, printedTreadling } from '../core/historical';
import { SOURCES } from '../core/historical-data';
import { catenaryCheck, scarfOverRail, runnerOnTable, cushion, settle, maxStretch, maxSpeed, enclosedVolume, CUSHION_FULL } from '../core/drape';
import { FALLS_APART, WIF_SAMPLE } from './cases';
import { yarn } from '../core/yarns';

interface Row { group: string; name: string; expected: string; got: string; ok: boolean; source?: string }

declare global {
  interface Window { loomValidation: { done: boolean; rows: Row[]; error?: string } }
}

const rows: Row[] = [];
window.loomValidation = { done: false, rows };
const add = (r: Row) => { rows.push(r); };

// ------------------------------------------------------------------------- the drawdown itself

function matrixProduct(d: Draft): Uint8Array {
  // An independent drawdown: (threading matrix) x (tie-up matrix) x (treadling matrix), as
  // integer matrix products, then "any" (> 0). Rows of T: shafts by ends; U: treadles by shafts;
  // R: picks by treadles.
  const E = ends(d), P = picks(d), S = d.shafts, N = d.treadles;
  const out = new Uint8Array(E * P);
  for (let p = 0; p < P; p++) for (let e = 0; e < E; e++) {
    let sum = 0;
    for (let t = 0; t < N; t++) {
      if (!d.treadling[p]!.includes(t)) continue;
      for (let s = 0; s < S; s++) if (d.tieup[t]!.includes(s) && d.threading[e] === s) sum++;
    }
    out[p * E + e] = sum > 0 ? 1 : 0;
  }
  return out;
}

function checkDrawdowns() {
  let n = 0, same = 0;
  for (const e of LIBRARY) {
    const d = e.make();
    if (d.liftplan) continue;
    n++;
    const a = drawdown(d), b = matrixProduct(d);
    if (a.length === b.length && a.every((x, i) => x === b[i])) same++;
  }
  add({ group: 'The drawdown', name: 'Every floor-loom draft in the pattern book, drawn down by Loom and by a plain matrix product', expected: `${n} of ${n} identical`, got: `${same} of ${n} identical`, ok: same === n, source: 'The drawdown is the Boolean product of the threading, tie-up and treadling matrices.' });
}

// ---------------------------------------------------------------------------------- satins

function checkSatins() {
  // Brute force, independent of satinMoves: try every step m and test the design directly.
  const found: string[] = [];
  const expectNone = [4, 6];
  let ok = true;
  for (let n = 3; n <= 16; n++) {
    const moves: number[] = [];
    for (let m = 1; m < n; m++) {
      const dd = satinDesign(n, m);
      // One interlacing per row and column (a step coprime to n), none touching, even at corners.
      let perm = true;
      const cols = new Set<number>();
      for (let p = 0; p < n; p++) for (let e = 0; e < n; e++) if (dd[p * n + e] === 0) cols.add(e);
      if (cols.size !== n) perm = false;
      if (perm && marksIsolated(dd, n)) moves.push(m);
    }
    const lib = satinMoves(n);
    if (moves.join() !== lib.join()) ok = false;
    if (moves.length === 0 && n >= 4) found.push(String(n));
  }
  add({ group: 'Satins', name: 'Shafts from 4 to 16 on which no regular satin exists (brute force over every step)', expected: expectNone.join(' and '), got: found.join(' and ') || 'none', ok: found.join() === expectNone.join(), source: '"True satin requires at least five shafts and cannot be woven with six shafts": R. E. Griswold, Satin Counters (2004), after T. F. Posselt, Technology of Textile Design (1888). See also Grunbaum and Shephard, Satins and twills, Math. Mag. 53 (1980).' });
  add({ group: 'Satins', name: 'Loom\'s list of satin steps against the brute force, n = 3 to 16', expected: 'the same steps for every n', got: ok ? 'the same steps for every n' : 'a difference', ok });
  const ns = [5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
  const counts = ns.map((n) => `${n}:${satinMoves(n).length}`).join(' ');
  const euler = ns.map((n) => { let c = 0; for (let m = 1; m <= n; m++) if (gcdN(m, n) === 1) c++; return `${n}:${c - 2}`; }).join(' ');
  add({ group: 'Satins', name: 'Number of satin steps on n shafts equals phi(n) - 2 (Euler\'s totient, less the steps 1 and n - 1)', expected: euler, got: counts, ok: counts === euler });
  const s8 = satinDesign(8, 3);
  add({ group: 'Satins', name: 'An 8-shaft satin hangs together as an endless fabric', expected: 'hangs together', got: designHangs(s8, 8, 8) ? 'hangs together' : 'falls apart', ok: designHangs(s8, 8, 8) });
}
function gcdN(a: number, b: number): number { while (b) [a, b] = [b, a % b]; return a; }

// ------------------------------------------------------------------------------- hanging together

function design(rowsTxt: string[]): { dd: Uint8Array; E: number; P: number } {
  const P = rowsTxt.length, E = rowsTxt[0]!.length;
  const dd = new Uint8Array(E * P);
  rowsTxt.forEach((r, p) => [...r].forEach((c, e) => { dd[p * E + e] = c === '1' ? 1 : 0; }));
  return { dd, E, P };
}

function checkHanging() {
  for (const c of FALLS_APART) {
    const { dd, E, P } = design(c.rows);
    const h = designHangs(dd, E, P);
    add({ group: 'Hanging together', name: c.name, expected: c.hangs ? 'hangs together' : 'falls apart', got: h ? 'hangs together' : 'falls apart', ok: h === c.hangs, source: c.source });
  }
  const y = { warp: yarn('cotton', 'indigo'), warp2: yarn('cotton', 'natural'), ground: yarn('cotton', 'indigo'), pattern: yarn('cotton', 'natural') };
  for (const [form, want] of [['two', 'none'], ['tube', 'both'], ['width', 'left']] as const) {
    const r = hangs(doubleCloth('x', form, y, 48, 48));
    const got = r.verdict.kind === 'two' ? r.verdict.joined : r.verdict.kind;
    const label = { none: 'two separate cloths', both: 'a tube', left: 'double width, joined at one selvedge', right: 'double width, joined at one selvedge' } as Record<string, string>;
    add({ group: 'Hanging together', name: `Double cloth on four shafts, ${form === 'two' ? 'two shuttles' : form === 'tube' ? 'one shuttle, top and bottom in turn' : 'one shuttle, top, bottom, bottom, top'}`, expected: label[want]!, got: label[got] ?? got, ok: got === want, source: 'Double weave as weavers describe it: two shuttles give two cloths, one shuttle a tube or a double-width cloth.' });
  }
}

// ------------------------------------------------------------------------- block weaves

function checkBlocks() {
  // Overshot threadings from many random profiles alternate odd and even shafts.
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  let bad = 0;
  for (let k = 0; k < 200; k++) {
    const units = Array.from({ length: 12 }, () => Math.floor(rnd() * 4));
    const sizes = units.map(() => 1 + Math.floor(rnd() * 8));
    const th = overshotThreading(units, sizes);
    for (let i = 1; i < th.length; i++) if ((th[i]! + th[i - 1]!) % 2 === 0) { bad++; break; }
  }
  add({ group: 'Block weaves', name: 'Overshot threadings from 200 random profiles: consecutive ends alternate odd and even shafts, so tabby always weaves', expected: '0 failures', got: `${bad} failures`, ok: bad === 0 });
  let worst = 0;
  for (let k = 0; k < 100; k++) {
    const blocks = 2 + Math.floor(rnd() * 4);
    const th = Array.from({ length: 10 }, () => Math.floor(rnd() * blocks));
    const tr = Array.from({ length: 10 }, () => Array.from({ length: blocks }, (_, b) => b).filter(() => rnd() < 0.5));
    const d = summerAndWinter('x', { threading: th, treadling: tr }, { warp: yarn('cotton', 'natural'), ground: yarn('cotton', 'natural'), pattern: yarn('wool', 'indigo') }).draft;
    worst = Math.max(worst, floats(d).longest);
  }
  add({ group: 'Block weaves', name: 'Summer and winter from 100 random designs: the longest float on either face', expected: 'at most 3', got: String(worst), ok: worst <= 3, source: 'The tie-down ends 1 and 2 bind the pattern weft every fourth end.' });
}

// --------------------------------------------------------------------------- historical drafts

function checkHistorical() {
  // Honeysuckle: Atwater prints both the threading and the treadling. Weaving the threading "as
  // drawn in" by her rule must give back the printed treadling.
  const hs = SOURCES.find((s) => s.id === 'atwater-1928-06-honeysuckle')!;
  const fmtT = (t: [number, number][]) => t.map(([tr, n]) => `${hs.labels[tr]}x${n}`).join(' ');
  const gen = fmtT(asDrawnInTreadling(hs)), printed = fmtT(printedTreadling(hs));
  add({ group: 'Historical drafts', name: 'Honeysuckle (Atwater No. 6): the treadling Loom works out "as drawn in" from the threading, against the treadling Atwater prints', expected: printed, got: gen, ok: gen === printed, source: 'Atwater 1928: threading p. 158, treadling p. 115, the rule of one shot fewer than the ends under each block p. 137.' });
  // Turkey-Foot: the printed treadling visits the threading's blocks in the order they occur.
  const tf = SOURCES.find((s) => s.id === 'atwater-1928-03-turkey-foot')!;
  // Its blocks are the runs of three pairs or more; single pairs between them are the overlaps.
  const blocksInThreading = asDrawnInTreadling(tf).filter(([, n]) => n >= 3).map(([b]) => tf.labels[b]).join(' ');
  const blocksPrinted = printedTreadling(tf).map(([b]) => tf.labels[b]).join(' ');
  add({ group: 'Historical drafts', name: 'Turkey-Foot (Atwater No. 3): the blocks met along the threading (runs of three pairs or more), against the order of the printed treadling ("on opposites")', expected: blocksPrinted, got: blocksInThreading, ok: blocksInThreading === blocksPrinted, source: 'Atwater 1928: threading Diagram 6, p. 158; treadling p. 157.' });
  for (const e of HISTORICAL) {
    const d = e.make();
    const dd = drawdown(d);
    const E = ends(d);
    // Tabby: every pick woven with a tabby yarn must go over one end and under the next, all the way across.
    let tabbyOk = true, tabbyPicks = 0;
    const hasTabby = e.family === 'Overshot';
    if (hasTabby) {
      for (let p = 0; p < picks(d); p++) {
        if (d.weft[p] !== 1) continue;
        tabbyPicks++;
        for (let x = 1; x < E; x++) if (dd[p * E + x] === dd[p * E + x - 1]) { tabbyOk = false; break; }
      }
    }
    const h = hangs(d);
    const okAll = problems(d).length === 0 && (!hasTabby || (tabbyOk && tabbyPicks > 0)) && h.hangs;
    add({ group: 'Historical drafts', name: `${e.name}: the draft as transcribed is sound${hasTabby ? ', its tabby picks weave plain cloth all the way across' : ''}, and the cloth hangs together. A consistency check: it cannot catch a misread thread that still makes sound cloth`, expected: 'yes', got: okAll ? 'yes' : `${problems(d).join(' ')}${hasTabby && !tabbyOk ? ' a tabby pick is not plain;' : ''}${h.hangs ? '' : ` ${h.verdict.text}`}`, ok: okAll, source: e.source });
  }
}

// -------------------------------------------------------------------------------------- WIF

function checkWif() {
  let n = 0, same = 0;
  for (const e of LIBRARY) {
    const d = e.make();
    n++;
    const b = readWif(writeWif(d));
    const a1 = drawdown(d), b1 = drawdown(b);
    if (a1.length === b1.length && a1.every((x, i) => x === b1[i]) && b.warp.join() === d.warp.join() && b.weft.join() === d.weft.join()) same++;
  }
  add({ group: 'WIF files', name: 'Every draft in the pattern book written as WIF and read back: drawdown and colours unchanged', expected: `${n} of ${n}`, got: `${same} of ${n}`, ok: same === n });
  if (WIF_SAMPLE) {
    try {
      const d = readWif(WIF_SAMPLE.text);
      const lifts = d.tieup.map((t) => t.map((s) => s + 1).join(',')).join(' / ');
      const got = `${ends(d)} ends, ${d.shafts} shafts, ${d.treadles} treadles, ${picks(d)} picks; lifts ${lifts}; ${Math.round(d.epc * 100) / 100} ends/cm`;
      add({ group: 'WIF files', name: WIF_SAMPLE.name, expected: WIF_SAMPLE.expected, got, ok: got === WIF_SAMPLE.expected, source: WIF_SAMPLE.source });
    } catch (err) {
      add({ group: 'WIF files', name: WIF_SAMPLE.name, expected: WIF_SAMPLE.expected, got: String(err), ok: false, source: WIF_SAMPLE.source });
    }
  }
}

// ------------------------------------------------------------------------------- the drape

function checkDrape() {
  const c = catenaryCheck();
  add({ group: 'The cloth simulation', name: `A strip ${c.length.toFixed(2)} m long hung between pins ${c.span.toFixed(2)} m apart: largest distance of its centreline from the catenary, as a share of the span`, expected: 'under 1%', got: `${(c.maxDeviation * 100).toFixed(2)}%`, ok: c.maxDeviation < 0.01, source: 'The catenary y = a cosh(x / a), with a from L = 2 a sinh(S / 2a).' });
  add({ group: 'The cloth simulation', name: 'Its sag below the pins', expected: `${(c.sagExpected * 100).toFixed(1)} cm (catenary)`, got: `${(c.sag * 100).toFixed(1)} cm`, ok: Math.abs(c.sag - c.sagExpected) < 0.01 * c.span });
  // The scarf as the app hangs it: 22 cm by 1.7 m, one end 12 cm longer than the other.
  const scarf = scarfOverRail({ width: 0.22, length: 1.7, railHeight: 1.05, railRadius: 0.016, offset: 0.12, friction: 0.6 });
  settle(scarf, 10);
  const st = maxStretch(scarf), sp = maxSpeed(scarf);
  add({ group: 'The cloth simulation', name: 'A scarf settled over a rail for 10 s, hung as the app hangs it: the most any thread between neighbouring particles is stretched', expected: 'under 2%', got: `${(st * 100).toFixed(2)}%`, ok: st < 0.02 });
  add({ group: 'The cloth simulation', name: 'and the fastest particle once it has settled', expected: 'under 1 mm/s', got: `${(sp * 1000).toFixed(3)} mm/s`, ok: sp < 0.001 });
  const runner = runnerOnTable({ width: 0.22, length: 2, tableLength: 1.4, tableWidth: 0.8, tableHeight: 0.75 });
  settle(runner, 8);
  let finite = true;
  for (const x of runner.pos) if (!Number.isFinite(x)) { finite = false; break; }
  add({ group: 'The cloth simulation', name: 'A runner settled on a table for 8 s stays finite and at rest', expected: 'finite, under 1 mm/s', got: `${finite ? 'finite' : 'not finite'}, ${(maxSpeed(runner) * 1000).toFixed(3)} mm/s`, ok: finite && maxSpeed(runner) < 0.001 });
  const cu = cushion({ width: 0.42, length: 0.42, floor: 0.45 });
  settle(cu, 6);
  const target = CUSHION_FULL * 0.42 * 0.42 * 0.42;
  const vol = enclosedVolume(cu.pos, cu.indices());
  add({ group: 'The cloth simulation', name: 'A cushion stuffed to its target volume: enclosed volume by the divergence theorem', expected: `${(target * 1000).toFixed(2)} litres, within 3%`, got: `${(vol * 1000).toFixed(2)} litres`, ok: Math.abs(vol - target) / target < 0.03 });
}

// ------------------------------------------------------------------------------- the pattern book

function checkLibrary() {
  let sound = 0, holds = 0;
  for (const e of LIBRARY) {
    const d = e.make();
    if (problems(d).length === 0) sound++;
    const h = hangs(d);
    const expectTwo = e.id === 'dw-two' || e.id === 'dw-tube' || e.id === 'dw-width';
    if (expectTwo ? h.verdict.kind === 'two' : h.hangs) holds++;
  }
  add({ group: 'The pattern book', name: 'Drafts with no faults (every end on a shaft the loom has, every pick on a treadle it has)', expected: `${LIBRARY.length} of ${LIBRARY.length}`, got: `${sound} of ${LIBRARY.length}`, ok: sound === LIBRARY.length });
  add({ group: 'The pattern book', name: 'Drafts that hang together, or (the three double cloths whose layers come apart: two cloths, a tube, double width) fall into exactly two layers', expected: `${LIBRARY.length} of ${LIBRARY.length}`, got: `${holds} of ${LIBRARY.length}`, ok: holds === LIBRARY.length });
  const twill = LIBRARY.find((e) => e.id === 'twill22')!.make();
  const f = floats(twill, undefined, true).longest;
  add({ group: 'The pattern book', name: 'Longest float of a 2/2 twill', expected: '2', got: String(f), ok: f === 2 });
  const s5 = LIBRARY.find((e) => e.id === 'satin5')!.make();
  const f5 = floats(s5, undefined, true).longest;
  add({ group: 'The pattern book', name: 'Longest float of a five-shaft satin', expected: '4', got: String(f5), ok: f5 === 4 });
}

// -------------------------------------------------------------------------------------- render

function render() {
  const host = document.getElementById('rows')!;
  const groups = [...new Set(rows.map((r) => r.group))];
  for (const g of groups) {
    const h = document.createElement('h2');
    h.textContent = g;
    host.append(h);
    const t = document.createElement('table');
    t.innerHTML = '<thead><tr><th>Check</th><th>Known answer</th><th>Loom</th><th></th></tr></thead>';
    const tb = document.createElement('tbody');
    for (const r of rows.filter((x) => x.group === g)) {
      const tr = document.createElement('tr');
      tr.className = r.ok ? 'ok' : 'bad';
      const name = document.createElement('td');
      name.textContent = r.name;
      if (r.source) { const s = document.createElement('div'); s.className = 'src'; s.textContent = r.source; name.append(s); }
      const ex = document.createElement('td'); ex.textContent = r.expected;
      const got = document.createElement('td'); got.textContent = r.got;
      const mark = document.createElement('td'); mark.className = 'mark'; mark.textContent = r.ok ? 'agrees' : 'differs';
      tr.append(name, ex, got, mark);
      tb.append(tr);
    }
    t.append(tb);
    host.append(t);
  }
  const bad = rows.filter((r) => !r.ok).length;
  document.getElementById('summary')!.textContent = `${rows.length - bad} of ${rows.length} checks agree with the known answer.${bad ? ` ${bad} differ${bad === 1 ? 's' : ''}; they are marked below.` : ''}`;
}

async function run() {
  const steps = [checkDrawdowns, checkSatins, checkHanging, checkBlocks, checkHistorical, checkWif, checkLibrary, checkDrape];
  for (const s of steps) {
    s();
    await new Promise((r) => setTimeout(r, 0));
  }
  render();
  window.loomValidation.done = true;
}

run().catch((err: unknown) => {
  window.loomValidation.error = String(err);
  window.loomValidation.done = true;
  document.getElementById('summary')!.textContent = `The checks stopped with an error: ${String(err)}`;
});
