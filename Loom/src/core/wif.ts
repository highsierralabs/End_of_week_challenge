// WIF, the Weaving Information File (version 1.1, 1997): the plain-text, INI-style format that
// weaving programs use to exchange drafts. Loom writes the sections it uses and reads any file
// that has a threading and either a tie-up with a treadling or a liftplan.
//
// WIF numbers threads, shafts and treadles from 1; Loom numbers them from 0 internally.

import { type Draft, type Yarn, MAX_SHAFTS, MAX_TREADLES } from './draft';

const DEFAULT_YARN: Yarn = { name: 'Yarn', color: '#e8e0cc', fibre: 'cotton', diameter: 0.5, twist: 'Z', tpm: 400, plies: 2 };

export function writeWif(d: Draft, program = 'Loom', version = '1.0', date = ''): string {
  const L: string[] = [];
  const sec = (name: string) => { L.push('', `[${name}]`); };
  const colors = d.yarns.map((y) => hexToRgb(y.color));
  const usesLiftplan = !!d.liftplan;
  L.push('[WIF]', 'Version=1.1', `Date=${date || 'unknown'}`, 'Developers=wif@mhsoft.com', `Source Program=${program}`, `Source Version=${version}`);
  sec('CONTENTS');
  const contents = ['COLOR PALETTE', 'TEXT', 'WEAVING', 'WARP', 'WEFT', 'COLOR TABLE', 'THREADING', usesLiftplan ? 'LIFTPLAN' : 'TIEUP', ...(usesLiftplan ? [] : ['TREADLING']), 'WARP COLORS', 'WEFT COLORS'];
  for (const c of contents) L.push(`${c}=true`);
  sec('COLOR PALETTE');
  L.push(`Entries=${colors.length}`, 'Range=0,255');
  sec('TEXT');
  L.push(`Title=${clean(d.name)}`);
  if (d.notes) L.push(`Notes=${clean(d.notes)}`);
  sec('WEAVING');
  L.push(`Shafts=${d.shafts}`, `Treadles=${usesLiftplan ? 0 : d.treadles}`, 'Rising Shed=true');
  const commonWarp = mode(d.warp), commonWeft = mode(d.weft);
  sec('WARP');
  L.push(`Threads=${d.threading.length}`, `Color=${commonWarp + 1}`, 'Units=centimeters', `Spacing=${fmt(1 / d.epc)}`, `Thickness=${fmt(d.yarns[commonWarp]!.diameter / 10)}`);
  sec('WEFT');
  L.push(`Threads=${d.weft.length}`, `Color=${commonWeft + 1}`, 'Units=centimeters', `Spacing=${fmt(1 / d.ppc)}`, `Thickness=${fmt(d.yarns[commonWeft]!.diameter / 10)}`);
  sec('COLOR TABLE');
  colors.forEach((c, i) => L.push(`${i + 1}=${c.join(',')}`));
  sec('THREADING');
  d.threading.forEach((s, e) => { if (s >= 0) L.push(`${e + 1}=${s + 1}`); });
  if (usesLiftplan) {
    sec('LIFTPLAN');
    d.liftplan!.forEach((sh, p) => { if (sh.length) L.push(`${p + 1}=${sh.map((s) => s + 1).join(',')}`); });
  } else {
    sec('TIEUP');
    d.tieup.forEach((sh, t) => { if (sh.length) L.push(`${t + 1}=${sh.map((s) => s + 1).join(',')}`); });
    sec('TREADLING');
    d.treadling.forEach((ts, p) => { if (ts.length) L.push(`${p + 1}=${ts.map((t) => t + 1).join(',')}`); });
  }
  sec('WARP COLORS');
  d.warp.forEach((y, e) => { if (y !== commonWarp) L.push(`${e + 1}=${y + 1}`); });
  sec('WEFT COLORS');
  d.weft.forEach((y, p) => { if (y !== commonWeft) L.push(`${p + 1}=${y + 1}`); });
  // Loom's own section keeps what WIF has no key for. Programs ignore sections they do not know.
  sec('PRIVATE LOOM YARNS');
  d.yarns.forEach((y, i) => L.push(`${i + 1}=${[y.fibre, fmt(y.diameter), y.twist, y.tpm, y.plies, clean(y.name)].join(',')}`));
  return L.join('\r\n').trim() + '\r\n';
}

export class WifError extends Error {}

