/** These checks guard the catalog as song data. A missing value inherits today's registry default. */
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { ARP_MODES, ARP_RATES, ENGINE_FX_PARAMS, INSTRUMENT_KINDS, TRACK_ROLES, clampParam, type ParamSpec } from '../../src/contracts';
import { REGISTRY } from '../../src/dsp/registry';
import { defaultPreset, findPreset, FX_PRESETS, PRESETS, presetsFor } from '../../src/presets';
import { newTrack } from '../../src/state/factory';

// These are prefixes of SHA-256 digests of lowercase forbidden words. Keeping the words themselves
// out of the repository lets the same public-source naming rule apply to this test fixture.
const forbidden = new Set([
  '436f604f3bb414c1', '9f45aa99ad9ab5c8', 'f2f61d3e2eab2d3e', '80537d65d479a2f9',
  'a50128d59f482a86', '1e9cc37678c0112d', '53eeb36a6e8ac427', '57c4991869b96345',
  'cd0e182ad3831bc4', '9d43271be4756e6d', '49810297606553db', '1d5afc29b103a4ab',
]);

function checkValues(values: Record<string, number>, specs: readonly ParamSpec[]) {
  for (const [id, value] of Object.entries(values)) {
    const spec = specs.find(s => s.id === id);
    expect(spec, id).toBeDefined();
    expect(clampParam(spec!, value), id).toBe(value);
    expect(value, id).not.toBe(spec!.def);
  }
}

it('uses unique stable ids, short names and single-line blurbs throughout the library', () => {
  const all = [...PRESETS, ...FX_PRESETS];
  expect(new Set(all.map(p => p.id)).size).toBe(all.length);
  expect(new Set(all.map(p => p.name.toLowerCase())).size).toBe(all.length);
  for (const p of all) {
    expect(p.id).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
    expect(p.name).toMatch(/^[A-Z][a-z]*(?: [a-z]+)?$/);
    expect(p.blurb).toMatch(/^[A-Z][^\r\n]+[.!?]$/);
    for (const word of (p.name + ' ' + p.id + ' ' + p.blurb).toLowerCase().match(/[a-z0-9]+/g) ?? []) {
      expect(forbidden.has(createHash('sha256').update(word).digest('hex').slice(0, 16)), p.id).toBe(false);
    }
  }
});

it('covers the requested instruments and subtractive roles', () => {
  expect(presetsFor('sub').length).toBeGreaterThanOrEqual(28);
  expect(presetsFor('fm').length).toBeGreaterThanOrEqual(12);
  expect(presetsFor('drums').length).toBeGreaterThanOrEqual(6);
  expect(FX_PRESETS.length).toBeGreaterThanOrEqual(5);
  const minimum = { bass: 6, lead: 6, pad: 5, chords: 5, arp: 3, fx: 3 };
  for (const [role, count] of Object.entries(minimum)) {
    expect(presetsFor('sub').filter(p => p.roles.some(r => r === role)).length, role).toBeGreaterThanOrEqual(count);
  }
});

it.each(PRESETS)('$name is a sparse registry patch with valid role tags', p => {
  expect(findPreset(p.id)).toBe(p);
  expect(INSTRUMENT_KINDS).toContain(p.kind);
  expect(REGISTRY.instruments[p.kind].kind).toBe(p.kind);
  expect(p.roles.length).toBeGreaterThan(0);
  expect(new Set(p.roles).size).toBe(p.roles.length);
  for (const role of p.roles) expect(TRACK_ROLES).toContain(role);
  checkValues(p.params, REGISTRY.instruments[p.kind].params);
  if (p.arp?.rate !== undefined) expect(ARP_RATES).toContain(p.arp.rate);
  if (p.arp?.mode !== undefined) expect(ARP_MODES).toContain(p.arp.mode);
  if (p.arp?.gate !== undefined) {
    expect(p.arp.gate).toBeGreaterThan(0);
    expect(p.arp.gate).toBeLessThanOrEqual(1);
  }
});

it.each(FX_PRESETS)('$name contains only real rack and engine overrides', p => {
  checkValues(p.fx, [...REGISTRY.fx.params, ...ENGINE_FX_PARAMS]);
});

it('prioritizes matching roles in catalog order and supplies a compatible default for every new track', () => {
  expect(findPreset('missing')).toBeUndefined();
  for (const role of TRACK_ROLES) {
    const sound = defaultPreset(role);
    expect(sound.roles).toContain(role);
    expect(sound.kind).toBe(newTrack(role).kind);
    for (const kind of INSTRUMENT_KINDS) {
      const byKind = PRESETS.filter(p => p.kind === kind);
      expect(presetsFor(kind)).toEqual(byKind);
      expect(presetsFor(kind, role)).toEqual([...byKind.filter(p => p.roles.includes(role)), ...byKind.filter(p => !p.roles.includes(role))]);
    }
  }
});
