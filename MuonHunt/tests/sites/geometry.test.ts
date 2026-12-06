// Geometric facts every site and level must satisfy, without any simulation (plan T03).
import { describe, expect, it } from 'vitest';
import { DETECTORS, type Body, type DetectorSize, type LevelDef, type Pad, type SiteDef, type Vec3 } from '../../src/contracts';
import { bodyAt, detectorFrame, detectorOrigin, opacityAlong, shapeBounds, shapeCentre, uvFor } from '../../src/geometry';
import { DAILY_REGION, LEVELS, SITES, dailyLevel } from '../../src/sites';

/** |u|, |v| limit of every telescope. */
const U_MAX = DETECTORS.standard.sizeM / DETECTORS.standard.gapM;

const sites = Object.values(SITES);

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

const isAirOrOpen = (p: Vec3, bodies: Body[]): boolean => {
  const body = bodyAt(p, bodies);
  return body === null || body.material === 'air';
};

const padOf = (site: SiteDef, id: string): Pad => {
  const pad = site.pads.find((p) => p.id === id);
  if (!pad) throw new Error(`no pad ${id} in ${site.id}`);
  return pad;
};

const allowedPads = (level: LevelDef): Pad[] => {
  const site = SITES[level.siteId];
  return level.pads.length ? level.pads.map((id) => padOf(site, id)) : site.pads;
};

const largest = (sizes: DetectorSize[]): DetectorSize =>
  (['large', 'standard', 'small'] as const).find((s) => sizes.includes(s))!;

/** Whether a point is inside the acceptance of a detector standing on a pad with its offered aim,
 *  and the direction to it from the middle of the telescope. */
function view(pad: Pad, size: DetectorSize, target: Vec3): { seen: boolean; origin: Vec3; dir: Vec3 } {
  const origin = detectorOrigin({ position: pad.position, azimuthDeg: pad.azimuthDeg, tiltDeg: pad.tiltDeg, size });
  const dir = unit(sub(target, origin));
  const uv = uvFor(detectorFrame(pad), dir);
  const seen = uv !== null && Math.abs(uv.u) <= U_MAX && Math.abs(uv.v) <= U_MAX && dir[1] > 0.02;
  return { seen, origin, dir };
}

/** The centre of a body and eight points a little inside its bounding box. */
function samples(body: Body): Vec3[] {
  const { min, max } = shapeBounds(body.shape);
  const at = (k: 0 | 1 | 2, hi: number): number => min[k] + (max[k] - min[k]) * (hi ? 0.9 : 0.1);
  const out: Vec3[] = [shapeCentre(body.shape)];
  for (let i = 0; i < 8; i++) out.push([at(0, i & 1), at(1, i & 2), at(2, i & 4)]);
  return out;
}

const insideBox = (p: Vec3, min: Vec3, max: Vec3): boolean => [0, 1, 2].every((k) => p[k]! >= min[k]! && p[k]! <= max[k]!);

describe('sites', () => {
  it('has the five sites under their own ids', () => {
    expect(Object.keys(SITES).sort()).toEqual(['block', 'cone', 'mine', 'pyramid', 'vault']);
    for (const [key, site] of Object.entries(SITES)) expect(site.id).toBe(key);
  });

  for (const site of sites) {
    describe(site.id, () => {
      it('has unique body and pad ids', () => {
        expect(new Set(site.known.map((b) => b.id)).size).toBe(site.known.length);
        expect(new Set(site.pads.map((p) => p.id)).size).toBe(site.pads.length);
        expect(site.pads.length).toBeGreaterThan(0);
      });

      it('puts every pad in air, whichever size stands on it', () => {
        for (const pad of site.pads) {
          expect(isAirOrOpen(pad.position, site.known), `${site.id}/${pad.id}`).toBe(true);
          const { n } = detectorFrame(pad);
          const gap = DETECTORS.large.gapM;
          const top: Vec3 = [pad.position[0] + n[0] * gap, pad.position[1] + n[1] * gap, pad.position[2] + n[2] * gap];
          // the descending passage and the queen's passage are too low for the large telescope;
          // the levels that use them are checked below with the sizes they allow
          if (pad.kind !== 'passage') expect(isAirOrOpen(top, site.known), `${site.id}/${pad.id} upper plane`).toBe(true);
          expect(pad.position[1]).toBeGreaterThanOrEqual(0);
          // a telescope that looks sideways stands a meter off the ground (the engine's rule)
          if (pad.kind === 'ground') expect(pad.position[1]).toBeGreaterThanOrEqual(1);
          expect(pad.tiltDeg).toBeGreaterThanOrEqual(0);
          expect(pad.tiltDeg).toBeLessThan(90);
        }
      });

      it('looks through something along every pad axis', () => {
        for (const pad of site.pads) {
          const { n } = detectorFrame(pad);
          expect(opacityAlong(pad.position, n, site.known), `${site.id}/${pad.id}`).toBeGreaterThan(300);
        }
      });

      it('has a reconstruction grid of a sensible size', () => {
        const { min, max, voxelM } = site.analysis;
        const limit = [64, 48, 64];
        let count = 1;
        for (let k = 0; k < 3; k++) {
          const n = (max[k]! - min[k]!) / voxelM;
          expect(n).toBeGreaterThan(0);
          expect(n).toBeLessThanOrEqual(limit[k]!);
          expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9);
          count *= n;
        }
        expect(count).toBeLessThanOrEqual(100_000);
      });
    });
  }
});

