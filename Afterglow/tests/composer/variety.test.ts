/**
 * Read the public scores across the same fifty seeds for each style. Families
 * are identified by sounding strokes and movements, independently of generator choices.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CHORDS, DRUM_LANES, TICKS_PER_BAR, inScale, type Note, type TrackRole } from '../../src/contracts';
import { STYLES, composeLead, composePart, composeProgression, composeSong, varyPart,
  type SketchSection, type StyleId } from '../../src/composer';

function cast(section: SketchSection) {
  return Object.keys(section.parts).filter(r => section.parts[r as TrackRole]?.length).sort().join('+');
}

function drumFamily(notes: Note[]) {
  const hits = (lane: typeof DRUM_LANES[number], step: number) =>
    notes.some(n => n.p === DRUM_LANES.indexOf(lane) && n.t === step * 6);
  if (hits('snare', 8)) return 'half-time';
  if (hits('tomMid', 3) && hits('tomLow', 11)) return 'tom groove';
  if (hits('clap', 4) && hits('snare', 4)) return 'layered clap';
  assert.ok(hits('hatClosed', 3) && hits('hatClosed', 7));
  return 'sixteenth hats';
}

function fillFamily(notes: Note[], bars: number) {
  const last = notes.filter(n => n.t >= (bars - 1) * TICKS_PER_BAR);
  const late = last.filter(n => n.t % TICKS_PER_BAR >= 72);
  if (!late.length) return 'stop';
  if (late.filter(n => DRUM_LANES[n.p] === 'snare').length === 4) return 'roll';
  assert.deepEqual(late.filter(n => DRUM_LANES[n.p]?.startsWith('tom')).map(n => DRUM_LANES[n.p]),
    ['tomHigh', 'tomMid', 'tomLow']);
  return 'tom run';
}

function develops(lead: Note[]) {
  const period = 4 * TICKS_PER_BAR;
  const first = lead.filter(n => n.t < period);
  const second = lead.filter(n => n.t >= period).map(n => ({ ...n, t: n.t - period }));
  const matches = first.filter(n => second.some(m => m.t === n.t));
  // Ignore velocity. An unchanged copy cannot qualify as a developed phrase.
  const differs = first.length !== second.length || first.some((n, i) =>
    n.t !== second[i]?.t || n.p !== second[i]?.p || n.d !== second[i]?.d);
  return differs && matches.length >= 0.7 * Math.max(first.length, second.length);
}

for (const style of Object.keys(STYLES) as StyleId[]) {
  test(style + ' has distinct forms, grooves, turnarounds and related lead phrases', () => {
    const layouts = new Set<string>(), intros = new Set<string>(), breaks = new Set<string>();
    const grooves = new Set<string>(), fills = new Set<string>();
    let related = 0;
    for (let seed = 0; seed < 50; seed++) {
      const song = composeSong({ seed, style });
      const find = (name: string) => song.sections.find(s => s.name === name)!;
      const chorus = find('Chorus'), final = find('Final chorus');
      layouts.add(song.sections.map(cast).join(' / '));
      intros.add(cast(find('Intro')));
      breaks.add(cast(find('Break')));
      grooves.add(drumFamily(chorus.parts.drums!));
      fills.add(fillFamily(chorus.parts.drums!, chorus.bars));
      assert.equal(final.chords, chorus.chords);
      assert.equal(final.parts.lead, chorus.parts.lead);
      assert.ok(Object.keys(final.parts).length > Object.keys(chorus.parts).length);
      assert.ok(chorus.parts.drums!.some(n => n.t === 0 && DRUM_LANES[n.p] === 'crash'));
      const build = find('Build'), outro = find('Outro');
      assert.ok(build.parts.arp![0]!.t >= build.bars * TICKS_PER_BAR / 2);
      assert.ok(outro.parts.drums!.every(n => n.t + n.d <= outro.bars * TICKS_PER_BAR / 2));
      const opts = { seed, style, key: song.key, bars: 8 };
      const ctx = { ...opts, energy: 0.8 };
      const lead = composeLead({ ...ctx, chords: composeProgression(opts) });
      // Holding the tonic removes reharmonization as a possible explanation for the change.
      if (develops(lead) && develops(composeLead({ ...ctx, chords: [] }))) related++;
    }
    console.log(`${style}: ${layouts.size} layouts, ${intros.size} intros, ${breaks.size} breaks, ${grooves.size} drum families, ${fills.size} fill kinds, ${related}/50 related lead phrases`);
    assert.ok(layouts.size >= 4 && intros.size >= 3 && breaks.size >= 2);
    assert.ok(grooves.size >= 3 && fills.size >= 3 && related >= 35);
  });
}

test('a sustained pad draws a top line over a repeating triad', () => {
  const chords = Array.from({ length: 8 }, (_, bar) => ({ at: bar * 16, len: 16, root: 0, quality: 'maj' as const }));
  let moving = 0;
  for (let seed = 0; seed < 50; seed++) {
    const ctx = { seed, style: 'dreamwave' as const, key: { root: 0, scale: 'major' as const }, energy: 0.5, bars: 8, chords };
    const pad = composePart('pad', ctx);
    const tops = chords.map(c => Math.max(...pad.filter(n => n.t === c.at * 6).map(n => n.p)));
    if (new Set(tops).size >= 2) moving++;
    assert.ok(tops.slice(1).every((top, i) => Math.abs(top - tops[i]!) <= 7));
  }
  assert.ok(moving >= 35, moving + ' moving pad lines on a static harmony');
});

test('modal mixture stays attached to its sounding chord in every part', () => {
  for (const scale of ['minor', 'major'] as const) {
    const opts = { style: 'nightdrive' as const, seed: 14, key: { root: 5, scale }, bars: 8, borrowedChords: true };
    const song = composeSong(opts);
    const chorus = song.sections.find(s => s.name === 'Chorus')!;
    const chords = composeProgression(opts);
    for (const timeline of [chords, chorus.chords]) {
      assert.ok(timeline.some(c => CHORDS[c.quality].some(n => !inScale(n + c.root, opts.key.root, scale))));
    }
    const ctx = { ...opts, chords, energy: 0.85 };
    for (const role of ['bass', 'chords', 'pad', 'lead', 'arp'] as const) {
      const part = composePart(role, ctx);
      const varied = varyPart(role, part, { ...ctx, amount: 1 });
      assert.deepEqual(varied.map(n => n.t), part.map(n => n.t));
      for (const n of [...part, ...varied]) {
        if (inScale(n.p, opts.key.root, scale)) continue;
        const c = chords.find(c => c.at * 6 <= n.t && n.t < (c.at + c.len) * 6)!;
        assert.ok(CHORDS[c.quality].some(interval => (c.root + interval) % 12 === n.p % 12));
        assert.ok(n.t + n.d <= (c.at + c.len) * 6);
      }
    }
  }
});

test('variation repeats its inflections and fits a hand-played bass to the current clip', () => {
  const ctx = { style: 'nightdrive' as const, seed: 9, key: { root: 0, scale: 'minor' as const },
    bars: 4, energy: 0.7, chords: [], amount: 0.5 };
  const cell = [{ t: 0, d: 24, p: 36, v: 105 }, { t: 36, d: 12, p: 43, v: 87 }];
  const twice = [...cell, ...cell.map(n => ({ ...n, t: n.t + 192 }))];
  const varied = varyPart('bass', twice, ctx);
  assert.deepEqual(varied.slice(2), varied.slice(0, 2).map(n => ({ ...n, t: n.t + 192 })));
  assert.notDeepEqual(varied, twice);
  const editor = [{ t: 18, p: 82, d: 110, v: 82 }, { t: 0, p: 61, d: 54, v: 101 }, { t: 0, p: 48, d: 24, v: 92 }];
  const fitted = varyPart('bass', editor, { ...ctx, bars: 1 });
  assert.deepEqual(fitted.map(n => n.t), [0, 18]);
  assert.ok(fitted[0]!.t + fitted[0]!.d <= 18 && fitted[1]!.t + fitted[1]!.d <= TICKS_PER_BAR);
  assert.ok(fitted.every(n => n.p >= 28 && n.p <= 52 && inScale(n.p, 0, 'minor')));
});
