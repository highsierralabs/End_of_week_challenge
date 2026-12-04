/**
 * A readable rehearsal score beside the eight-bar arrangement that uses these
 * players. Each dot on a drum row is one silent sixteenth for that lane.
 */
import { expect, test } from 'vitest';
import { CHORD_SUFFIX, DRUM_LANES, NOTE_NAMES, TICKS_PER_BAR, TICKS_PER_STEP, pitchName, type Note } from '../../src/contracts';
import {
  STYLES, composeArp, composeBass, composeChords, composeDrums, composeLead, composePad,
  composeProgression, composeSong, type PartContext, type SongSketch, type StyleId,
} from '../../src/composer';

function barNotes(notes: Note[], bar: number): Note[] {
  return notes.filter(n => Math.floor(n.t / TICKS_PER_BAR) === bar);
}

function line(notes: Note[]): string {
  return notes.map(n => (n.t % TICKS_PER_BAR / TICKS_PER_STEP) + '=' + pitchName(n.p) + '/' + n.d).join(' ');
}

function stacks(notes: Note[]): string {
  const attacks = [...new Set(notes.map(n => n.t))];
  return attacks.map(t => (t % TICKS_PER_BAR / TICKS_PER_STEP) + '=' +
    notes.filter(n => n.t === t).map(n => pitchName(n.p)).join('+')).join(' ');
}

function kit(notes: Note[]): string {
  return DRUM_LANES.flatMap((lane, p) => {
    const row = Array<string>(16).fill('.');
    for (const n of notes.filter(n => n.p === p)) {
      row[n.t % TICKS_PER_BAR / TICKS_PER_STEP] = n.v >= 110 ? 'X' : n.v < 70 ? 'g' : 'x';
    }
    return row.some(c => c !== '.') ? [lane + ' ' + row.join('')] : [];
  }).join('  ');
}

function score(style: StyleId): string {
  const seed = 1986;
  const song = composeSong({ seed, style, bars: 8 });
  const opts = { seed, style, bars: 8, key: song.key };
  const ctx: PartContext = { ...opts, energy: 0.82, chords: composeProgression(opts) };
  const drums = composeDrums({ ...ctx, fill: true });
  const bass = composeBass(ctx);
  const keys = composeChords(ctx);
  const pad = composePad(ctx);
  const arp = composeArp(ctx);
  const lead = composeLead(ctx);
  const rows = [
    STYLES[style].label + ' | ' + song.title + ' | ' + NOTE_NAMES[song.key.root] + ' ' + song.key.scale + ' | ' + song.bpm + ' bpm',
    song.sections.map(s => s.name + ' ' + s.bars + ' (' + Object.keys(s.parts).join(', ') + ')').join(' > '),
    'Arrangement | onsets in sixteenths from 0 | /duration in ticks | arp ' + arp.arp.mode + ' every ' + arp.arp.rate + ' ticks',
  ];
  let songBar = 1;
  for (const section of song.sections) {
    for (let local = 0; local < section.bars; local++) {
      const changes = section.chords.filter(c => Math.floor(c.at / 16) === local)
        .map(c => NOTE_NAMES[c.root] + CHORD_SUFFIX[c.quality] + ' @' + c.at % 16);
      rows.push('Bar ' + songBar++ + ' | ' + section.name + ' | ' + changes.join('  '));
      for (const [role, part] of Object.entries(section.parts)) {
        const bar = barNotes(part, local);
        const notation = role === 'drums' ? kit(bar) : role === 'lead' || role === 'bass' ? line(bar) : stacks(bar);
        rows.push('  ' + role + ' ' + notation);
      }
    }
  }
  rows.push('Full ensemble study | eight continuous bars to follow the motif, inversions and pickups');
  for (let bar = 0; bar < 8; bar++) {
    const changes = ctx.chords.filter(c => Math.floor(c.at / 16) === bar)
      .map(c => NOTE_NAMES[c.root] + CHORD_SUFFIX[c.quality] + ' @' + (c.at % 16));
    rows.push('Study ' + (bar + 1) + ' | ' + changes.join('  '), '  ' + kit(barNotes(drums, bar)),
      '  bass ' + line(barNotes(bass, bar)), '  lead ' + line(barNotes(lead, bar)),
      '  chords ' + stacks(barNotes(keys, bar)), '  pad ' + stacks(barNotes(pad, bar)) + '  arp ' + stacks(barNotes(arp.notes, bar)));
  }
  return rows.join('\n');
}

for (const style of Object.keys(STYLES) as StyleId[]) {
  test('prints eight readable bars of ' + style, () => {
    const printed = score(style);
    expect(printed.match(/^Bar /gm)).toHaveLength(8);
    console.log(printed);
  });
}

/** Show the arrangement and sounding chorus together so bar numbers refer to the same part. */
function rehearsal(song: SongSketch, seed: number): string[] {
  const chorus = song.sections.find(s => s.name === 'Chorus')!;
  const rows = [song.title + ' | seed ' + seed + ' | ' + NOTE_NAMES[song.key.root] + ' ' + song.key.scale + ' | ' + song.bpm + ' bpm'];
  for (const s of song.sections) {
    rows.push(s.name + ' ' + s.bars + ' | ' + Object.keys(s.parts).join(' '));
  }
  while (rows.length < 11) rows.push('');
  for (let bar = 0; bar < chorus.bars; bar++) {
    const changes = chorus.chords.filter(c => Math.floor(c.at / 16) === bar);
    rows.push('Chorus ' + (bar + 1) + ' | ' + changes.map(c => NOTE_NAMES[c.root] + CHORD_SUFFIX[c.quality]).join(' > '));
    const drums = barNotes(chorus.parts.drums!, bar);
    for (const lane of ['kick', 'snare', 'clap', 'tomMid', 'hatClosed'] as const) {
      rows.push('  ' + lane.padEnd(6) + kit(drums.filter(n => DRUM_LANES[n.p] === lane)).slice(lane.length + 1));
    }
    for (const role of ['bass', 'lead'] as const) rows.push('  ' + role + ' ' + line(barNotes(chorus.parts[role]!, bar)));
    const comp = chorus.parts.chords ?? chorus.parts.keys!;
    rows.push('  comp ' + stacks(barNotes(comp, bar)).split(' ').join('  '));
  }
  return rows;
}

for (const style of Object.keys(STYLES) as StyleId[]) {
  test('prints two ' + style + ' scores side by side', () => {
    const first = composeSong({ style, seed: 1986 });
    const entrance = (s: SongSketch) => Object.keys(s.sections[0]!.parts).join();
    const backbeat = (s: SongSketch) => s.sections.find(section => section.name === 'Chorus')!.parts.drums!
      .filter(n => n.t < TICKS_PER_BAR && ['snare', 'clap', 'tomMid'].includes(DRUM_LANES[n.p]!)).map(n => [n.t, n.p].join('/')).join();
    let seed = 0, second = composeSong({ style, seed });
    while (seed < 49 && (entrance(second) === entrance(first) || backbeat(second) === backbeat(first))) {
      second = composeSong({ style, seed: ++seed });
    }
    expect(entrance(second)).not.toEqual(entrance(first));
    expect(backbeat(second)).not.toEqual(backbeat(first));
    const a = rehearsal(first, 1986), b = rehearsal(second, seed);
    const width = Math.max(...a.map(s => s.length)) + 2;
    console.log(Array.from({ length: Math.max(a.length, b.length) }, (_, i) =>
      (a[i] ?? '').padEnd(width) + ' | ' + (b[i] ?? '')).join('\n'));
  });
}