describe('levels', () => {
  it('are the campaign in order, with unique ids', () => {
    expect(LEVELS.map((l) => l.order)).toEqual(LEVELS.map((_, i) => i + 1));
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
  });

  const all = [...LEVELS, dailyLevel('2026-12-05')];

  for (const level of all) {
    describe(level.id, () => {
      const site = SITES[level.siteId];

      it('is well formed', () => {
        expect(level.briefing.length).toBeGreaterThan(0);
        expect(level.hints.length).toBeGreaterThan(0);
        expect(level.goal.length).toBeGreaterThan(0);
        expect(level.lesson.length).toBeGreaterThan(0);
        expect(level.maxDetectors).toBeGreaterThanOrEqual(1);
        expect(level.sizes.length).toBeGreaterThan(0);
        expect(level.parDetectorDays).toBeGreaterThan(0);
        if (!level.weather) expect(level.barometer.toggle).toBe(false);
        for (const id of level.pads) padOf(site, id);
        const ids = [...site.known, ...level.secrets].map((b) => b.id);
        // a secret may not reuse the id of a known body
        expect(new Set(ids).size).toBe(ids.length);
        const answer = level.answer;
        if (answer.kind === 'locate') {
          const target = level.secrets.find((b) => b.id === answer.targetId);
          expect(target).toBeDefined();
          expect(target!.material === 'air' ? 'void' : 'dense').toBe(answer.sign);
          expect(answer.toleranceM).toBeGreaterThan(0);
          expect(answer.preciseM).toBeGreaterThan(0);
        } else if (answer.kind === 'choose') {
          expect(answer.options.map((o) => o.id)).toContain(answer.correct);
          expect(new Set(answer.options.map((o) => o.id)).size).toBe(answer.options.length);
        } else {
          expect(level.secrets).toEqual([]);
        }
      });

      it('has room for its telescopes on the allowed pads', () => {
        const size = largest(level.sizes);
        for (const pad of allowedPads(level)) {
          const { n } = detectorFrame(pad);
          const gap = DETECTORS[size].gapM;
          const top: Vec3 = [pad.position[0] + n[0] * gap, pad.position[1] + n[1] * gap, pad.position[2] + n[2] * gap];
          expect(isAirOrOpen(top, site.known), `${pad.id} ${size}`).toBe(true);
        }
      });

      it('hides its secrets inside the analysis box', () => {
        for (const secret of level.secrets) {
          const { min, max } = shapeBounds(secret.shape);
          expect(insideBox(min, site.analysis.min, site.analysis.max), `${secret.id} min ${min.join(',')}`).toBe(true);
          expect(insideBox(max, site.analysis.min, site.analysis.max), `${secret.id} max ${max.join(',')}`).toBe(true);
        }
      });

      it('hides its secrets in view of the allowed pads', () => {
        const size = largest(level.sizes);
        const pads = allowedPads(level);
        for (const secret of level.secrets) {
          const centre = shapeCentre(secret.shape);
          const seeing = pads.filter((p) => view(p, size, centre).seen);
          const need = Math.min(2, pads.length, level.maxDetectors);
          expect(seeing.length, `${secret.id} centre seen by ${seeing.map((p) => p.id).join(',')}`).toBeGreaterThanOrEqual(need);
          // and at least one of them takes in the whole body (its bounds, a little shrunk). A pad on
          // the ground cannot look at ground level (no muons from the horizon), so the lowest
          // points are taken a little higher.
          const lifted = (s: Vec3): Vec3 => [s[0], Math.max(s[1], 2.5), s[2]];
          const whole = pads.some((p) => samples(secret).every((s) => view(p, size, lifted(s)).seen));
          expect(whole, `${secret.id} whole`).toBe(true);
        }
      });

      it('changes the thickness along a sight line enough to be seen, with enough muons left', () => {
        const size = largest(level.sizes);
        for (const secret of level.secrets) {
          const centre = shapeCentre(secret.shape);
          let best = 0;
          for (const pad of allowedPads(level)) {
            const { seen, origin, dir } = view(pad, size, centre);
            if (!seen) continue;
            const known = opacityAlong(origin, dir, site.known);
            const truth = opacityAlong(origin, dir, [...site.known, ...level.secrets]);
            // thin enough that muons still arrive in numbers (g/cm^2)
            expect(truth, `${secret.id} from ${pad.id}`).toBeLessThan(40_000);
            best = Math.max(best, Math.abs(truth - known) / known);
          }
          expect(best, secret.id).toBeGreaterThan(0.04);
        }
      });
    });
  }
});

