// The gas layer's per-frame uniforms (src/render/gas/pack.ts): positions relative to the fluid's
// anchor in its unit, subtracted in Float64; the pool's reference; the cross-fade and the share
// of light the stretch acts on.
import { describe, expect, it } from 'vitest';
import { type CameraState, type RenderFrame } from '../../../src/contracts/render';
import { type Body } from '../../../src/contracts/scene';
import { type FluidTextures } from '../../../src/contracts/sph';
import { R_SUN_M, SIM_LENGTH_M, T_EFF_SUN_K } from '../../../src/contracts/units';
import { dynamicalTime } from '../../../src/physics/tidal/index';
import { snapshotOf } from '../../../src/sph/index';
import { CROSSFADE_DYNAMICAL_TIMES, createGasMemory, createGasUniforms, forgetGas, packGas, stretchShare } from '../../../src/render/gas/pack';
import { EMISSIVITY } from '../../../src/render/gas/physics';
import { starDisplayScale } from '../../../src/render/bodies/appearance';

const R = R_SUN_M / SIM_LENGTH_M;
// A hole far from the scene's origin, so that Float32 would lose the star if anything were subtracted late.
const H: [number, number, number] = [3e12, -2e12, 1e11];

const bodies: Body[] = [
  { id: 'hole', kind: 'blackhole', name: 'Hole', mass: 1e6, pos: H, vel: [0, 0, 0], chi: [0, 0, 0], disk: null },
  { id: 'star', kind: 'star', name: 'Star', mass: 1, pos: [H[0] + 1.5e8, H[1], H[2]], vel: [0, 0.1, 0], radius: R, teff: T_EFF_SUN_K, polytrope: 1.5 },
];

const camera: CameraState = {
  pos: [H[0], H[1], H[2] + 1e9],
  u: [1, 0, 0, 0],
  tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, -1]],
  fovY: 0.8,
  rig: 'orbit',
  moving: false,
};
const frame: RenderFrame = { origin: H, unit: 1e6, holeId: 'hole' };
const textures = { position: null, velocity: null, state: null, width: 128, height: 128, count: 16384, anchor: H, unit: R } as unknown as FluidTextures;

describe('gas uniforms', () => {
  it('puts the camera and the hole relative to the anchor in the textures\' unit', () => {
    const snap = snapshotOf(100, bodies, [], new Set(['star']));
    const u = createGasUniforms();
    const pools = packGas(u, createGasMemory(), { textures, camera, frame, snapshot: snap, law: EMISSIVITY, trueColour: false, source: null, resolvedAt: () => 100 });
    expect(u.u_cam[2]).toBeCloseTo(1e9 / R, 0);
    expect(u.u_cam[0]).toBe(0);
    expect(u.u_holeCount).toBe(1);
    expect(u.u_hole[0]).toBe(0);
    expect(u.u_hole[3]).toBeCloseTo(1e6 / R, 6);
    expect(u.u_toRender).toBeCloseTo(R / 1e6, 12);
    expect(pools.length).toBe(1);
    // Just resolved: no splats yet, the sphere carries the star.
    expect(pools[0]!.fade).toBe(0);
    expect(u.u_poolShift[1]).toBe(0);
    expect(u.u_poolShift[3]).toBe(0);
    // The flux factor K = flux R_tex^2 / weight with R_tex = 1.
    expect(u.u_poolRef[2]).toBeCloseTo(pools[0]!.ref.flux / pools[0]!.ref.weight, 4);
    // g of the centre: the star moves across the line of sight at 0.1 c: about 1 / gamma.
    expect(pools[0]!.g).toBeGreaterThan(0.98);
    expect(pools[0]!.g).toBeLessThan(1.0);
  });

  it('forgets the references of the last scene when the worker loads another (Rev 2, review finding 6)', () => {
    // Two scenes whose star has the same body id but not the same size. Before Rev 2 the second
    // kept the first's reference density and display scale.
    const inScene = (scene: number, radius: number) => {
      const own: Body[] = [bodies[0]!, { ...(bodies[1] as Body & { radius: number }), radius } as Body];
      const snap = snapshotOf(100, own, [], new Set(['star']));
      return { ...snap, extras: { tde: { scene } } };
    };
    const memory = createGasMemory();
    const input = (snapshot: ReturnType<typeof inScene>) => ({ textures, camera, frame, snapshot, law: EMISSIVITY, trueColour: false, source: null, resolvedAt: () => 100 });
    packGas(createGasUniforms(), memory, input(inScene(1, R)));
    const second = packGas(createGasUniforms(), memory, input(inScene(2, 3 * R)));
    const fresh = packGas(createGasUniforms(), createGasMemory(), input(inScene(2, 3 * R)));
    expect(second[0]!.ref.rhoRef).toBe(fresh[0]!.ref.rhoRef);
    expect(second[0]!.ref.displayScale).toBe(fresh[0]!.ref.displayScale);
    expect(second[0]!.body.radius).toBe(3 * R);
  });

  it('empties its memory on a frame without gas (Rev 2, review finding 6)', () => {
    const memory = createGasMemory();
    const snap = snapshotOf(100, bodies, [], new Set(['star']));
    packGas(createGasUniforms(), memory, { textures, camera, frame, snapshot: snap, law: EMISSIVITY, trueColour: false, source: null, resolvedAt: () => 100 });
    expect(memory.refs.size).toBe(1);
    forgetGas(memory, snap);
    expect(memory.refs.size).toBe(0);
  });

  it('fades the sphere out over the first moments and then lets the stretch act', () => {
    const td = dynamicalTime(1, R);
    const at = (t: number) => {
      const u = createGasUniforms();
      const snap = snapshotOf(t, bodies, [], new Set(['star']));
      packGas(u, createGasMemory(), { textures, camera, frame, snapshot: snap, law: EMISSIVITY, trueColour: false, source: null, resolvedAt: () => 0 });
      return { fade: u.u_poolShift[1]!, stretch: u.u_poolShift[3]! };
    };
    expect(at(0.5 * CROSSFADE_DYNAMICAL_TIMES * td).fade).toBeCloseTo(0.5, 6);
    expect(at(CROSSFADE_DYNAMICAL_TIMES * td).fade).toBe(1);
    expect(at(CROSSFADE_DYNAMICAL_TIMES * td).stretch).toBe(0);
    expect(at(10 * td).stretch).toBe(1);
    expect(stretchShare(0.9, 0)).toBe(0);
    expect(stretchShare(0.1, 0)).toBe(1);
    expect(stretchShare(0.575, 0)).toBeCloseTo(0.5, 6);
  });

  it('holds a hot star\'s splats at the display view\'s surface scale, as T16 draws its sphere (Rev 9)', () => {
    // A 15,500 K star: T16 Rev 8's starDisplayScale is well under 1 there; the splats, pinned to the
    // sphere's light, must carry the same factor in the display view and none in true colour.
    const hot: Body[] = [bodies[0]!, { ...(bodies[1] as Body & { teff: number }), teff: 15500 } as Body];
    const flux = (trueColour: boolean) => {
      const u = createGasUniforms();
      packGas(u, createGasMemory(), { textures, camera, frame, snapshot: snapshotOf(100, hot, [], new Set(['star'])), law: EMISSIVITY, trueColour, source: null, resolvedAt: () => 100 });
      return u.u_poolRef[2]!;
    };
    const k = starDisplayScale(15500);
    expect(k).toBeLessThan(0.5);
    expect(flux(false) / flux(true)).toBeCloseTo(k, 6);
    // The Sun keeps 1 in both views.
    expect(starDisplayScale(T_EFF_SUN_K)).toBe(1);
  });
});
