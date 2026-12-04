// The mixer strip and the pump: gain, pan law, mute and solo ramps, sends, low cut, and the
// kick-triggered pump, measured with instruments that write a constant 1.

import { describe, expect, it } from 'vitest';
import { type Song, type TrackMix } from '../../../src/contracts';
import { Engine } from '../../../src/dsp/engine';
import { clip, frames, mix, note, run, section, song, testKit, track } from './helpers';

const SR = 48000;

function dcSong(mixes: Partial<TrackMix>[], over: Partial<Song> = {}): Song {
  return song(
    mixes.map((m, i) => track(`t${i}`, 'sub', [], { mix: mix(m) })),
    [section('a', 4, {})],
    over,
  );
}

function render(s: Song, frames = 4096, kit = testKit({ sub: 'dc', fm: 'dc', drums: 'silent' })) {
  const e = new Engine(SR, kit.registry);
  e.handle({ type: 'song', song: s });
  return { e, kit, ...run(e, frames) };
}

function maxStep(x: Float32Array): number {
  let m = 0;
  for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i]! - x[i - 1]!));
  return m;
}

describe('engine: mixer strip', () => {
  it('-6 dB halves the amplitude within 1%', () => {
    const a = render(dcSong([{ gain: 0 }])).left[4000]!;
    const b = render(dcSong([{ gain: -6 }])).left[4000]!;
    expect(Math.abs(b / a - 0.5) / 0.5).toBeLessThan(0.01);
  });

  it('pans with the equal-power law: centre is -3 dB each side', () => {
    const c = render(dcSong([{ pan: 0 }]));
    expect(20 * Math.log10(c.left[100]!)).toBeCloseTo(-3.0103, 3);
    expect(c.right[100]!).toBeCloseTo(c.left[100]!, 6);
    const l = render(dcSong([{ pan: -1 }]));
    expect(l.left[100]!).toBeCloseTo(1, 6);
    expect(l.right[100]!).toBeCloseTo(0, 6);
    const r = render(dcSong([{ pan: 0.5 }]));
    expect(r.left[100]! ** 2 + r.right[100]! ** 2).toBeCloseTo(1, 5);
  });

  it('mutes and unmutes with a ramp, never a step', () => {
    const { e } = render(dcSong([{ pan: -1 }]), 1024);
    e.handle({ type: 'param', target: 't0', id: 'mix.mute', value: 1 });
    const off = run(e, 4096).left;
    expect(off[0]!).toBeGreaterThan(0.9);
    expect(off[960]!).toBeLessThan(0.02); // about 10 ms
    expect(off[4095]!).toBe(0);
    expect(maxStep(off)).toBeLessThan(0.01);
    e.handle({ type: 'param', target: 't0', id: 'mix.mute', value: 0 });
    const on = run(e, 4096).left;
    expect(on[0]!).toBeLessThan(0.01);
    expect(on[4095]!).toBeCloseTo(1, 5);
    expect(maxStep(on)).toBeLessThan(0.01);
  });

  it('ramps level and pan changes', () => {
    const { e } = render(dcSong([{ pan: -1 }]), 1024);
    e.handle({ type: 'param', target: 't0', id: 'mix.gain', value: -60 });
    expect(maxStep(run(e, 2048).left)).toBeLessThan(0.01);
    e.handle({ type: 'param', target: 't0', id: 'mix.gain', value: 6 });
    e.handle({ type: 'param', target: 't0', id: 'mix.pan', value: 1 });
    const x = run(e, 4096);
    expect(maxStep(x.left)).toBeLessThan(0.02);
    expect(maxStep(x.right)).toBeLessThan(0.02);
  });

  it('solo: only soloed tracks sound; a muted soloed track stays muted', () => {
    const a = render(dcSong([{ pan: -1, solo: true }, { pan: 1 }]));
    expect(a.left[4000]!).toBeCloseTo(1, 5);
    expect(a.right[4000]!).toBeCloseTo(0, 6);
    const b = render(dcSong([{ pan: -1, solo: true, mute: true }, { pan: 1 }]));
    expect(b.left[4000]!).toBeCloseTo(0, 6);
    expect(b.right[4000]!).toBeCloseTo(0, 6);
    // Solo by the fast path, ramped.
    const { e } = render(dcSong([{ pan: -1 }, { pan: 1 }]), 1024);
    e.handle({ type: 'param', target: 't1', id: 'mix.solo', value: 1 });
    const c = run(e, 4096);
    expect(c.left[4095]!).toBeLessThan(1e-5);
    expect(c.right[4095]!).toBeCloseTo(1, 5);
    expect(maxStep(c.left)).toBeLessThan(0.01);
  });

  it('sends reach the rack post-fader', () => {
    const { kit } = render(dcSong([{ gain: -6, pan: -1, chorus: 0.25, delay: 0.5, reverb: 1 }]), 4096);
    const g = Math.pow(10, -6 / 20) * 4096;
    const s = kit.racks[0]!.sends;
    expect(s.chorusL).toBeCloseTo(0.25 * g, 1);
    expect(s.delayL).toBeCloseTo(0.5 * g, 1);
    expect(s.reverbL).toBeCloseTo(g, 1);
    expect(s.reverbR).toBeCloseTo(0, 5);
  });

  it('passes fx parameters to the rack and keeps its own', () => {
    const { e, kit } = render(dcSong([{}], { fx: { 'reverb.size': 0.8, 'duck.depth': 0.3 } }), 128);
    expect(kit.racks[0]!.set).toEqual([
      ['reverb.size', 0.5],
      ['reverb.size', 0.8],
    ]);
    e.handle({ type: 'param', target: 'fx', id: 'reverb.size', value: 7 });
    e.handle({ type: 'param', target: 'fx', id: 'duck.release', value: 2 });
    expect(kit.racks[0]!.set.at(-1)).toEqual(['reverb.size', 1]);
    expect(kit.racks[0]!.set.length).toBe(3);
  });

  it('sets instrument parameters through the fast path, clamped', () => {
    const { e, kit } = render(dcSong([{}]), 128);
    e.handle({ type: 'param', target: 't0', id: 'tone', value: 3 });
    e.handle({ type: 'param', target: 't0', id: 'nope', value: 3 });
    const params = kit.instruments[0]!.events.filter((x) => x.kind === 'param');
    expect(params.at(-1)).toMatchObject({ id: 'tone', value: 1 });
    expect(params.length).toBe(3);
  });

  it('the low cut removes DC and leaves the strip alone at 20 Hz', () => {
    const cut = render(dcSong([{ lowCut: 200, pan: -1 }]), 48000).left;
    expect(Math.abs(cut[47999]!)).toBeLessThan(1e-4);
    const open = render(dcSong([{ lowCut: 20, pan: -1 }]), 48000).left;
    expect(open[47999]!).toBe(1);
  });
});