describe('hidden bodies', () => {
  it('lie in rock, clear of known rooms, except in the vault whose casks stand in bays and a dense plug that fills a known passage', () => {
    for (const level of LEVELS) {
      if (level.siteId === 'vault') continue;
      const site = SITES[level.siteId];
      for (const secret of level.secrets) {
        for (const p of samples(secret)) {
          // corners of the bounds of a round body can lie outside the body itself
          if (bodyAt(p, [secret]) === null) continue;
          const host = bodyAt(p, site.known);
          // a dense secret may stand in a known room or passage (a plug or a door)
          const plug = secret.material !== 'air' && host?.material === 'air';
          if (plug) continue;
          expect(host?.id, `${level.id}/${secret.id} at ${p.map((x) => x.toFixed(1)).join(',')}`).toBe(site.known[0]!.id);
        }
      }
    }
  });

  it('stands the vault secrets on the floor of a bay', () => {
    const level = LEVELS.find((l) => l.siteId === 'vault')!;
    for (const secret of level.secrets) {
      for (const p of samples(secret)) expect(bodyAt(p, SITES.vault.known)?.id).toMatch(/^bay-/);
      expect(shapeBounds(secret.shape).min[1]).toBeCloseTo(3.2, 6);
    }
  });
});

describe('daily hunt', () => {
  const dates = Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));

  it('gives the same level for the same date', () => {
    for (const date of dates.slice(0, 20)) expect(dailyLevel(date)).toEqual(dailyLevel(date));
    const level = dailyLevel('2026-12-05');
    expect(level.id).toBe('daily-2026-12-05');
    expect(level.order).toBe(0);
    expect(level.siteId).toBe('pyramid');
    expect(level.secrets).toHaveLength(1);
  });

  it('moves the chamber from day to day', () => {
    const places = new Set(dates.map((d) => JSON.stringify(dailyLevel(d).secrets[0]!.shape)));
    expect(places.size).toBeGreaterThan(390);
  });

  it('keeps every chamber in the region, in rock, in the box and in view of two pads', () => {
    const site = SITES.pyramid;
    for (const date of dates) {
      const level = dailyLevel(date);
      const secret = level.secrets[0]!;
      const centre = shapeCentre(secret.shape);
      expect(insideBox(centre, DAILY_REGION.min, DAILY_REGION.max), date).toBe(true);
      const { min, max } = shapeBounds(secret.shape);
      expect(insideBox(min, site.analysis.min, site.analysis.max), date).toBe(true);
      expect(insideBox(max, site.analysis.min, site.analysis.max), date).toBe(true);
      for (const p of samples(secret)) expect(bodyAt(p, site.known)?.id, date).toBe('pyramid');
      for (const id of ['queen', 'gallery']) {
        expect(view(padOf(site, id), 'large', centre).seen, `${date} from ${id}`).toBe(true);
      }
    }
  });
});
