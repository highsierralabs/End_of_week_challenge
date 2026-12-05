// The sound's host and controller with a fake Web Audio (plan T28's browser-facing checks, in
// Node): no AudioContext exists before the first gesture; sound starts on it; a muted visitor's
// gesture starts nothing; mute is immediate; a hidden tab suspends the context; an automated
// browser does not start sound by itself; captions say what the sound does.
import { describe, expect, it } from 'vitest';
import { createSoundController, volumeGain } from '../../src/audio/controller';
import { autostartAllowed } from '../../src/audio/env';
import { GAIN_TAU_S } from '../../src/audio/host';
import { circularHistory, fakeApp, fakeAudio, fakePage, snapshotOf } from './fakes';

describe('starting the sound', () => {
  it('makes no AudioContext before a gesture, and one on the first', async () => {
    const audio = fakeAudio();
    const page = fakePage(audio);
    const f = fakeApp();
    const sound = createSoundController(f.app, page);
    f.gw.value = circularHistory(200, 1, 0, 0.2, 1e-20);
    f.snapshot.value = snapshotOf(199, [{ id: 'a', mass: 30 }]);
    expect(audio.contexts.length).toBe(0);
    expect(sound.view.peek().state).toBe('ready');
    page.gesture();
    expect(audio.contexts.length).toBe(1);
    expect(sound.view.peek().state).toBe('starting');
    await audio.finishLoad();
    expect(sound.view.peek().state).toBe('on');
    // Once running: the mix, the whole history (a hard start), the clock and the bed's targets.
    const types = audio.posted.map((m) => m.type);
    expect(types).toContain('mix');
    expect(types).toContain('clock');
    expect(types).toContain('ambient');
    const grid = audio.posted.find((m) => m.type === 'grid');
    expect(grid && grid.type === 'grid' && grid.reset).toBe('hard');
    expect(grid && grid.type === 'grid' && grid.plus.length).toBe(200);
    expect(f.captions[0]).toMatch(/^Sound on\./);
    // A second gesture makes no second context.
    page.gesture();
    expect(audio.contexts.length).toBe(1);
    // The next frame sends only what is new.
    f.gw.value = circularHistory(203, 1, 0, 0.2, 1e-20);
    f.snapshot.value = snapshotOf(202, [{ id: 'a', mass: 30 }]);
    const last = audio.posted.filter((m) => m.type === 'grid').pop();
    expect(last && last.type === 'grid' && [last.reset, last.plus.length]).toEqual(['none', 3]);
    sound.dispose();
  });

  it('starts at once when the page has had a gesture already (the sound panel opened by a click)', () => {
    const audio = fakeAudio();
    const page = fakePage(audio);
    page.active = true;
    createSoundController(fakeApp().app, page);
    expect(audio.contexts.length).toBe(1);
  });

  it('does not start for a visitor who turned sound off, until they turn it on', async () => {
    const audio = fakeAudio();
    const page = fakePage(audio);
    const f = fakeApp(true);
    const sound = createSoundController(f.app, page);
    page.gesture();
    expect(audio.contexts.length).toBe(0);
    expect(sound.view.peek().state).toBe('off');
    sound.setOn(true);
    expect(audio.contexts.length).toBe(1);
    expect(f.sound.peek().muted).toBe(false);
  });

  it('does not start by itself in an automated browser, unless the address asks', () => {
    expect(autostartAllowed('', true)).toBe(false);
    expect(autostartAllowed('?sound=on', true)).toBe(true);
    expect(autostartAllowed('', false)).toBe(true);
    expect(autostartAllowed('?tier=phone&sound=off', false)).toBe(false);
    const audio = fakeAudio();
    const page = fakePage(audio, false);
    const sound = createSoundController(fakeApp().app, page);
    page.gesture();
    expect(audio.contexts.length).toBe(0);
    sound.setOn(true);
    expect(audio.contexts.length).toBe(1);
  });
});

