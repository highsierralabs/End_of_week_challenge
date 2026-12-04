/** These tables use real registry renders. Keep the same notes across comparisons and leave DSP tolerance. */
import { beforeAll, expect, it } from 'vitest';
import { findPreset, FX_PRESETS, PRESETS } from '../../src/presets';
import { analyze, held, levels, phrase, RATE } from './measure';
import { analyzeRack } from './measure-rack';

const measured = new Map<string, ReturnType<typeof analyze>>();
const racks: ReturnType<typeof analyzeRack>[] = [];
beforeAll(() => {
  for (const p of PRESETS) measured.set(p.id, analyze(p));
  const rackInput = held(findPreset('hollow-reed')!, 57);
  for (const setting of FX_PRESETS) racks.push(analyzeRack(setting, rackInput));
}, 120_000);

it('prints the library measurement table', () => {
  const lines = ['id                peak    rms atkMs relMs  earlyHz lateHz <120% <250%  width decayMs'];
  for (const m of [...measured.values(), ...racks]) {
    lines.push(m.id.padEnd(17) + [
      m.peak.toFixed(1), m.rms.toFixed(1), m.attack, Math.round(m.release), Math.round(m.early.centroid),
      Math.round(m.late.centroid), (m.early.low * 100).toFixed(1), (m.early.bass * 100).toFixed(1),
      m.width.toFixed(3), m.decay,
    ].map(v => String(v).padStart(7)).join(''));
  }
  console.log(lines.join('\n'));
});

it.each(PRESETS)('$name meets the note headroom, phrase level and tail targets', p => {
  const m = measured.get(p.id)!;
  expect(m.peak).toBeGreaterThan(-18);
  expect(m.peak).toBeLessThan(-3);
  expect(m.rms).toBeGreaterThan(-24);
  expect(m.tail).toBeLessThan(-90);
  expect(m.noteTail).toBeLessThan(-90);
  expect(Math.max(m.release, m.phraseRelease)).toBeLessThan(12_000);
});

const plucks = new Set(['pocket-spring', 'pin-drop', 'felt-pick', 'little-clapper', 'wood-knot', 'thumb-string', 'bridge-string']);
const roleProbes = PRESETS.filter(p => plucks.has(p.id) || p.roles.some(r => ['bass', 'pad', 'lead', 'arp', 'drums'].includes(r)));
it.each(roleProbes)('$name has the envelope and spectrum of its role', p => {
  const m = measured.get(p.id)!;
  if (p.roles.includes('bass')) {
    expect(Math.min(m.early.bass, m.late.bass)).toBeGreaterThan(0.4);
  }
  if (p.roles.includes('pad')) {
    expect(m.attack).toBeGreaterThan(80);
    expect(m.width).toBeGreaterThan(0.015);
  }
  if (plucks.has(p.id)) expect(m.decay).toBeLessThanOrEqual(600);
  if (p.roles.includes('lead')) {
    expect((m.early.centroid + m.late.centroid) / 2).toBeGreaterThan(900);
    expect(Math.max(m.early.presence, m.late.presence)).toBeGreaterThan(0.015);
  }
  if (p.roles.includes('arp')) expect(m.decay <= 600 || (p.arp?.on && p.arp.gate! <= 0.65 && m.release < 150)).toBe(true);
  if (p.kind === 'drums') {
    for (const lane of m.lanes) {
      expect(lane.peak).toBeGreaterThan(-18);
      expect(lane.peak).toBeLessThan(-3);
    }
    for (const lane of m.lanes.slice(1)) expect(lane.strongest).toBeGreaterThan(m.lanes[0]!.strongest);
  }
});

it('resolves the advertised changes in brightness, bass weight and drum decay', () => {
  const get = (id: string) => measured.get(id)!;
  expect(get('updraft').late.centroid).toBeGreaterThan(get('updraft').early.centroid * 2);
  expect(get('loose-coil').late.centroid).toBeLessThan(get('loose-coil').early.centroid * 0.8);
  expect(get('well-bottom').early.low).toBeGreaterThan(0.90);
  expect(get('split-tooth').early.centroid).toBeGreaterThan(get('well-bottom').early.centroid * 2);
  expect(get('bright-hammers').early.centroid).toBeGreaterThan(get('felt-tines').early.centroid * 1.5);
  expect(get('long-floor').decay).toBeGreaterThan(get('cut-paper').decay * 2);
});

it('renders distinct, level-matched rack settings within the level and silence limits', () => {
  const rms = racks.map(r => r.rms);
  expect(Math.max(...rms) - Math.min(...rms)).toBeLessThan(4);
  for (const [i, row] of racks.entries()) {
    expect(row.peak, row.id).toBeGreaterThan(-18);
    expect(row.peak, row.id).toBeLessThan(-3);
    expect(row.rms, row.id).toBeGreaterThan(-24);
    expect(row.tail, row.id).toBeLessThan(-90);
    expect(row.release, row.id).toBeLessThan(12_000);
    for (const other of racks.slice(i + 1)) {
      expect(Math.max(Math.abs(row.release - other.release) / 1000, Math.abs(row.width - other.width),
        Math.abs(Math.log2(row.late.centroid / other.late.centroid))), row.id + ' / ' + other.id).toBeGreaterThan(0.08);
    }
  }
});

it('matches levels across all instruments tagged for each role', () => {
  const lines = ['role    minRms maxRms spreadDb'];
  for (const role of new Set(PRESETS.flatMap(p => p.roles))) {
    const rms = PRESETS.filter(p => p.roles.includes(role)).map(p => {
      if (p.roles[0] === role) return measured.get(p.id)!.rms;
      const { audio, seconds } = phrase(p, role);
      return levels(audio, 0, Math.round(seconds * RATE)).rms;
    });
    expect(Math.max(...rms) - Math.min(...rms), role).toBeLessThan(4);
    lines.push(role.padEnd(7) + [Math.min(...rms), Math.max(...rms), Math.max(...rms) - Math.min(...rms)]
      .map(value => value.toFixed(2).padStart(7)).join(''));
  }
  console.log(lines.join('\n'));
});

it('separates every pair of sounds on the same instrument using a common performance', () => {
  // Maximum coordinate difference in octaves, energy fraction, seconds, or stereo width.
  // Gain is deliberately absent so two level trims of one patch cannot count as two sounds.
  for (const [i, a] of PRESETS.entries()) {
    const va = measured.get(a.id)!.vector;
    for (const b of PRESETS.slice(i + 1).filter(p => p.kind === a.kind)) {
      const vb = measured.get(b.id)!.vector;
      const distance = Math.max(...va.map((x, j) => Math.abs(x - vb[j]!)));
      expect(distance, a.id + ' / ' + b.id).toBeGreaterThan(0.08);
    }
  }
});
