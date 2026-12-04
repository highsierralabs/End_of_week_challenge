/** The picker reads the catalog immediately. Expand each stored score only when its song is opened. */
import { type StyleId } from '../composer';
import { type Song } from '../contracts';
import { unpackSong } from '../state/codec';
import slant from './songs/slant-light.json';
import water from './songs/water-folds.json';
import kiln from './songs/kiln-steps.json';
import pocket from './songs/pocket-kite.json';
import windows from './songs/passing-windows.json';
import tin from './songs/tin-procession.json';

export { STYLES } from '../composer';
export { buildSong, newSong } from './build';
export { automix } from './mixdown';

export interface DemoInfo { id: string; title: string; blurb: string; style: StyleId; bpm: number; song: Song }

function demo(data: { n: string; b: number }, style: StyleId, blurb: string): DemoInfo {
  let cached: Song | undefined;
  return { id: data.n.toLowerCase().replaceAll(' ', '-'), title: data.n, bpm: data.b, style, blurb,
    get song() {
      if (!cached) {
        const song = unpackSong(data);
        if (!song) throw new Error('Invalid stored demo: ' + data.n);
        cached = song;
      }
      return cached;
    },
  };
}

export const DEMOS: readonly DemoInfo[] = [
  demo(slant, 'outrun', 'An octave bass catches the falling hook as the drums come in.'),
  demo(water, 'dreamwave', 'Soft piano fills the spaces between long, rising notes.'),
  demo(kiln, 'darksynth', 'A low clipped pulse presses against a heavy snare.'),
  demo(pocket, 'arcade', 'Quick bright stabs send a high climbing phrase into flight.'),
  demo(windows, 'nightdrive', 'A swung bass drops away for a long drifting middle passage.'),
  demo(tin, 'nightdrive', 'Glass bells and a gated half-time backbeat trade short answers.'),
];