describe('engine: pump', () => {
  // 60 bpm: one beat is 48000 samples, one bar 192000. A kick on beat one of each bar.
  function pumpSong(over: Partial<Song> = {}, drumsMuted = false): Song {
    return song(
      [
        track('d', 'drums', [clip('k', 1, [note(0, 1, 0)])], { mix: mix({ mute: drumsMuted }) }),
        track('pad', 'sub', [], { mix: mix({ pan: -1, duck: 1 }) }),
        track('keys', 'sub', [], { mix: mix({ pan: 1, duck: 0 }) }),
      ],
      [section('a', 1, { d: 'k' })],
      { bpm: 60, ...over },
    );
  }

  it('ducks a track with mix.duck 1 by duck.depth after each kick and recovers over duck.release beats', () => {
    const kit = testKit({ sub: 'dc', drums: 'silent' });
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: pumpSong() });
    e.handle({ type: 'play' });
    const { left, right, messages } = run(e, 4 * 48000 + 4096);
    // Falls to 1 - 0.8 in 5 ms (240 samples), smoothly.
    expect(left[0]!).toBeCloseTo(1, 5);
    expect(left[240]!).toBeCloseTo(0.2, 3);
    expect(maxStep(left)).toBeLessThan(0.005);
    // Back to 1 one beat later, and steady until the next bar.
    expect(left[48240]!).toBeCloseTo(1, 5);
    expect(left[150000]!).toBeCloseTo(1, 6);
    expect(left[192000 + 240]!).toBeCloseTo(0.2, 3);
    // The track with mix.duck 0 is untouched.
    for (let i = 0; i < right.length; i += 97) expect(right[i]!).toBeCloseTo(1, 6);
    // The frames report the envelope.
    const f = frames(messages).map((m) => ({ at: Math.round(m.pos.songTick * 2000), duck: m.duck }));
    expect(f.some((x) => x.at > 0 && x.at < 4800 && x.duck < 0.05)).toBe(true);
    const later = f.filter((x) => x.at >= 48240 && x.at < 191000);
    expect(later.length).toBeGreaterThan(100);
    for (const x of later) expect(x.duck).toBeGreaterThan(0.99);
  });

  it('follows duck.release and duck.depth, and a muted drum track still pumps', () => {
    const kit = testKit({ sub: 'dc', drums: 'silent' });
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: pumpSong({ fx: { 'duck.release': 0.5, 'duck.depth': 0.5 } }, true) });
    e.handle({ type: 'play' });
    const { left } = run(e, 48000);
    expect(left[240]!).toBeCloseTo(0.5, 3);
    expect(left[24240]!).toBeCloseTo(1, 5);
    // Halfway through the rise the quadratic ease-out is at 0.75: 1 - 0.5 * 0.25.
    expect(left[12240]!).toBeCloseTo(0.875, 3);
  });

  it('a live kick pumps too', () => {
    const kit = testKit({ sub: 'dc', drums: 'silent' });
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: pumpSong() });
    run(e, 1024);
    e.handle({ type: 'noteOn', trackId: 'd', pitch: 0, velocity: 1 });
    const { left } = run(e, 1024);
    expect(left[240]!).toBeCloseTo(0.2, 3);
  });
});
