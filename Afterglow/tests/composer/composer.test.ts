/**
 * Exercise each style on the same 50 seeds, rotating through all contract
 * scales and transpositions. Musical checks inspect the public notes in time.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import {
  ARP_RATES, CHORDS, DRUM_LANES, SCALES, TRACK_ROLES, TICKS_PER_BAR, TICKS_PER_STEP,
  inScale, type ChordEvent, type Note, type ScaleId, type TrackRole,
} from '../../src/contracts';
import {
  STYLES, composeArp, composeBass, composeChords, composeDrums, composeLead, composePad,
  composePart, composeProgression, composeSong, suggestTitle, varyPart, type PartContext, type StyleId,
} from '../../src/composer';
import { Rng } from '../../src/composer/rng';

const seeds = Array.from({ length: 50 }, (_, i) => i);
const scales = Object.keys(SCALES) as ScaleId[];
const styles = Object.keys(STYLES) as StyleId[];

function context(style: StyleId, seed: number): PartContext {
  const opts = { style, seed, key: { root: seed % 12, scale: scales[seed % scales.length]! },
    bars: [4, 8, 16][seed % 3]! };
  return { ...opts, energy: (seed % 11) / 10, chords: composeProgression(opts) };
}

function chordFor(ctx: PartContext, tick: number): ChordEvent {
  const step = Math.floor(tick / TICKS_PER_STEP);
  const chord = ctx.chords.find(c => c.at <= step && step < c.at + c.len);
  assert.ok(chord, 'missing harmony at tick ' + tick);
  return chord;
}

function chordTone(chord: ChordEvent, pitch: number): boolean {
  return CHORDS[chord.quality].some(n => (n + chord.root) % 12 === pitch % 12);
}

function covers(chords: ChordEvent[], bars: number): void {
  let next = 0;
  for (const c of chords) {
    assert.equal(c.at, next);
    assert.ok(Number.isInteger(c.len) && c.len > 0);
    next += c.len;
  }
  assert.equal(next * TICKS_PER_STEP, bars * TICKS_PER_BAR);
}

function valid(notes: Note[], role: TrackRole, ctx: PartContext): void {
  let previous = -1;
  let release = 0;
  for (const n of notes) {
    assert.ok(Number.isInteger(n.t) && n.t >= 0 && n.t >= previous, role + ' onset');
    assert.ok(Number.isInteger(n.d) && n.d >= 1 && n.t + n.d <= ctx.bars * TICKS_PER_BAR, role + ' length');
    assert.ok(Number.isInteger(n.v) && n.v >= 1 && n.v <= 127, role + ' velocity');
    assert.ok(Number.isInteger(n.p) && n.p >= 0 && n.p <= 127, role + ' pitch');
    if (role === 'drums') assert.ok(n.p < DRUM_LANES.length);
    else assert.ok(inScale(n.p, ctx.key.root, ctx.key.scale) || chordTone(chordFor(ctx, n.t), n.p), role + ' outside harmony');
    if (role === 'lead' || role === 'bass') {
      assert.ok(n.t >= release, role + ' overlap');
      assert.ok(role === 'lead' ? n.p >= 60 && n.p <= 88 : n.p >= 28 && n.p <= 52, role + ' register');
    }
    if (role === 'chords') assert.ok(n.p >= 52 && n.p <= 76);
    previous = n.t;
    release = n.t + n.d;
  }
}

function checkGroove(ctx: PartContext): void {
  const regular = composeDrums(ctx);
  const fill = composeDrums({ ...ctx, fill: true });
  const finalBar = (ctx.bars - 1) * TICKS_PER_BAR;
  assert.deepEqual(fill.filter(n => n.t < finalBar), regular.filter(n => n.t < finalBar));
  assert.notDeepEqual(fill.filter(n => n.t >= finalBar), regular.filter(n => n.t >= finalBar));
  assert.ok(fill.some(n => DRUM_LANES[n.p] === 'tomLow'));
  assert.ok(fill.some(n => DRUM_LANES[n.p] === 'crash'));
  const density = [0, 0.4, 0.65, 1].map(energy => composeDrums({ ...ctx, energy }).length);
  assert.ok(density.every((n, i) => i === 0 || n > density[i - 1]!));
  const bass = composeBass(ctx);
  const kicks = regular.filter(n => DRUM_LANES[n.p] === 'kick');
  assert.ok(kicks.every(k => bass.some(n => n.t === k.t)), 'kick and bass lock');
  const backbeats = regular.filter(n => ['clap', 'snare'].includes(DRUM_LANES[n.p]!));
  for (let bar = 0; bar < ctx.bars; bar++) {
    const t = bar * TICKS_PER_BAR;
    assert.ok(kicks.some(k => k.t === t && k.v >= 110));
    if (ctx.energy >= 0.4) assert.ok([24, 72].every(offset => backbeats.some(n => n.t === t + offset)));
  }
  const anchors = bass.filter(n => n.t % 48 === 0);
  assert.equal(anchors.length, 2 * ctx.bars);
  assert.ok(anchors.filter(n => {
    const c = chordFor(ctx, n.t);
    return n.p % 12 === c.root || n.p % 12 === (c.root + 7) % 12;
  }).length >= 0.8 * anchors.length);
}

function checkLead(ctx: PartContext): void {
  const notes = composeLead(ctx);
  const accents = notes.filter(n => n.t % 48 === 0);
  assert.ok(accents.length >= ctx.bars);
  assert.ok(accents.filter(n => chordTone(chordFor(ctx, n.t), n.p)).length >= accents.length * 0.7);
  assert.ok(chordTone(chordFor(ctx, notes.at(-1)!.t), notes.at(-1)!.p));
  for (let bar = 0; bar < ctx.bars; bar += 4) {
    const first = bar * TICKS_PER_BAR;
    const phrase = notes.filter(n => n.t >= first && n.t < first + 4 * TICKS_PER_BAR);
    assert.ok(phrase.reduce((n, note) => n + note.d, 0) <= 4 * TICKS_PER_BAR * 0.85, 'lead breath');
    const rhythm = (offset: number) => phrase.filter(n => Math.floor(n.t / TICKS_PER_BAR) === bar + offset)
      .map(n => n.t % TICKS_PER_BAR);
    const call = rhythm(0);
    const reprise = rhythm(2);
    assert.ok(call.filter(t => reprise.includes(t)).length >= Math.max(call.length, reprise.length) / 2);
  }
}

function checkHarmony(ctx: PartContext): void {
  const chords = composeChords(ctx);
  const pad = composePad(ctx);
  const arp = composeArp(ctx);
  assert.ok(arp.arp.on && ARP_RATES.some(rate => rate === arp.arp.rate));
  assert.ok(arp.arp.gate > 0 && arp.arp.gate <= 1);
  for (const event of ctx.chords) {
    for (const notes of [arp.notes, pad]) {
      const held = notes.filter(n => n.t === event.at * TICKS_PER_STEP);
      assert.equal(held.length, CHORDS[event.quality].length);
      assert.ok(held.every(n => n.d === event.len * TICKS_PER_STEP && chordTone(event, n.p)));
    }
  }
  assert.ok(pad.every(n => n.v < 70));
  let previous: number[] = [];
  let travel = 0;
  let movingVoices = 0;
  for (const at of new Set(chords.map(n => n.t))) {
    const pitches = chords.filter(n => n.t === at).map(n => n.p);
    assert.ok(pitches.length >= 3 && pitches.length <= 5 && new Set(pitches).size === pitches.length);
    assert.ok(pitches.every(p => chordTone(chordFor(ctx, at), p)));
    if (previous.length && pitches.some((p, i) => previous[i] !== p)) {
      for (let i = 0; i < pitches.length; i++) {
        const before = previous[Math.round(i * (previous.length - 1) / (pitches.length - 1))]!;
        travel += Math.abs(before - pitches[i]!);
        movingVoices++;
      }
    }
    previous = pitches;
  }
  assert.ok(travel <= 3.5 * movingVoices, 'average voice travel ' + travel / movingVoices);
}

for (const style of styles) {
  describe(style, () => {
    test.each(seeds)('part and arrangement invariants for seed %i', seed => {
      const ctx = context(style, seed);
      covers(ctx.chords, ctx.bars);
      assert.deepEqual(composeProgression(ctx), ctx.chords);
      assert.ok(ctx.chords.every(c => CHORDS[c.quality].every(n => inScale(c.root + n, ctx.key.root, ctx.key.scale))));
      const originalContext = structuredClone(ctx);
      for (const role of TRACK_ROLES) {
        const part = composePart(role, ctx);
        assert.ok(part.length, role);
        valid(part, role, ctx);
        const original = structuredClone(part);
        assert.deepEqual(varyPart(role, part, { ...ctx, amount: 0 }), original);
        const varied = varyPart(role, part, { ...ctx, amount: 1 });
        valid(varied, role, ctx);
        assert.ok(varied.filter((n, i) => n.p !== part[i]!.p || n.d !== part[i]!.d || n.v !== part[i]!.v).length >= 0.3 * part.length);
        assert.deepEqual(part, original);
        assert.deepEqual(composePart(role, ctx), part);
      }
      const bass = composeBass(ctx);
      const sibling = { ...ctx, seed: seed + 1 };
      assert.notDeepEqual(composeLead(sibling), composeLead(ctx));
      assert.deepEqual(composeBass(ctx), bass);
      checkGroove(ctx);
      checkHarmony(ctx);
      checkLead(ctx);
      assert.deepEqual(ctx, originalContext);

      const bars = [4, 8, 16, 24, 32, 48, 64, 37][seed % 8]!;
      const opts = { style, seed, bars };
      const song = composeSong(opts);
      assert.deepEqual(composeSong(opts), song);
      assert.notDeepEqual(composeSong({ ...opts, seed: seed + 1 }), song);
      const total = song.sections.reduce((n, s) => n + s.bars, 0);
      assert.ok(Math.abs(total - bars) <= bars * 0.25);
      const density = song.sections.map(s => Object.values(s.parts).reduce((n, part) => n + part.length, 0) / s.bars);
      assert.ok(density[0]! < Math.max(...density));
      const choruses = song.sections.filter(s => s.name === 'Chorus');
      assert.ok(choruses.length >= 2 && choruses[0]!.parts.lead?.length);
      for (const section of song.sections) {
        covers(section.chords, section.bars);
        if (section.name === 'Break') assert.equal(section.parts.drums, undefined);
        if (section.name === 'Intro') assert.equal(section.parts.lead, undefined);
        const first = song.sections.find(s => s.name === section.name)!;
        assert.strictEqual(section.chords, first.chords);
        for (const role of song.roles) assert.strictEqual(section.parts[role], first.parts[role]);
      }
    });
    test('gives short, varied titles over 100 seeds', () => {
      const titles = Array.from({ length: 100 }, (_, seed) => suggestTitle(seed, style));
      assert.ok(titles.every(t => t.trim().split(' ').length <= 3 && t.trim().length));
      assert.ok(new Set(titles).size >= 50);
    });
  });
}

test('forks can be consumed in any order', () => {
  const rng = new Rng(0);
  const bass = rng.fork('bass');
  const expected = [bass.next(), bass.next(), bass.next()];
  rng.next();
  rng.fork('lead').next();
  const again = rng.fork('bass');
  assert.deepEqual([again.next(), again.next(), again.next()], expected);
  assert.notEqual(rng.fork('lead').next(), expected[0]);
});

test('accepts editor harmony, empty sections, and explicit key and tempo', () => {
  const ctx = { ...context('nightdrive', 0), bars: 1, energy: 1,
    chords: [{ at: 0, len: 7, root: 1, quality: 'maj9' }, { at: 7, len: 9, root: 8, quality: 'aug' }] } satisfies PartContext;
  for (const role of TRACK_ROLES) {
    valid(composePart(role, ctx), role, ctx);
    if (role !== 'fx') assert.ok(composePart(role, { ...ctx, chords: [] }).length > 0);
  }
  const song = composeSong({ ...ctx, bpm: 93 });
  assert.equal(song.bpm, 93);
  assert.deepEqual(song.key, ctx.key);
});

test('outrun octaves survive low and high roots in every transposition', () => {
  for (let root = 0; root < 12; root++) {
    const ctx = { ...context('outrun', root), bars: 1, energy: 1,
      chords: [{ at: 0, len: 16, root, quality: 'min' as const }] };
    const bass = composeBass(ctx);
    assert.equal(Math.abs(bass[0]!.p - bass.find(n => n.t === 12)!.p), 12);
  }
});

test('arrangement lengths and clip periods fit the song contract at either extreme', () => {
  for (const bars of [3, 7, 9, 33, 127, 256, 300, 512]) {
    const song = composeSong({ seed: 13, style: 'nightdrive', bars });
    assert.ok(Math.abs(song.sections.reduce((n, s) => n + s.bars, 0) - bars) <= bars / 4);
    assert.ok(song.sections.length <= 32);
    for (const section of song.sections) {
      covers(section.chords, section.bars);
      if (section.bars > 8) {
        for (const notes of Object.values(section.parts)) {
          const period = 8 * TICKS_PER_BAR;
          const first = notes.filter(n => n.t < period);
          assert.deepEqual(notes.filter(n => n.t >= period), first.map(n => ({ ...n, t: n.t + period })));
        }
      }
    }
  }
  const normal = composeSong({ seed: 13, style: 'nightdrive' });
  assert.equal(normal.sections.reduce((n, s) => n + s.bars, 0), 64);
});

test('a short chorus reaches a second harmony and its break leaves space for the answer', () => {
  const song = composeSong({ seed: 1986, style: 'nightdrive', bars: 8 });
  const chorus = song.sections.find(s => s.name === 'Chorus')!;
  const drop = song.sections.find(s => s.name === 'Break')!;
  assert.ok(new Set(chorus.chords.map(c => c.root)).size > 1);
  assert.ok(drop.parts.lead![0]!.t >= drop.bars * TICKS_PER_BAR / 2);
});
