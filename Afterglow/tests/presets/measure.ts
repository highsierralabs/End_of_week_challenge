/** Offline patch measurements use a fixed performance and seed. Levels always include both channels. */
import { DRUM_LANES, MAX_BLOCK, type Instrument } from '../../src/contracts';
import { magnitudes } from '../../src/dsp/core/fft';
import { REGISTRY } from '../../src/dsp/registry';
import { type Preset } from '../../src/presets';

export const RATE = 48_000;
export const HOLD = 0.68;
const db = (amplitude: number) => 20 * Math.log10(Math.max(amplitude, 1e-12));

export interface Stereo {
  left: Float32Array;
  right: Float32Array;
}

export function stereo(seconds: number): Stereo {
  const frames = Math.round(seconds * RATE);
  return { left: new Float32Array(frames), right: new Float32Array(frames) };
}

function playRange(instrument: Instrument, audio: Stereo, from: number, to: number): void {
  for (let i = from; i < to; i += MAX_BLOCK) {
    instrument.process(audio.left, audio.right, i, Math.min(to, i + MAX_BLOCK));
  }
}

interface Stroke {
  at: number;
  pitches: number[];
  duration: number;
  velocity?: number;
}

function render(preset: Preset, strokes: Stroke[], seconds: number): Stereo {
  const instrument = REGISTRY.instruments[preset.kind].create(RATE, 1241);
  for (const [id, value] of Object.entries(preset.params)) instrument.setParam(id, value);
  instrument.setTempo(120);
  const events = strokes.flatMap(({ at, pitches, duration, velocity = 1 }) => [
    { frame: Math.round(at * RATE), pitches, velocity },
    { frame: Math.round((at + duration) * RATE), pitches, velocity: 0 },
  ]).sort((a, b) => a.frame - b.frame || a.velocity - b.velocity);
  const audio = stereo(seconds);
  let cursor = 0;
  for (const event of events) {
    playRange(instrument, audio, cursor, event.frame);
    for (const pitch of event.pitches) {
      if (event.velocity) instrument.noteOn(pitch, event.velocity);
      else instrument.noteOff(pitch);
    }
    cursor = event.frame;
  }
  playRange(instrument, audio, cursor, audio.left.length);
  return audio;
}

export function held(preset: Preset, pitch: number): Stereo {
  return render(preset, [{ at: 0, duration: HOLD, pitches: [pitch] }], HOLD + 2.5);
}

// Every kit sees the same groove. The last stroke includes both long cymbals to exercise their tails.
const drumStrokes: Stroke[] = [[0, 4], [4], [1, 2], [5], [0, 4], [3, 6], [1, 7], [8, 9, 10, 11]]
  .map((pitches, step) => ({ at: step / 8, duration: 0.08, pitches }));

export function phrase(preset: Preset, role = preset.roles[0]!) {
  let strokes: Stroke[];
  let seconds: number;
  switch (role) {
    case 'drums':
      return { audio: render(preset, drumStrokes, 4.9), seconds: 1, off: 0.955 };
    case 'bass':
      seconds = 0.5;
      strokes = [33, 45].map((p, i) => ({ at: i * 0.25, duration: 0.21, pitches: [p] }));
      break;
    case 'arp':
      seconds = 0.5;
      strokes = [60, 67, 72, 64].map((p, i) => ({ at: i / 8, duration: (preset.arp?.gate ?? 0.6) / 8, pitches: [p] }));
      break;
    case 'chords':
      seconds = 0.35;
      strokes = [{ at: 0, duration: 0.25, pitches: [57, 60, 64] }];
      break;
    default:
      seconds = HOLD;
      strokes = [{ at: 0, duration: HOLD, pitches: role === 'pad' ? [45, 60, 76] : [role === 'lead' ? 69 : 60] }];
  }
  return { audio: render(preset, strokes, seconds + 2.5), seconds, off: strokes.at(-1)!.at + strokes.at(-1)!.duration };
}

export function levels({ left, right }: Stereo, from = 0, to = left.length) {
  let powerL = 0, powerR = 0, sumL = 0, sumR = 0, cross = 0, peak = 0;
  for (let i = from; i < to; i++) {
    const l = left[i]!, r = right[i]!;
    powerL += l * l;
    powerR += r * r;
    sumL += l;
    sumR += r;
    cross += l * r;
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
  }
  const n = to - from;
  const covariance = cross - sumL * sumR / n;
  const norm = Math.sqrt(Math.max(0, (powerL - sumL * sumL / n) * (powerR - sumR * sumR / n)));
  return { peak: db(peak), rms: db(Math.sqrt((powerL + powerR) / (2 * n))), width: norm > 0 ? 1 - covariance / norm : 0 };
}

