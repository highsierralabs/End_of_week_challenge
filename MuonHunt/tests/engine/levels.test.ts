// The 3D picture on the real levels, as the visitor gets it: the same sites, secrets and seeds
// (FNV-1a of the level id, as the game store computes it). A defect found in the app on level 1
// was a picture whose strongest voxels were noise at the edge of the analysis box, with the real
// streak below the scene's threshold: these tests look at what the scene would draw.
import { describe, expect, it } from 'vitest';
import { DETECTORS, type Body, type LevelDef, type Placement, type ReconResult, type Vec3 } from '../../src/contracts';
import { distanceToSightLine } from '../../src/analysis';
import { createLocalEngine } from '../../src/engine/local';
import { detectorOrigin, distance, distanceToShape, shapeCentre } from '../../src/geometry';
import { LEVELS, SITES, dailyLevel } from '../../src/sites';

const seedOf = (text: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};
const level = (id: string): LevelDef => LEVELS.find((l) => l.id === id)!;
const body = (l: LevelDef, id: string): Body => l.secrets.find((b) => b.id === id)!;

async function look(l: LevelDef, setup: [string, 'small' | 'standard' | 'large'][], days: number[]): Promise<{ recon: ReconResult; placements: Placement[] }[]> {
  const site = SITES[l.siteId];
  const placements: Placement[] = setup.map(([padId, size], i) => {
    const pad = site.pads.find((p) => p.id === padId)!;
    expect(DETECTORS[size]).toBeDefined();
    return { id: `d${i + 1}`, padId, position: pad.position, azimuthDeg: pad.azimuthDeg, tiltDeg: pad.tiltDeg, size };
  });
  const engine = createLocalEngine();
  await engine.configure({ site, secrets: l.secrets, seed: seedOf(l.id), weather: l.weather, barometer: !l.barometer.offByDefault });
  await engine.setPlacements(placements);
  const out: { recon: ReconResult; placements: Placement[] }[] = [];
  let done = 0;
  for (const d of days) {
    await engine.expose(d - done);
    done = d;
    out.push({ recon: await engine.reconstruct(), placements });
  }
  engine.dispose();
  return out;
}

/** What the scene draws at its default threshold: the voxels with at least 35% of the strongest
 *  one among those seen well enough (coverage over 0.15). */
function picture(r: ReconResult): { strongest: number; at: Vec3; shown: Vec3[]; edgeShare: number } {
  const [nx, ny] = r.dims;
  const cell = (j: number): Vec3 => [r.min[0] + ((j % nx) + 0.5) * r.voxelM, r.min[1] + ((Math.floor(j / nx) % ny) + 0.5) * r.voxelM, r.min[2] + (Math.floor(j / (nx * ny)) + 0.5) * r.voxelM];
  let strongest = 0;
  let top = -1;
  for (let j = 0; j < r.delta.length; j++) {
    if (r.coverage[j]! > 0.15 && Math.abs(r.delta[j]!) > strongest) {
      strongest = Math.abs(r.delta[j]!);
      top = j;
    }
  }
  const shown: Vec3[] = [];
  let edge = 0;
  for (let j = 0; j < r.delta.length; j++) {
    if (r.coverage[j]! > 0.15 && strongest > 0 && Math.abs(r.delta[j]!) >= 0.35 * strongest) {
      shown.push(cell(j));
      const ix = j % nx;
      const iy = Math.floor(j / nx) % ny;
      const iz = Math.floor(j / (nx * ny));
      if (ix < 2 || iy < 2 || iz < 2 || ix >= nx - 2 || iy >= ny - 2 || iz >= r.dims[2] - 2) edge++;
    }
  }
  return { strongest, at: top >= 0 ? cell(top) : [NaN, NaN, NaN], shown, edgeShare: shown.length ? edge / shown.length : 0 };
}

const lineFrom = (origin: Vec3, to: Vec3): { origin: Vec3; direction: Vec3 } => {
  const d = [to[0] - origin[0], to[1] - origin[1], to[2] - origin[2]];
  const n = Math.hypot(d[0]!, d[1]!, d[2]!);
  return { origin, direction: [d[0]! / n, d[1]! / n, d[2]! / n] };
};

