import { describe, expect, it } from 'vitest';
import type { Body, Placement } from '../../src/contracts';
import { decodeShare, encodeShare, SHARE_PREFIX, type SharedLab } from '../../src/game/share';
import { SITES } from './fixtures';

const room: Body = { id: 'a', material: 'air', shape: { kind: 'ellipsoid', center: [2, 8, -1], radii: [2, 2, 2] } };
const slab: Body = { id: 'b', material: 'ore', shape: { kind: 'box', center: [-4, 9, 3], size: [3, 2, 4] } };
const placed = (id: string, extra: Partial<Placement> = {}): Placement => ({
  id, padId: 'p1', position: [0, 0.2, 0], azimuthDeg: 90, tiltDeg: 0, size: 'large', ...extra,
});
const lab: SharedLab = {
  siteId: 'block', secrets: [room, slab], weather: true,
  placements: [placed('A'), placed('B', { padId: null, position: [3.5, 1, -2], azimuthDeg: 200, tiltDeg: 40, size: 'small' })],
};

const link = (json: unknown): string =>
  SHARE_PREFIX + btoa(JSON.stringify(json)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const valid = { v: 1, s: 'block', w: 0, k: [[0, 0, 1, 8, 1, 2, 2, 2]], p: [] };

describe('share links', () => {
  it('round trips a lab: site, hidden things, weather and telescopes', () => {
    const back = decodeShare(encodeShare(lab), SITES);
    expect(back).not.toBeNull();
    expect(back!.siteId).toBe('block');
    expect(back!.weather).toBe(true);
    expect(back!.secrets).toHaveLength(2);
    expect(back!.secrets[0]).toMatchObject({ material: 'air', shape: { kind: 'ellipsoid', center: [2, 8, -1], radii: [2, 2, 2] } });
    expect(back!.secrets[1]).toMatchObject({ material: 'ore', shape: { kind: 'box', center: [-4, 9, 3], size: [3, 2, 4] } });
    expect(back!.placements.map((p) => [p.id, p.padId, p.size])).toEqual([['A', 'p1', 'large'], ['B', null, 'small']]);
    expect(back!.placements[1]).toMatchObject({ position: [3.5, 1, -2], azimuthDeg: 200, tiltDeg: 40 });
  });

  it('is plain URL-safe text', () => {
    const text = encodeShare(lab);
    expect(text.startsWith('#lab=')).toBe(true);
    expect(text.slice(5)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('puts a pad telescope back at the pad, whatever position the link says', () => {
    const forged = link({ v: 1, s: 'block', w: 0, k: [], p: [['p2', 99, 99, 99, 10, 5, 1]] });
    expect(decodeShare(forged, SITES)!.placements[0]!.position).toEqual([4, 0.2, 0]);
  });

  it('accepts free telescopes inside the lab, at the edge too, and different pads', () => {
    const ok = link({ ...valid, p: [[null, 0, 1, 0, 0, 0, 1], ['p1', 0, 0, 0, 0, 0, 1], ['p2', 0, 0, 0, 0, 0, 1]] });
    expect(decodeShare(ok, SITES)?.placements).toHaveLength(3);
  });

  it('accepts a minimal valid link', () => {
    expect(decodeShare(link(valid), SITES)).not.toBeNull();
  });

  it.each([
    ['no prefix', 'lab=abc'],
    ['empty', ''],
    ['not base64', '#lab=@@@@'],
    ['not json', link('x').replace(/.$/, '') + '!'],
    ['json null', link(null)],
    ['wrong version', link({ ...valid, v: 2 })],
    ['unknown site', link({ ...valid, s: 'moon' })],
    ['prototype site', link({ ...valid, s: 'constructor' })],
    ['secrets not a list', link({ ...valid, k: 'x' })],
    ['too many secrets', link({ ...valid, k: Array.from({ length: 7 }, () => valid.k[0]) })],
    ['short row', link({ ...valid, k: [[0, 0, 1, 2, 3]] })],
    ['bad shape code', link({ ...valid, k: [[2, 0, 1, 8, 1, 2, 2, 2]] })],
    ['non-finite number', link({ ...valid, k: [[0, 0, null, 8, 1, 2, 2, 2]] })],
    ['zero size', link({ ...valid, k: [[0, 0, 1, 8, 1, 0, 2, 2]] })],
    ['negative size', link({ ...valid, k: [[0, 0, 1, 8, 1, 2, -2, 2]] })],
    ['too many telescopes', link({ ...valid, p: Array.from({ length: 5 }, () => ['p1', 0, 0, 0, 0, 0, 1]) })],
    ['unknown pad', link({ ...valid, p: [['nope', 0, 0, 0, 0, 0, 1]] })],
    ['bad size index', link({ ...valid, p: [['p1', 0, 0, 0, 0, 0, 7]] })],
    ['tilt out of range', link({ ...valid, p: [[null, 0, 0, 0, 0, 120, 1]] })],
    ['far away telescope', link({ ...valid, p: [[null, 1e9, 0, 0, 0, 0, 1]] })],
    ['free telescope outside the lab', link({ ...valid, p: [[null, 60, 1, 0, 0, 0, 1]] })],
    ['free telescope below ground', link({ ...valid, p: [[null, 0, -0.5, 0, 0, 0, 1]] })],
    ['two telescopes on one pad', link({ ...valid, p: [['p1', 0, 0, 0, 0, 0, 1], ['p1', 0, 0, 0, 90, 0, 2]] })],
    ['azimuth out of range', link({ ...valid, p: [[null, 0, 0, 0, 9999, 0, 1]] })],
  ])('ignores a bad link: %s', (_name, text) => {
    expect(decodeShare(text, SITES)).toBeNull();
  });

  it('ignores a link that is too long', () => {
    expect(decodeShare(`#lab=${'A'.repeat(5000)}`, SITES)).toBeNull();
  });

  it('clamps hidden things back into the site rather than trusting them', () => {
    const far = link({ ...valid, k: [[0, 0, 500, 8, 1, 2, 2, 2]] });
    const back = decodeShare(far, SITES)!;
    const shape = back.secrets[0]!.shape;
    expect(shape.kind === 'ellipsoid' && shape.center[0]).toBe(SITES.block.analysis.max[0]);
  });
});
