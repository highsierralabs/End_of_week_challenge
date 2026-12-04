/** Exercise the five racks with identical dry audio and sends. The engine owns the pump controls. */
import { MAX_BLOCK } from '../../src/contracts';
import { REGISTRY } from '../../src/dsp/registry';
import { type FxPreset } from '../../src/presets';
import { envelope, HOLD, levels, RATE, spectrum, stereo, type Stereo } from './measure';

function throughRack(setting: FxPreset, input: Stereo): Stereo {
  const rack = REGISTRY.fx.create(RATE, 1241);
  rack.setTempo(120);
  for (const [id, value] of Object.entries(setting.fx)) rack.setParam(id, value);
  const audio = stereo(HOLD + 12);
  const sends = Array.from({ length: 6 }, () => new Float32Array(MAX_BLOCK));
  const l = new Float32Array(MAX_BLOCK), r = new Float32Array(MAX_BLOCK);
  let lastAboveFloor = 0;
  for (let i = 0; i < audio.left.length; i += MAX_BLOCK) {
    const n = Math.min(MAX_BLOCK, audio.left.length - i);
    for (let j = 0; j < n; j++) {
      l[j] = input.left[i + j] ?? 0;
      r[j] = input.right[i + j] ?? 0;
      for (let send = 0; send < 3; send++) {
        sends[2 * send]![j] = 0.35 * l[j]!;
        sends[2 * send + 1]![j] = 0.35 * r[j]!;
      }
    }
    rack.processSends(sends[0]!, sends[1]!, sends[2]!, sends[3]!, sends[4]!, sends[5]!, l, r, 0, n);
    rack.processMaster(l, r, 0, n);
    audio.left.set(l.subarray(0, n), i);
    audio.right.set(r.subarray(0, n), i);
    for (let j = 0; j < n; j++) {
      if (Math.max(Math.abs(l[j]!), Math.abs(r[j]!)) >= 10 ** (-90 / 20)) lastAboveFloor = i + j;
    }
    // At this tempo even a half-note echo arrives within one second.
    if (i >= input.left.length && i - lastAboveFloor > RATE * 1.05) {
      return { left: audio.left.subarray(0, i + n), right: audio.right.subarray(0, i + n) };
    }
  }
  return audio;
}

export function analyzeRack(setting: FxPreset, input: Stereo) {
  const audio = throughRack(setting, input);
  const signal = levels(audio);
  if (!Number.isFinite(signal.rms)) throw Error(setting.id + ' produced non-finite audio');
  const active = levels(audio, 0, Math.round(HOLD * RATE));
  return {
    id: setting.id, peak: signal.peak, rms: active.rms, width: active.width, ...envelope(audio, HOLD),
    early: spectrum(audio, 0.012), late: spectrum(audio, 0.3), tail: levels(audio, audio.left.length - RATE / 10).peak,
  };
}