describe('1 The test block: one telescope sees a streak, and draws it', () => {
  it('has its strongest voxels on the line of sight to the room, not at the edge of the box', async () => {
    const l = level('test-block');
    const room = shapeCentre(body(l, 'room').shape);
    for (const { recon, placements } of await look(l, [['trench-mid', 'standard']], [3, 5, 7])) {
      const line = lineFrom(detectorOrigin(placements[0]!), room);
      const p = picture(recon);
      const offLine = p.shown.filter((c) => distanceToSightLine(c, line) > 3).length;
      console.log(`test block: strongest ${p.strongest.toFixed(2)} at ${p.at.map((v) => v.toFixed(1))}, ${p.shown.length} voxels shown, ${offLine} off the line, ${Math.round(100 * p.edgeShare)}% at the edge`);
      expect(distanceToSightLine(p.at, line)).toBeLessThan(3);
      expect(p.shown.length).toBeGreaterThan(200);
      expect(offLine / p.shown.length).toBeLessThan(0.1);
      expect(p.edgeShare).toBeLessThan(0.25);
      // one telescope gives a direction: the picture is a streak, and no place is offered
      expect(recon.voidPeak).toBeNull();
      expect(recon.densePeak).toBeNull();
      // and no dense blob as strong as the streak
      expect(Math.min(0, ...recon.delta)).toBeGreaterThan(-0.35 * p.strongest);
    }
  });
});

describe('3 How far up? (two viewpoints against one)', () => {
  const l = level('how-far-up');
  const chamber = body(l, 'upper-chamber');
  const centre = shapeCentre(chamber.shape);

  it('with two telescopes the strongest voxels are the chamber and the spot is close', async () => {
    for (const { recon } of await look(l, [['queen', 'standard'], ['gallery', 'standard']], [8, 24])) {
      const p = picture(recon);
      expect(distanceToShape(p.at, chamber.shape)).toBeLessThan(3);
      expect(recon.voidPeak).not.toBeNull();
      expect(distance(recon.voidPeak!.center, centre)).toBeLessThan(3.5);
      expect(p.shown.filter((c) => distanceToShape(c, chamber.shape) > 6).length / p.shown.length).toBeLessThan(0.5);
    }
  });

  it('with one telescope the picture is a streak along its line of sight and offers no spot', async () => {
    for (const { recon, placements } of await look(l, [['queen', 'standard']], [8, 12, 24])) {
      expect(recon.voidPeak).toBeNull();
      expect(recon.densePeak).toBeNull();
      const line = lineFrom(detectorOrigin(placements[0]!), centre);
      const p = picture(recon);
      // what it draws, it draws along that line (a lone off-line voxel group would be noise)
      if (p.shown.length > 100) expect(p.shown.filter((c) => distanceToSightLine(c, line) > 6).length / p.shown.length).toBeLessThan(0.5);
    }
  });
});

describe('4 The narrow passage', () => {
  it('has the corridor as the strongest part of the picture, and a spot along it', async () => {
    const l = level('narrow-passage');
    const corridor = body(l, 'north-corridor');
    for (const { recon } of await look(l, [['desc-high', 'standard'], ['desc-low', 'standard']], [3, 6])) {
      const p = picture(recon);
      // two views from below and the north see its direction well and its height less well
      expect(distanceToShape(p.at, corridor.shape)).toBeLessThan(4);
      expect(recon.voidPeak).not.toBeNull();
      // the corridor is 9 m long: the place along it is the least certain
      expect(distance(recon.voidPeak!.center, shapeCentre(corridor.shape))).toBeLessThan(6);
      expect(p.shown.filter((c) => distanceToShape(c, corridor.shape) > 7).length / p.shown.length).toBeLessThan(0.3);
    }
  });
});

