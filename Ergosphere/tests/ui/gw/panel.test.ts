// The wave panel's plug-in file, its note, and the words it writes (plan T27), with a fake
// history: the read-out, the remnant card with T24's numbers unmodified and T09's published
// values, and the text alternative of the plots.
import { describe, expect, it } from 'vitest';
import { type Dimension, SIM_TIME_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { notes as allNotes } from '../../../src/registry/notes';
import { DETECTOR_BANDS, bandsAt } from '../../../src/ui/gw/bands';
import { MILKY_WAY_ESCAPE_KMS } from '../../../src/ui/gw/model';
import { notes } from '../../../src/ui/gw/notes';
import { panels } from '../../../src/ui/gw/panel';
import { readout } from '../../../src/ui/gw/text';
import { isIconName } from '../../../src/ui/kit/icons';
import { GW_SYSTEM_ID } from '../../../src/sim/systems/gw/wire';
import { MERGER_ID } from '../../../src/sim/systems/merger/wire';
import { circularPair, fakeGw, fakeMerger, fakeSnapshot, fakeSummary } from './fixtures';

const format = (v: number, d: Dimension, digits = 4) => `${Number(v.toPrecision(digits))} ${d}`;
const gw150914 = KNOWN_HOLES.find((h) => h.id === 'gw150914')!;

describe('the wave panel definition', () => {
  it('is one panel with the id the tour and missions use, docked at the bottom', () => {
    expect(panels).toHaveLength(1);
    expect(panels[0]).toMatchObject({ id: 'waves', title: 'Waves', dock: 'bottom' });
    expect(isIconName(panels[0]!.icon ?? '')).toBe(true);
    expect(typeof panels[0]!.component).toBe('function');
  });

  it('has its note in the build, complete, and links only to notes that exist', () => {
    const ids = new Set(allNotes.map((n) => n.id));
    for (const id of ['waves-panel', 'waves-history', 'merger-remnant']) expect(ids.has(id)).toBe(true);
    const note = notes[0]!;
    expect(note.approximations.length).toBeGreaterThan(4);
    for (const s of note.sources) expect(s.doi ?? s.arxiv ?? s.url).toBeTruthy();
    // The bands and the escape speed the note quotes are the ones the code uses.
    expect(note.body).toContain('about 10 Hz');
    expect(DETECTOR_BANDS.find((b) => b.id === 'ground')!.fMin).toBe(10);
    expect(DETECTOR_BANDS.find((b) => b.id === 'space')!.fMin).toBe(1e-4);
    expect(note.body).toContain(`about ${MILKY_WAY_ESCAPE_KMS} km/s`);
  });

  it('places frequencies in the detector bands', () => {
    expect(bandsAt(150)[0]?.id).toBe('ground');
    expect(bandsAt(3e-3)[0]?.id).toBe('space');
    expect(bandsAt(3.17e-8)[0]?.id).toBe('pta');
    expect(bandsAt(1)).toEqual([]);
  });
});

describe('the read-out', () => {
  const m1 = 35.6;
  const m2 = 30.6;
  const a = 15 * (m1 + m2);
  const omega = Math.sqrt((m1 + m2) / (a * a * a));

  it('describes an inspiral with its numbers and the published peak strain beside ours', () => {
    const snap = fakeSnapshot(circularPair(m1, m2, a), 0, { [GW_SYSTEM_ID]: fakeGw(2 * omega, 1e-4), [MERGER_ID]: fakeMerger() });
    const r = readout({ snapshot: snap, gw: fakeGw(2 * omega, 1e-4), merger: fakeMerger(), distance: 9e21, peak: 1.87e-21, known: gw150914, format });
    expect(r.idle).toBe(false);
    expect(r.status).toMatch(/^Inspiral/);
    const labels = r.rows.map((x) => x.label);
    for (const l of ['Wave frequency', 'Orbital period', 'Separation', 'Time to merger', 'Chirp mass', 'Radiated power', 'Peak strain', 'Light travel time']) expect(labels).toContain(l);
    const f = r.rows.find((x) => x.label === 'Wave frequency')!;
    expect(f.note).toMatch(/ground-based/);
    const peak = r.rows.find((x) => x.label === 'Peak strain')!;
    expect(peak.value).toBe('1.9 × 10⁻²¹');
    // Abbott et al. 2016, abstract: a peak strain of 1.0 x 10^-21.
    expect(peak.note).toContain('published 1 × 10⁻²¹');
    expect(r.rows.find((x) => x.label === 'Separation')!.value).toBe('15 gravitational radii');
    // The text alternative names the three things the plan asks for.
    expect(r.summary).toMatch(/^Peak strain 1\.9 × 10⁻²¹, wave frequency \d.* Hz, about .* to the merger\.$/);
  });

  it('says when nothing is merging, and still shows the faint wave', () => {
    const snap = fakeSnapshot(circularPair(1, 9.5e-4, 1.1e9, 'star'));
    const r = readout({ snapshot: snap, gw: fakeGw(1e-10, 1e-30), merger: fakeMerger(), distance: 1e10, peak: 3e-30, known: null, format });
    expect(r.idle).toBe(true);
    expect(r.status).toMatch(/^No merging pair here/);
    expect(r.rows.find((x) => x.label === 'Time to merger')).toBeUndefined();
    expect(r.remnant).toBeNull();
  });

  it('shows the remnant card with T24\'s numbers unmodified and T09\'s published values', () => {
    const s = fakeSummary();
    const merger = fakeMerger({ last: s });
    const snap = fakeSnapshot([{ id: 'primary', mass: s.remnant.mass, pos: [0, 0, 0], vel: [0, 0, 0] }], 2000);
    const r = readout({ snapshot: snap, gw: fakeGw(s.ringdownOmega, 0), merger, distance: 9e21, peak: 1.8e-21, known: gw150914, format });
    expect(r.remnant).not.toBeNull();
    const rows = Object.fromEntries(r.remnant!.rows.map((x) => [x.label, x]));
    expect(rows['Mass out']!.value).toBe(format(s.remnant.mass, 'mass', 4));
    expect(rows['Mass out']!.note).toBe('published 63.1 (+3.4, −3.0) solar masses');
    expect(rows['Mass radiated']!.value).toBe('3.16 solar masses times c²');
    expect(rows['Final spin']!.value).toBe('0.683');
    expect(rows['Final spin']!.note).toBe('published 0.69 (+0.05, −0.04)');
    expect(rows['Kick']!.value).toBe('299.8 km/s'.replace('299.8', String(Number((s.kickSpeed * 299792.458).toPrecision(3)))));
    expect(rows['Kick']!.note).toMatch(/^slower than/);
    const ringHz = s.ringdownOmega / (2 * Math.PI * SIM_TIME_S);
    expect(rows['Ringdown']!.value).toContain(`${Number(ringHz.toPrecision(3))} Hz`);
    expect(rows['Peak power']!.note).toContain('published (3.6 ± 0.4) × 10⁵⁶ erg/s');
    expect(r.remnant!.flags).toEqual([]);
    expect(r.summary).toMatch(/the merger is over\.$/);
  });

  it('says what share of the energy the overtones carried, when T25 reports it (Rev 6)', () => {
    const s = fakeSummary();
    const ring = (l: number, m: number, ratio: number) => ({ l, m, omega: 0.5, tau: 12, ratio });
    // T25 Rev 5 measured 12.3 percent for GW190412 (tests/sim/systems/merger/scenarios.slow.test.ts).
    const withModes = { ...s, higherShare: 0.123, rings: [ring(2, 2, 1), ring(3, 3, 0.248), ring(2, 1, 0.1), ring(4, 4, 0.05)] };
    const r = readout({ snapshot: fakeSnapshot([]), gw: null, merger: fakeMerger({ last: withModes }), distance: 1e20, peak: 0, known: null, format });
    const row = r.remnant!.rows.find((x) => x.label === 'Overtones')!;
    expect(row.value).toBe('about 12 percent of the energy');
    expect(row.note).toBe('carried by the (3,3), (2,1) and (4,4) waves beside the main (2,2) one');
    // No share, or a zero share (an equal pair), says nothing.
    for (const last of [s, { ...s, higherShare: 0 }]) {
      const q = readout({ snapshot: fakeSnapshot([]), gw: null, merger: fakeMerger({ last }), distance: 1e20, peak: 0, known: null, format });
      expect(q.remnant!.rows.some((x) => x.label === 'Overtones')).toBe(false);
    }
  });

  it('tells the visitor when the fits were extrapolated or the energy could not be matched', () => {
    const s = fakeSummary();
    const odd = { ...s, remnant: { ...s.remnant, outsideCalibration: true }, energyMatched: false };
    const r = readout({ snapshot: fakeSnapshot([]), gw: null, merger: fakeMerger({ last: odd }), distance: 1e20, peak: 0, known: null, format });
    expect(r.remnant!.flags).toHaveLength(2);
    expect(r.remnant!.flags[0]).toMatch(/calibration/);
    expect(r.remnant!.flags[1]).toMatch(/1 to 10/);
    expect(r.remnant!.published).toBeNull();
  });
});
