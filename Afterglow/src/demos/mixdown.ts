/** Measures short performances through the playback engine. All gains refer to stereo RMS. */
import { type DspRegistry, type RenderResult, type Song, type TrackRole } from '../contracts';
import { renderSong } from '../dsp/engine';

const targets: Record<TrackRole, number> = { drums: 0, bass: -3, chords: -9, pad: -12, arp: -10, lead: -5, keys: -8, fx: -12 };
const sampleRate = 48000;

export function levels(render: RenderResult, start = 0, end = render.left.length) {
  let powerL = 0, powerR = 0, sumL = 0, sumR = 0, peak = 0;
  for (let i = start; i < end; i++) {
    const l = render.left[i]!, r = render.right[i]!;
    powerL += l * l;
    powerR += r * r;
    sumL += l;
    sumR += r;
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
  }
  const frames = end - start;
  return { rms: 10 * Math.log10((powerL + powerR) / (2 * frames)), peak: 20 * Math.log10(peak),
    left: Math.sqrt(powerL / frames), right: Math.sqrt(powerR / frames),
    dc: Math.max(Math.abs(sumL), Math.abs(sumR)) / frames };
}

/** Observe the real master meter while renderSong drains its frames. Keep the samples from that same pass. */
export function meteredRender(song: Song, registry: DspRegistry, tail = 0) {
  let sum = 0, count = 0;
  const metered: DspRegistry = { ...registry, fx: { ...registry.fx, create(sr, seed) {
    const rack = registry.fx.create(sr, seed);
    const read = rack.gainReduction.bind(rack);
    rack.gainReduction = () => {
      const reduction = read();
      sum += reduction;
      count++;
      return reduction;
    };
    return rack;
  } } };
  const audio = renderSong(song, metered, { sampleRate, tail });
  return { audio, reduction: count ? -sum / count : 0 };
}

export function excerpt(song: Song, index: number): Song {
  const section = song.sections[index]!;
  return { ...song, sections: [{ ...section, bars: Math.min(4, section.bars) }] };
}

function loudestExcerpt(song: Song, registry: DspRegistry) {
  const seen = new Set<string>();
  let loudest = -Infinity, index = 0;
  for (const [i, section] of song.sections.entries()) {
    const part = excerpt(song, i);
    const key = JSON.stringify([part.sections[0]!.bars, section.clips]);
    if (seen.has(key)) continue;
    seen.add(key);
    const audio = renderSong(part, registry, { sampleRate, tail: 0 });
    const { rms } = levels(audio);
    if (rms > loudest) { loudest = rms; index = i; }
  }
  return index;
}

export function soloLevels(part: Song, registry: DspRegistry, index: number) {
  const tracks = part.tracks.map((t, i) => ({ ...t, mix: { ...t.mix, mute: i !== index, solo: false } }));
  return levels(renderSong({ ...part, tracks }, registry, { sampleRate, tail: 0 }));
}

const fader = (db: number) => Math.max(-60, Math.min(6, Math.round(db * 10) / 10));

export function automix(song: Song, registry: DspRegistry): Song {
  if (!song.sections.length) return song;
  const index = loudestExcerpt(song, registry);
  const part = excerpt(song, index);
  const measurements = song.tracks.map((track, i) => {
    // A counterline can be absent from the climax. Measure it at its first assigned entrance.
    const section = part.sections[0]!.clips[track.id] ? index : song.sections.findIndex(s => s.clips[track.id]);
    if (section < 0 || track.mix.mute || track.mix.gain <= -60) return undefined;
    return soloLevels(section === index ? part : excerpt(song, section), registry, i);
  });
  // A quiet kit might reach its fader stop first. All the other targets follow that attainable level.
  let reference = -19;
  for (const [i, t] of song.tracks.entries()) {
    const rms = measurements[i]?.rms;
    if (t.role === 'drums' && rms !== undefined && Number.isFinite(rms)) {
      reference = Math.min(reference, rms + 6 - t.mix.gain);
    }
  }
  const tracks = song.tracks.map((track, i) => {
    const measured = measurements[i];
    if (!measured || !Number.isFinite(measured.rms)) return track;
    const gain = fader(track.mix.gain + reference + targets[track.role] - measured.rms);
    return { ...track, mix: { ...track.mix, gain } };
  });
  const mixed = { ...song, tracks };
  const measured = meteredRender(excerpt(mixed, index), registry);
  const { peak, rms } = levels(measured.audio);
  if (!Number.isFinite(rms)) return mixed;
  // Trim after the strips so a fader at its stop still follows the common level change.
  const trim = Math.min(-16 - rms, 1.7 - peak);
  const master = Math.max(-24, Math.min(12, Math.round(((song.fx['master.gain'] ?? 0) + trim) * 10) / 10));
  const balanced = { ...mixed, fx: { ...mixed.fx, 'master.gain': master } };
  const check = meteredRender(excerpt(balanced, index), registry);
  // Lower the strips together if the combined compressor and limiter are working too hard.
  if (check.reduction <= 3) return balanced;
  return { ...balanced, tracks: tracks.map(t => t.mix.mute || t.mix.gain <= -60 ? t :
    { ...t, mix: { ...t.mix, gain: fader(t.mix.gain - check.reduction) } }) };
}
