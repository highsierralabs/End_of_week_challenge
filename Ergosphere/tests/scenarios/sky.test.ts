// The star fields the scenes look through (src/scenarios/sky.ts) are where plan T05's sky puts
// them: each vector written there is worked out again from its right ascension and declination
// with T05's own `raDecToDir` and `SKY_TO_SIM`.
import { describe, expect, it } from 'vitest';
import { mat3MulVec } from '../../src/contracts/math';
import { raDecToDir } from '../../src/render/sky/cubemap';
import { SKY_TO_SIM } from '../../src/render/sky/frame';
import { DEG } from '../../src/scenarios/helpers';
import { FIELD_REACH, SGR_A_SKY, SKY_FIELDS, aimThroughField, lookingAlong } from '../../src/scenarios/sky';

describe('the star fields of the scenes', () => {
  it('are where the sky map puts them, to 1e-4', () => {
    for (const f of [...SKY_FIELDS, SGR_A_SKY]) {
      const want = mat3MulVec(SKY_TO_SIM, raDecToDir(f.ra * DEG, f.dec * DEG));
      for (let k = 0; k < 3; k++) expect(Math.abs(f.sim[k]! - want[k]!), `${f.name} [${k}]`).toBeLessThan(1e-4);
    }
  });

  it('are aimed at from any polar angle: the richest in reach, or the nearest', () => {
    for (let deg = 1; deg < 180; deg += 1) {
      const polar = deg * DEG;
      const { azimuth, field } = aimThroughField(polar);
      const sp = Math.sin(polar);
      const sight = [-sp * Math.cos(azimuth), -sp * Math.sin(azimuth), -Math.cos(polar)];
      const angle = Math.acos(Math.min(1, sight[0]! * field.sim[0] + sight[1]! * field.sim[1] + sight[2]! * field.sim[2]));
      // With the azimuth free the line of sight comes as close to the field as its polar angle allows.
      expect(angle).toBeCloseTo(Math.abs(Math.acos(field.sim[2]) - (Math.PI - polar)), 9);
      const richer = SKY_FIELDS.slice(0, SKY_FIELDS.indexOf(field)).some((f) => Math.abs(Math.acos(f.sim[2]) - (Math.PI - polar)) <= FIELD_REACH);
      expect(richer, `${deg} degrees`).toBe(false);
    }
  });

  it('can be looked along from the far side', () => {
    const { polar, azimuth } = lookingAlong(SGR_A_SKY.sim);
    const sp = Math.sin(polar);
    const back = [sp * Math.cos(azimuth), sp * Math.sin(azimuth), Math.cos(polar)];
    for (let k = 0; k < 3; k++) expect(back[k]!).toBeCloseTo(-SGR_A_SKY.sim[k]!, 12);
  });
});
