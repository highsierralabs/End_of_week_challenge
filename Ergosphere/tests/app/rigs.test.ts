// Which rigs the shell offers and where V goes (plan T14 Rev 2): the ship's rig only with a ship.
import { describe, expect, it } from 'vitest';
import { type Body } from '../../src/contracts/scene';
import { nextRig, rigOffered, shipInScene, shipInSnapshot } from '../../src/app/rigs';
import { SHIP_RIG_ID } from '../../src/ship/pilot';

const IDS = ['orbit', 'fly', SHIP_RIG_ID];

describe('rigs', () => {
  it('offers the ship rig only while there is a ship', () => {
    expect(rigOffered('orbit', false)).toBe(true);
    expect(rigOffered('fly', false)).toBe(true);
    expect(rigOffered(SHIP_RIG_ID, false)).toBe(false);
    expect(rigOffered(SHIP_RIG_ID, true)).toBe(true);
  });

  it('V goes orbit, fly, orbit with no ship', () => {
    expect(nextRig(IDS, 'orbit', false)).toBe('fly');
    expect(nextRig(IDS, 'fly', false)).toBe('orbit');
  });

  it('V goes orbit, fly, ship, orbit with a ship', () => {
    expect(nextRig(IDS, 'orbit', true)).toBe('fly');
    expect(nextRig(IDS, 'fly', true)).toBe(SHIP_RIG_ID);
    expect(nextRig(IDS, SHIP_RIG_ID, true)).toBe('orbit');
  });

  it('V leaves the ship rig when the ship has gone', () => {
    expect(nextRig(IDS, SHIP_RIG_ID, false)).toBe('orbit');
  });

  it('gives null when there is nowhere else to go, and copes with an unknown current rig', () => {
    expect(nextRig(['orbit'], 'orbit', false)).toBeNull();
    expect(nextRig(['orbit', SHIP_RIG_ID], 'orbit', false)).toBeNull();
    expect(nextRig(IDS, 'nobody', false)).toBe('fly');
  });

  it('finds the piloted probe in a snapshot and in a scene', () => {
    expect(shipInSnapshot(null)).toBe(false);
    expect(shipInSnapshot({ meta: [{ piloted: false }, { piloted: true }] } as never)).toBe(true);
    expect(shipInSnapshot({ meta: [{ piloted: false }] } as never)).toBe(false);
    const probe = { kind: 'probe', piloted: true } as unknown as Body;
    const star = { kind: 'star' } as unknown as Body;
    expect(shipInScene([star, probe])).toBe(true);
    expect(shipInScene([star, { ...probe, piloted: false } as Body])).toBe(false);
  });
});