export function readWif(text: string, fallbackName = 'Imported draft'): Draft {
  const sections = parseIni(text);
  const get = (s: string) => sections.get(s.toUpperCase()) ?? new Map<string, string>();
  if (!sections.has('WIF')) throw new WifError('This is not a WIF file: it has no [WIF] section.');
  const weaving = get('WEAVING');
  const threadingSec = sections.get('THREADING');
  if (!threadingSec) throw new WifError('The file has no threading.');
  const num = (m: Map<string, string>, k: string, def: number) => {
    const v = Number(m.get(k.toUpperCase()));
    return Number.isFinite(v) ? v : def;
  };
  const warpSec = get('WARP'), weftSec = get('WEFT');
  const lists = (m: Map<string, string> | undefined) => {
    const out = new Map<number, number[]>();
    if (!m) return out;
    for (const [k, v] of m) {
      const i = Number(k);
      if (!Number.isInteger(i) || i < 1) continue;
      out.set(i, v.split(',').map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x > 0));
    }
    return out;
  };
  const thr = lists(threadingSec);
  for (const [k, v] of thr) if (v.length > 1) throw new WifError(`End ${k} is threaded on ${v.length} shafts at once (${v.join(', ')}). Loom puts each end on one shaft, so it cannot open this file without changing the cloth.`);
  const maxKey = (m: Map<number, unknown>) => Math.max(0, ...m.keys());
  const nEnds = Math.max(num(warpSec, 'Threads', 0), maxKey(thr));
  if (nEnds < 1 || nEnds > 4000) throw new WifError(`The warp has ${nEnds} threads; Loom can weave 1 to 4000.`);
  let shafts = num(weaving, 'Shafts', 0);
  for (const v of thr.values()) for (const s of v) shafts = Math.max(shafts, s);
  if (shafts < 1 || shafts > MAX_SHAFTS) throw new WifError(`The draft needs ${shafts} shafts; Loom has room for ${MAX_SHAFTS}.`);
  const threading = Array.from({ length: nEnds }, (_, e) => (thr.get(e + 1)?.[0] ?? 0) - 1);
  // An optional boolean that is absent is false (WIF 1.1), so a file that does not say is sinking.
  const rising = bool(weaving.get('RISING SHED'));
  const flip = (sh: number[]) => rising ? sh : Array.from({ length: shafts }, (_, s) => s).filter((s) => !sh.includes(s));

  const liftSec = sections.get('LIFTPLAN');
  const tieSec = sections.get('TIEUP');
  const treSec = sections.get('TREADLING');
  let d: Draft;
  const base = { name: fallbackName, shafts, threading, yarns: [] as Yarn[], warp: [] as number[], weft: [] as number[], epc: 10, ppc: 10 };
  if (tieSec && treSec) {
    const tie = lists(tieSec), tre = lists(treSec);
    let treadles = num(weaving, 'Treadles', 0);
    for (const k of tie.keys()) treadles = Math.max(treadles, k);
    for (const v of tre.values()) for (const t of v) treadles = Math.max(treadles, t);
    if (treadles < 1 || treadles > MAX_TREADLES) throw new WifError(`The draft needs ${treadles} treadles; Loom has room for ${MAX_TREADLES}.`);
    const nPicks = Math.max(num(weftSec, 'Threads', 0), maxKey(tre));
    if (nPicks < 1 || nPicks > 20000) throw new WifError(`The weft has ${nPicks} picks; Loom can weave 1 to 20000.`);
    d = {
      ...base, treadles,
      tieup: Array.from({ length: treadles }, (_, t) => flip((tie.get(t + 1) ?? []).filter((s) => s <= shafts).map((s) => s - 1))),
      treadling: Array.from({ length: nPicks }, (_, p) => (tre.get(p + 1) ?? []).map((t) => t - 1)),
    };
  } else if (liftSec) {
    const lp = lists(liftSec);
    const nPicks = Math.max(num(weftSec, 'Threads', 0), maxKey(lp));
    if (nPicks < 1 || nPicks > 20000) throw new WifError(`The weft has ${nPicks} picks; Loom can weave 1 to 20000.`);
    d = { ...base, treadles: 0, tieup: [], treadling: [], liftplan: Array.from({ length: nPicks }, (_, p) => flip((lp.get(p + 1) ?? []).filter((s) => s <= shafts).map((s) => s - 1))) };
  } else {
    throw new WifError('The file has a threading but neither a tie-up with a treadling nor a liftplan.');
  }

  // Colours. WIF colours are in the palette's range, usually 0-255 or 0-999.
  const pal = get('COLOR PALETTE');
  const range = (pal.get('RANGE') ?? '0,255').split(',').map(Number);
  const lo = Number.isFinite(range[0]) ? range[0]! : 0, hi = Number.isFinite(range[1]) && range[1]! > lo ? range[1]! : 255;
  const table = sections.get('COLOR TABLE') ?? new Map<string, string>();
  const colorIds = [...table.keys()].map(Number).filter((k) => Number.isInteger(k) && k > 0).sort((a, b) => a - b);
  const priv = sections.get('PRIVATE LOOM YARNS');
  const yarnFor = new Map<number, number>();
  const yarns: Yarn[] = [];
  const addYarn = (id: number): number => {
    if (yarnFor.has(id)) return yarnFor.get(id)!;
    const rgb = (table.get(String(id)) ?? '').split(',').map((x) => Number(x.trim()));
    const color = rgb.length === 3 && rgb.every(Number.isFinite)
      ? rgbToHex(rgb.map((c) => Math.round(((c - lo) / (hi - lo)) * 255)) as [number, number, number])
      : DEFAULT_YARN.color;
    const y: Yarn = { ...DEFAULT_YARN, color, name: `Colour ${id}` };
    const p = priv?.get(String(id))?.split(',');
    if (p && p.length >= 5) {
      const f = p[0]!.trim();
      if (f === 'wool' || f === 'cotton' || f === 'linen' || f === 'silk') y.fibre = f;
      const dia = Number(p[1]); if (dia > 0 && dia < 10) y.diameter = dia;
      if (p[2] === 'S' || p[2] === 'Z') y.twist = p[2];
      const tpm = Number(p[3]); if (tpm >= 0 && tpm < 5000) y.tpm = tpm;
      const pl = Number(p[4]); if (Number.isInteger(pl) && pl >= 1 && pl <= 8) y.plies = pl;
      if (p.length > 5) y.name = p.slice(5).join(',');
    }
    yarnFor.set(id, yarns.length);
    yarns.push(y);
    return yarns.length - 1;
  };
  for (const id of colorIds) addYarn(id);
  if (yarns.length === 0) addYarn(1);
  const warpDefault = num(warpSec, 'Color', colorIds[0] ?? 1);
  const weftDefault = num(weftSec, 'Color', colorIds[1] ?? colorIds[0] ?? 1);
  const wc = lists(sections.get('WARP COLORS')), fc = lists(sections.get('WEFT COLORS'));
  d.yarns = yarns;
  d.warp = threading.map((_, e) => addYarn(wc.get(e + 1)?.[0] ?? warpDefault));
  const P = d.liftplan ? d.liftplan.length : d.treadling.length;
  d.weft = Array.from({ length: P }, (_, p) => addYarn(fc.get(p + 1)?.[0] ?? weftDefault));

  // Spacing and thickness, in the units given.
  const unit = (m: Map<string, string>) => ({ decipoints: 0.00352778, inches: 2.54, centimeters: 1 }[(m.get('UNITS') ?? 'centimeters').toLowerCase()] ?? 1);
  const ws = Number(warpSec.get('SPACING')) * unit(warpSec), fs = Number(weftSec.get('SPACING')) * unit(weftSec);
  if (ws > 0.005 && ws < 2) d.epc = round(1 / ws, 3);
  if (fs > 0.005 && fs < 2) d.ppc = round(1 / fs, 3);
  const wt = Number(warpSec.get('THICKNESS')) * unit(warpSec);
  if (!priv && wt > 0.005 && wt < 1) for (const y of d.yarns) y.diameter = round(wt * 10, 3);
  const title = get('TEXT').get('TITLE');
  if (title) d.name = title;
  const notes = get('TEXT').get('NOTES');
  if (notes) d.notes = notes;
  return d;
}

