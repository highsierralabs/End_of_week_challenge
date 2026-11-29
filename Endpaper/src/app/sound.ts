// Loads the audio engine only when the visitor first asks for sound, so the page opens without
// it and still works if it cannot be had.

import { type AudioEngine, type AudioOptions } from '../audio/api';

const engines = import.meta.glob<{ createAudio: (o?: AudioOptions) => AudioEngine }>('../audio/engine.ts');

export async function loadAudio(options: AudioOptions): Promise<AudioEngine | null> {
  const load = Object.values(engines)[0];
  if (!load) return null;
  const mod = await load();
  return mod.createAudio(options);
}
