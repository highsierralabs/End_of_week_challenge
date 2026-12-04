/**
 * A band chooses an entrance, a middle eight and an exit before writing its parts.
 * Section names identify reusable performances. Each entry or cut is local to one clip.
 */
import { DRUM_LANES, MAX_SECTIONS, TICKS_PER_BAR, type Note, type TrackRole } from '../contracts';
import { type Rng } from './rng';
import { type StyleId } from './styles';

export const energy = { Intro: 0.25, Verse: 0.53, Build: 0.78, Chorus: 0.91,
  'Final chorus': 1, Break: 0.32, 'Half-time': 0.48, Outro: 0.36 };
export type SectionName = keyof typeof energy;
type Entrance = 'arp' | 'pulse' | 'swell' | 'hook';
const entrances: Record<StyleId, Entrance[]> = {
  outrun: ['pulse', 'pulse', 'arp', 'hook'], dreamwave: ['swell', 'swell', 'arp', 'hook'],
  darksynth: ['pulse', 'pulse', 'swell', 'arp'], nightdrive: ['hook', 'pulse', 'swell', 'hook'],
  arcade: ['arp', 'hook', 'arp', 'pulse'],
};

export function arrange(style: StyleId, rng: Rng) {
  const entrance = rng.pick(entrances[style]);
  const comp: TrackRole = style === 'dreamwave' || style === 'nightdrive' ? 'keys' : 'chords';
  const intro: TrackRole[] = entrance === 'pulse' ? ['drums', 'bass']
    : [entrance === 'swell' ? 'pad' : entrance === 'hook' ? comp : 'arp'];
  const drop = rng.pick<TrackRole[]>([['pad', 'lead'], ['bass', 'pad', 'lead'], ['arp', 'pad', 'lead']]);
  const exit = rng.pick<TrackRole>(['pad', 'arp', comp]);
  const lift = rng.pick<TrackRole>(['arp', 'pad']);
  const roles: Record<SectionName, TrackRole[]> = {
    Intro: intro, Verse: ['drums', 'bass', comp, 'lead'],
    Build: ['drums', 'bass', comp, 'arp', 'pad'],
    Chorus: ['drums', 'bass', comp, 'lead', lift === 'arp' ? 'pad' : 'arp'],
    'Final chorus': ['drums', 'bass', comp, 'lead', 'pad', 'arp'],
    Break: drop, 'Half-time': ['drums', comp, 'pad'], Outro: [exit, 'bass', 'drums'],
  };
  return { entrance, roles, exit };
}

export function formFor(target: number, rng: Rng): SectionName[] {
  if (target === 3) return ['Intro', 'Chorus', 'Chorus'];
  if (target === 4) return ['Intro', 'Chorus', 'Chorus', 'Final chorus'];
  if (target < 10) return ['Intro', 'Chorus', 'Chorus', 'Break', 'Final chorus', 'Outro'];
  const shapes: SectionName[][] = [
    ['Intro', 'Verse', 'Build', 'Chorus', 'Verse', 'Chorus', 'Break', 'Final chorus', 'Outro'],
    ['Intro', 'Chorus', 'Verse', 'Chorus', 'Break', 'Build', 'Final chorus', 'Outro'],
    ['Intro', 'Verse', 'Chorus', 'Half-time', 'Build', 'Chorus', 'Break', 'Final chorus', 'Outro'],
    ['Intro', 'Verse', 'Chorus', 'Break', 'Chorus', 'Build', 'Final chorus', 'Outro'],
  ];
  const form = rng.pick(shapes).slice();
  while (form.length * 8 < target && form.length < MAX_SECTIONS) {
    form.splice(form.length - 2, 0, ...(['Verse', 'Build', 'Chorus', 'Break'] as const).slice(0, MAX_SECTIONS - form.length));
  }
  return form;
}

/** Place attacks and releases in the arrangement after each player has written a continuous part. */
export function stage(notes: Note[], name: SectionName, role: TrackRole, bars: number, exit: TrackRole): Note[] {
  const length = bars * TICKS_PER_BAR;
  const boundary = (fraction: number) => bars === 1 ? Math.floor(fraction * 4) * 24
    : Math.floor(fraction * bars) * TICKS_PER_BAR;
  if (role === 'drums' && name === 'Half-time') {
    const kit = notes.filter(n => {
      const lane = DRUM_LANES[n.p];
      return lane !== 'snare' && lane !== 'clap' && !(lane === 'kick' && n.t % TICKS_PER_BAR === 48);
    });
    for (let bar = 0; bar < bars; bar++) kit.push({ p: DRUM_LANES.indexOf('snare'), t: bar * TICKS_PER_BAR + 48, d: 6, v: 118 });
    return kit.sort((a, b) => a.t - b.t || a.p - b.p);
  }
  if (role === 'drums' && name === 'Chorus' && !notes.some(n => n.t === 0 && DRUM_LANES[n.p] === 'crash')) {
    const landing = { p: DRUM_LANES.indexOf('crash'), t: 0, d: 6, v: 113 };
    return [...notes, landing].sort((a, b) => a.t - b.t || a.p - b.p);
  }
  if (name === 'Intro' && (role === 'drums' || role === 'bass')) {
    // Establish the pulse with kick and closed hat. The bass and backbeat answer halfway through.
    return notes.filter(n => n.t >= length / 2 || (role === 'drums' &&
      (DRUM_LANES[n.p] === 'kick' || DRUM_LANES[n.p] === 'hatClosed')))
      .map(n => ({ ...n, v: Math.round(n.v * (0.65 + 0.25 * n.t / length)) }));
  }
  if (role === 'pad' && name === 'Intro') {
    // Fan the opening chord from the bottom up, then let the following chords arrive together.
    return notes.map((n, i) => {
      const delay = n.t === 0 ? Math.min(i * 6, n.d - 1) : 0;
      return { ...n, t: n.t + delay, d: n.d - delay, v: n.v - 13 + Math.round(22 * n.t / length) };
    });
  }
  if (name === 'Build') {
    const entry = role === 'bass' ? 0.25 : role === 'chords' || role === 'keys' ? 0.5 : role === 'arp' ? 0.75 : 0;
    // Let sustained voices join mid-chord when a one-bar build crosses an entrance.
    const at = boundary(entry);
    return notes.filter(n => n.t + n.d > at).map(n => {
      const t = Math.max(n.t, at);
      return { ...n, t, d: n.t + n.d - t, v: Math.max(1, n.v - Math.round(16 * (1 - t / length))) };
    });
  }
  if (name === 'Outro') {
    const cut = role === exit ? length : boundary(role === 'drums' ? 0.5 : 0.75) || length / 2;
    return notes.filter(n => n.t < cut).map(n => ({ ...n, d: Math.min(n.d, cut - n.t),
      v: Math.max(1, n.v - Math.round(14 * n.t / length)) }));
  }
  return notes;
}
