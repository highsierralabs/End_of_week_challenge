import {amplitudeAt} from '../recorder.js';

/** Hz. Both voices are rendered at the strip's original timescale. */
export const pitches = [330, 550];
export const voiceLevel = .20;

export function channelWeights(mode) {
  if (mode === 'a') return [1, 0];
  if (mode === 'b') return [0, 1];
  if (mode === 'both') return [1, 1];
  throw new RangeError('Unknown listening channel.');
}

/** @param {import('../types.js').Slip} slip @param {number} sampleRate */
export function renderVoices(slip, sampleRate) {
  if (!Number.isFinite(sampleRate) || sampleRate < 2200) throw new RangeError('Unsupported playback sample rate.');
  const frames = Math.max(2, Math.round(slip.durationMs * sampleRate / 1000));
  const fadeFrames = Math.min(Math.round(.004 * sampleRate), Math.floor(frames / 2));
  return slip.channels.map((channel, i) => {
    const signal = new Float32Array(frames);
    const phaseStep = 2 * Math.PI * pitches[i] / sampleRate;
    for (let frame = 0; frame < frames; frame++) {
      const fraction = frame / (frames - 1);
      const amplitude = amplitudeAt(channel.samples, fraction);
      const taper = Math.min(1, frame / fadeFrames, (frames - 1 - frame) / fadeFrames);
      signal[frame] = voiceLevel * amplitude * taper * Math.sin(phaseStep * frame);
    }
    return signal;
  });
}