/** WIF booleans: true, on, yes, 1 and false, off, no, 0; absent is false. */
export function bool(v: string | undefined): boolean {
  return ['true', 'on', 'yes', '1'].includes((v ?? '').trim().toLowerCase());
}

/**
 * INI sections, upper-cased names and keys, comment lines (';') and blank lines skipped. A ';'
 * after a value is a comment too, except in the text sections, where it may be part of the text.
 * When a [CONTENTS] section is present, a section it does not list as true does not exist.
 */
export function parseIni(text: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  let cur: Map<string, string> | null = null;
  let curName = '';
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';')) continue;
    const s = /^\[(.+)\]$/.exec(line);
    if (s) {
      curName = s[1]!.trim().toUpperCase();
      cur = out.get(curName) ?? new Map();
      out.set(curName, cur);
      continue;
    }
    const eq = line.indexOf('=');
    if (eq < 0 || !cur) continue;
    let value = line.slice(eq + 1).trim();
    if (curName !== 'TEXT' && curName !== 'NOTES') value = value.replace(/\s*;.*$/, '');
    cur.set(line.slice(0, eq).trim().toUpperCase(), value);
  }
  const contents = out.get('CONTENTS');
  if (contents) for (const name of [...out.keys()]) if (name !== 'WIF' && name !== 'CONTENTS' && !name.startsWith('PRIVATE') && !bool(contents.get(name))) out.delete(name);
  return out;
}

function mode(xs: readonly number[]): number {
  const c = new Map<number, number>();
  let best = xs[0] ?? 0, n = 0;
  for (const x of xs) { const k = (c.get(x) ?? 0) + 1; c.set(x, k); if (k > n) { n = k; best = x; } }
  return best;
}
function fmt(x: number): string { return String(round(x, 5)); }
function round(x: number, k: number): number { const f = 10 ** k; return Math.round(x * f) / f; }
function clean(s: string): string { return s.replace(/[\r\n]+/g, ' ').trim(); }
export function hexToRgb(h: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  const n = m ? parseInt(m[1]!, 16) : 0xcccccc;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex([r, g, b]: [number, number, number]): string {
  const c = (x: number) => Math.max(0, Math.min(255, x | 0)).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}
