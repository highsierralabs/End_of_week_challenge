/** Independent assertions for every persisted field. Do not implement these by calling the repair code. */
import assert from 'node:assert/strict';
import {
  ARP_MODES, ARP_RATES, BPM_MAX, BPM_MIN, CHORDS, CLIP_BARS, DRUM_LANES, INSTRUMENT_KINDS,
  MAX_SECTION_BARS, MAX_SECTIONS, MAX_TRACKS, MIX_PARAMS, SCALES, SONG_VERSION, STEPS_PER_BAR,
  SWING_MAX, TICKS_PER_BAR, TRACK_ROLES, type Song, type TrackMix,
} from '../../src/contracts';

function fields(obj: object, names: string) {
  assert.deepEqual(Object.keys(obj).sort(), names.split(' ').sort());
}
function range(n: number, lo: number, hi: number, integer = false) {
  assert(Number.isFinite(n) && n >= lo && n <= hi && (!integer || Number.isInteger(n)));
}
function string(s: string, limit: number, allowEmpty = false) {
  assert(typeof s === 'string' && (allowEmpty || s.length > 0) && s.trim() === s && s.length <= limit);
}
function params(p: Record<string, number>) {
  for (const [k, v] of Object.entries(p)) {
    assert(k.trim() && !Object.hasOwn(Object.prototype, k) && k !== 'prototype');
    assert(Number.isFinite(v));
  }
}
export function assertSong(s: Song) {
  const ids = new Set<string>();
  function unique(id: string) {
    assert(typeof id === 'string' && id.trim() && !ids.has(id));
    assert(!Object.hasOwn(Object.prototype, id) && id !== 'prototype');
    ids.add(id);
  }
  fields(s, 'v id title bpm swing key keyLock seed tracks sections fx viz');
  assert.equal(s.v, SONG_VERSION);
  unique(s.id);
  string(s.title, 80);
  range(s.bpm, BPM_MIN, BPM_MAX);
  range(s.swing, 0, SWING_MAX);
  fields(s.key, 'root scale');
  range(s.key.root, 0, 11, true);
  assert(Object.hasOwn(SCALES, s.key.scale));
  assert.equal(typeof s.keyLock, 'boolean');
  range(s.seed, 0, 0xffffffff, true);
  fields(s.viz, 'scene palette');
  string(s.viz.scene, 40);
  range(s.viz.palette, 0, Number.MAX_SAFE_INTEGER, true);
  params(s.fx);
  range(s.tracks.length, 1, MAX_TRACKS);
  range(s.sections.length, 1, MAX_SECTIONS);
  for (const t of s.tracks) {
    fields(t, 'id name role kind preset params mix arp clips');
    unique(t.id);
    string(t.name, 40);
    string(t.preset, 40, true);
    assert(TRACK_ROLES.includes(t.role) && INSTRUMENT_KINDS.includes(t.kind));
    params(t.params);
    fields(t.mix, MIX_PARAMS.map(spec => spec.id.slice(4)).join(' '));
    for (const spec of MIX_PARAMS) {
      const val = t.mix[spec.id.slice(4) as keyof TrackMix];
      if (spec.curve === 'bool') assert.equal(typeof val, 'boolean');
      else { assert.equal(typeof val, 'number'); range(Number(val), spec.min, spec.max); }
    }
    fields(t.arp, 'on mode rate octaves gate');
    assert.equal(typeof t.arp.on, 'boolean');
    assert(ARP_MODES.includes(t.arp.mode) && ARP_RATES.some(rate => rate === t.arp.rate));
    range(t.arp.gate, 0, 1);
    range(t.arp.octaves, 1, 4, true);
    assert(t.clips.length >= 1);
    for (const c of t.clips) {
      fields(c, 'id name bars notes');
      unique(c.id);
      string(c.name, 40);
      assert(CLIP_BARS.some(b => c.bars === b));
      assert(c.notes.length <= 2048);
      const seen = new Set<string>();
      c.notes.forEach((n, i) => {
        fields(n, 't d p v');
        range(n.t, 0, c.bars * TICKS_PER_BAR - 1, true);
        range(n.d, 1, c.bars * TICKS_PER_BAR - n.t, true);
        range(n.p, 0, t.kind === 'drums' ? DRUM_LANES.length - 1 : 127, true);
        range(n.v, 1, 127, true);
        const key = [n.t, n.d, n.p, n.v].join(',');
        assert(!seen.has(key));
        seen.add(key);
        const prev = c.notes[i - 1];
        assert(!prev || prev.t < n.t || (prev.t === n.t && prev.p <= n.p));
      });
    }
  }
  for (const p of s.sections) {
    fields(p, 'id name bars clips chords');
    unique(p.id);
    string(p.name, 40);
    range(p.bars, 1, MAX_SECTION_BARS, true);
    for (const [tid, cid] of Object.entries(p.clips)) {
      assert(s.tracks.find(t => t.id === tid)?.clips.some(c => c.id === cid));
    }
    for (const c of p.chords) {
      fields(c, 'at len root quality');
      range(c.at, 0, p.bars * STEPS_PER_BAR - 1, true);
      range(c.len, 1, p.bars * STEPS_PER_BAR - c.at, true);
      range(c.root, 0, 11, true);
      assert(Object.hasOwn(CHORDS, c.quality));
    }
  }
}

export function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}