// A Hann-weighted mean removes DC before windowing narrow pulses. Energy fractions use squared
// magnitudes from both channels. Brightness uses the conventional magnitude-weighted centroid.
export function spectrum(audio: Stereo, at: number) {
  const n = 4096;
  const start = Math.round(at * RATE);
  const channels = [audio.left, audio.right].map(channel => {
    const window = Float64Array.from(channel.subarray(start, start + n));
    let weighted = 0;
    for (let i = 0; i < n; i++) weighted += window[i]! * (1 - Math.cos(2 * Math.PI * i / n));
    const mean = weighted / n;
    for (let i = 0; i < n; i++) window[i] = window[i]! - mean;
    return magnitudes(window, n);
  });
  let weight = 0, moment = 0, total = 0, low = 0, bass = 0, presence = 0, strongest = 0, maxPower = 0;
  for (let k = 1; k < n / 2; k++) {
    const hz = k * RATE / n;
    const power = channels[0]![k]! ** 2 + channels[1]![k]! ** 2;
    const magnitude = Math.sqrt(power);
    weight += magnitude;
    moment += magnitude * hz;
    total += power;
    if (hz < 120) low += power;
    if (hz < 250) bass += power;
    if (hz >= 1000 && hz <= 4000) presence += power;
    if (power > maxPower) {
      maxPower = power;
      strongest = hz;
    }
  }
  return { centroid: weight ? moment / weight : 0, low: total ? low / total : 0,
    bass: total ? bass / total : 0, presence: total ? presence / total : 0, strongest };
}

export function envelope(audio: Stereo, off: number, releaseFloorDb = -90) {
  const stop = Math.round(off * RATE);
  // A 5 ms peak envelope resolves fast attacks without timing individual zero crossings.
  const hop = Math.round(RATE * 0.005);
  const bins: number[] = [];
  for (let i = 0; i < stop; i += hop) bins.push(levels(audio, i, Math.min(stop, i + hop)).peak);
  const top = Math.max(...bins);
  const first = bins.findIndex(v => v >= top - 20);
  const nearTop = bins.findIndex(v => v >= top + db(0.9));
  let lastLoud = bins.length - 1;
  while (lastLoud >= 0 && bins[lastLoud]! < top - 20) lastLoud--;
  let last = stop - 1;
  const floor = 10 ** (releaseFloorDb / 20);
  for (let i = stop; i < audio.left.length; i++) {
    if (Math.max(Math.abs(audio.left[i]!), Math.abs(audio.right[i]!)) >= floor) last = i;
  }
  return { attack: (nearTop - first) * 5, decay: (lastLoud + 1) * 5, release: (last + 1 - stop) * 1000 / RATE };
}

export function analyze(preset: Preset) {
  const performance = phrase(preset);
  const drums = preset.kind === 'drums';
  // A4 is also the comparison input across roles. The same input keeps duplicate tests honest.
  const reference = drums ? performance.audio : held(preset, 69);
  const pitch = drums ? 0 : preset.roles[0] === 'bass' ? 33 : preset.roles[0] === 'lead' ? 69 : 60;
  const roleNote = pitch === 69 ? reference : held(preset, pitch);
  const early = spectrum(drums ? reference : roleNote, 0.012);
  const late = spectrum(drums ? reference : roleNote, drums ? 0.255 : 0.30);
  const roleEnv = envelope(roleNote, HOLD);
  const referenceLevel = levels(reference);
  const commonEnv = envelope(reference, drums ? performance.off : HOLD, referenceLevel.peak - 60);
  const commonEarly = spectrum(reference, 0.012);
  const commonLate = spectrum(reference, drums ? 0.255 : 0.30);
  const playing = levels(performance.audio, 0, Math.round(performance.seconds * RATE));
  const lanes = drums ? DRUM_LANES.map((_, p) => {
    const lane = render(preset, [{ at: 0, duration: 0.11, pitches: [p] }], 0.5);
    return { peak: levels(lane).peak, strongest: spectrum(lane, 0.008).strongest };
  }) : [];
  const all = levels(performance.audio);
  const noteLevel = levels(roleNote);
  const notePeaks = [noteLevel.peak, referenceLevel.peak];
  if (preset.roles.includes('bass')) notePeaks.push(levels(held(preset, 45)).peak);
  const peak = drums ? Math.max(...lanes.map(l => l.peak)) : Math.max(...notePeaks);
  const phraseRelease = envelope(performance.audio, performance.off).release;
  // A non-finite sample poisons the RMS even if it occurs in the last frame of the tail.
  if (![all.rms, referenceLevel.rms, noteLevel.rms].every(Number.isFinite)) throw Error(preset.id + ' produced non-finite audio');
  return {
    id: preset.id, peak, rms: playing.rms, width: playing.width, early, late, ...roleEnv, lanes,
    release: drums ? phraseRelease : roleEnv.release, phraseRelease,
    tail: levels(performance.audio, performance.audio.left.length - RATE / 10).peak,
    noteTail: levels(roleNote, roleNote.left.length - RATE / 10).peak,
    vector: [Math.log2(commonEarly.centroid), Math.log2(commonLate.centroid), commonEarly.low, commonLate.low,
      commonEnv.attack / 1000, commonEnv.decay / 1000, commonEnv.release / 1000, levels(reference, 0, Math.round(HOLD * RATE)).width],
  };
}