describe('while running', () => {
  async function running() {
    const audio = fakeAudio();
    const page = fakePage(audio);
    const f = fakeApp();
    const sound = createSoundController(f.app, page);
    page.gesture();
    await audio.finishLoad();
    return { audio, page, f, sound, ctx: audio.contexts[0]! };
  }

  it('mutes at once: the gain heads to zero in the same call, with a 5 ms time constant', async () => {
    const { sound, ctx } = await running();
    const before = ctx.gainCalls.length;
    sound.setOn(false);
    const call = ctx.gainCalls[before]!;
    expect(call.value).toBe(0);
    expect(call.tau).toBe(GAIN_TAU_S);
    expect(GAIN_TAU_S).toBeLessThanOrEqual(0.01);
    sound.setOn(true);
    expect(ctx.gainCalls[ctx.gainCalls.length - 1]!.value).toBeCloseTo(volumeGain(0.7), 12);
  });

  it('follows the volume, and keeps it low by default', async () => {
    const { sound, ctx } = await running();
    expect(volumeGain(0.7)).toBeLessThan(0.3);
    sound.setVolume(1);
    expect(ctx.gainCalls[ctx.gainCalls.length - 1]!.value).toBeCloseTo(0.5, 12);
  });

  it('silences, then suspends the context when the tab is hidden, and resumes it when shown', async () => {
    const { page, ctx } = await running();
    page.setHidden(true);
    // The gain heads to zero at once; the suspension follows once it is there.
    expect(ctx.gainCalls[ctx.gainCalls.length - 1]!.value).toBe(0);
    expect(ctx.suspends).toBe(0);
    await new Promise((r) => setTimeout(r, 80));
    expect(ctx.suspends).toBe(1);
    expect(ctx.state).toBe('suspended');
    page.setHidden(false);
    expect(ctx.state).toBe('running');
  });

  it('sends a silent clock while the simulation is paused', async () => {
    const { audio, f } = await running();
    f.time.value = { paused: true, warp: 1, achieved: 0, limiter: 'paused' };
    f.snapshot.value = snapshotOf(5, [{ id: 'a', mass: 30 }]);
    const clock = audio.posted.filter((m) => m.type === 'clock').pop();
    expect(clock && clock.type === 'clock' && clock.rate).toBe(0);
  });

  it('remembers the layer switches and tells the engine', async () => {
    const { audio, page, sound } = await running();
    sound.setLayers({ ambient: false });
    expect(JSON.parse(page.stored!)).toEqual({ chirp: true, ambient: false });
    const mix = audio.posted.filter((m) => m.type === 'mix').pop();
    expect(mix && mix.type === 'mix' && [mix.chirp, mix.ambient]).toEqual([true, false]);
  });

  it('captions a merger coming and the ringdown', async () => {
    const { f } = await running();
    f.snapshot.value = snapshotOf(10, [{ id: 'a', mass: 30 }], { merger: { active: [{ tPeak: 10 + 0.5 / 4.925e-6 }] } });
    f.emit({ type: 'merger-start', t: 10, ids: ['a', 'b'], predicted: { mass: 60, chi: [0, 0, 0.68], kick: [0, 0, 0], radiated: 3 } as never });
    expect(f.captions.some((c) => /merger peaks in less than a second/.test(c))).toBe(true);
    f.emit({ type: 'remnant', t: 11, id: 'a', from: ['a', 'b'], info: {} as never });
    expect(f.captions[f.captions.length - 1]).toMatch(/rings down/);
  });
});

describe('what the shell reads (review 2026-12-05)', () => {
  it('exposes the switch, the engine report and the pitch shift factor as readables', async () => {
    const audio = fakeAudio();
    const page = fakePage(audio);
    const f = fakeApp();
    const sound = createSoundController(f.app, page);
    const factors: (number | null)[] = [];
    const unsub = sound.shiftFactor.subscribe((x) => factors.push(x));
    expect(sound.on.peek()).toBe(true);
    expect(sound.status.peek()).toBeNull();
    expect(sound.shiftFactor.peek()).toBeNull();
    page.gesture();
    await audio.finishLoad();
    audio.report({ type: 'status', shift: 7, heardHz: 0.5, outHz: 64, level: 0.1, strain: 1e-21, gain: 2.5e20, state: 'playing' });
    expect(sound.status.peek()?.shift).toBe(7);
    expect(sound.shiftFactor.peek()).toBe(128);
    audio.report({ type: 'status', shift: 0, heardHz: 40, outHz: 40, level: 0.1, strain: 1e-21, gain: 2.5e20, state: 'playing' });
    expect(sound.shiftFactor.peek()).toBe(1);
    // A paused simulation sounds nothing, so no factor applies.
    audio.report({ type: 'status', shift: 0, heardHz: 0, outHz: 0, level: 0, strain: 1e-21, gain: 2.5e20, state: 'paused' });
    expect(sound.shiftFactor.peek()).toBeNull();
    sound.setOn(false);
    expect(sound.on.peek()).toBe(false);
    expect(factors).toEqual([null, 128, 1, null]);
    unsub();
    sound.dispose();
  });
});
