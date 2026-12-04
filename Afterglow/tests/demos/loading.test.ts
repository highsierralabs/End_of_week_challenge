/** Keep startup and ordinary generation free of offline rendering. The measured path is explicitly opt-in. */
import { expect, test, vi } from 'vitest';
import { type Song } from '../../src/contracts';

const { measure } = vi.hoisted(() => ({ measure: vi.fn((song: Song) => song) }));
vi.mock('../../src/demos/mixdown', () => ({ automix: measure }));

test('opening the picker or starting a normal new song does not need the mixdown engine', async () => {
  const { DEMOS, newSong } = await import('../../src/demos');
  DEMOS.forEach(d => expect(d.song.title).toBe(d.title));
  const opts = { seed: 0, style: 'outrun' as const };
  newSong(opts);
  expect(measure).toHaveBeenCalledTimes(0);
  newSong({ ...opts, automix: true });
  expect(measure).toHaveBeenCalledTimes(1);
});