describe('6 The lost stope: the cavity and the ore beside it', () => {
  it('shows both, with the sign telling them apart', async () => {
    const l = level('lost-stope');
    const stope = body(l, 'lost-stope');
    const lens = body(l, 'ore-lens');
    for (const { recon } of await look(l, [['junction', 'small'], ['crosscut', 'small']], [6, 12])) {
      expect(recon.voidPeak).not.toBeNull();
      expect(recon.densePeak).not.toBeNull();
      expect(recon.voidPeak!.value).toBeGreaterThan(0);
      expect(recon.densePeak!.value).toBeLessThan(0);
      expect(distance(recon.voidPeak!.center, shapeCentre(stope.shape))).toBeLessThan(3.7);
      expect(distance(recon.densePeak!.center, shapeCentre(lens.shape))).toBeLessThan(3);
      const p = picture(recon);
      const near = p.shown.filter((c) => distanceToShape(c, stope.shape) < 5 || distanceToShape(c, lens.shape) < 5).length;
      expect(near / p.shown.length).toBeGreaterThan(0.3);
    }
  });
});

describe('7 Is the pipe open?', () => {
  it('puts the open spot in the open top and the plug spot in the plug', async () => {
    const l = level('open-pipe');
    const open = body(l, 'pipe-open');
    const plug = body(l, 'pipe-plug');
    for (const { recon } of await look(l, [['east', 'large'], ['south', 'large']], [6, 12])) {
      expect(recon.voidPeak).not.toBeNull();
      expect(recon.densePeak).not.toBeNull();
      expect(distanceToShape(recon.voidPeak!.center, open.shape)).toBeLessThan(1);
      expect(distanceToShape(recon.densePeak!.center, plug.shape)).toBeLessThan(1);
      const p = picture(recon);
      expect(distanceToShape(p.at, open.shape)).toBeLessThan(1);
      expect(p.shown.filter((c) => distanceToShape(c, open.shape) > 5 && distanceToShape(c, plug.shape) > 5).length / p.shown.length).toBeLessThan(0.2);
    }
  });
});

describe('8 The sealed vault', () => {
  it('puts the dense spot on the cask from two telescopes that both see it', async () => {
    const l = level('sealed-vault');
    const cask = body(l, 'cask');
    for (const { recon } of await look(l, [['duct-3', 'small'], ['duct-4', 'small']], [2, 6])) {
      expect(recon.densePeak).not.toBeNull();
      expect(distance(recon.densePeak!.center, shapeCentre(cask.shape))).toBeLessThan(1.2);
      expect(recon.voidPeak).toBeNull();
      expect(distanceToShape(picture(recon).at, cask.shape)).toBeLessThan(1);
    }
  });
});

describe('the daily hunt', () => {
  it('has the hidden chamber as the strongest part of the picture on other days too', async () => {
    for (const date of ['2026-12-05', '2026-12-12', '2027-01-09']) {
      const l = dailyLevel(date);
      const chamber = l.secrets[0]!;
      for (const { recon } of await look(l, [['queen', 'standard'], ['gallery', 'standard']], [8, 24])) {
        const p = picture(recon);
        expect(distanceToShape(p.at, chamber.shape), `${date}: strongest voxel at ${p.at}`).toBeLessThan(3);
        expect(p.shown.filter((c) => distanceToShape(c, chamber.shape) > 8).length / p.shown.length, date).toBeLessThan(0.6);
      }
      const last = (await look(l, [['queen', 'standard'], ['gallery', 'standard']], [24]))[0]!.recon;
      expect(last.voidPeak, date).not.toBeNull();
      expect(distance(last.voidPeak!.center, shapeCentre(chamber.shape)), date).toBeLessThan(4);
    }
  });
});

describe('5 The rumor: nothing there, so the picture shows nothing', () => {
  it('offers no spot and draws next to nothing', async () => {
    const l = level('rumor');
    for (const { recon } of await look(l, [['adit', 'large'], ['mouth', 'large']], [6, 14])) {
      expect(recon.voidPeak).toBeNull();
      expect(recon.densePeak).toBeNull();
      // a faint speck is possible by chance; the scene scales by at least 0.05 g/cm^3 and hides it
      expect(Math.max(...recon.delta.map(Math.abs))).toBeLessThan(0.05);
    }
  });
});
