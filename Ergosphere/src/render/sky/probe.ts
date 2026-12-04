// Measuring the sky cube (plan T05): read a face back from the GPU, add up the flux in it, and
// render the plain view into a float target. For the dev page and the smoke test, not for the
// frame: every method here reads pixels back and waits for them.
//
// The one thing to know before changing anything: the flux of a cube is the sum of radiance
// times solid angle, and texels of a cube do NOT have equal solid angles (a corner texel has a
// fifth of a centre one). A plain sum of texel values is not a flux.
import { type Vec3 } from '../../contracts/math';
import { FULLSCREEN_VERT, type Gfx, type Program, type Target } from '../../gfx/index';
import { CUBE_FACES, texelSolidAngle } from './cubemap';
import { SKY_FACE_FRAG, SKY_VIEW_FRAG } from './sky.glsl';

/** A pinhole camera in the cube's frame: unit vectors, and the tangents of half the field of view. */
export interface SkyCamera {
  readonly right: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
  readonly tanX: number;
  readonly tanY: number;
}

export class SkyProbe {
  private readonly faceProgram: Program;
  private readonly viewProgram: Program;
  private target: Target | null = null;

  constructor(private readonly gfx: Gfx) {
    this.faceProgram = gfx.program(FULLSCREEN_VERT, SKY_FACE_FRAG, { name: 'sky face copy' });
    this.viewProgram = gfx.program(FULLSCREEN_VERT, SKY_VIEW_FRAG, { name: 'sky view (probe)' });
  }

  private scratch(width: number, height: number): Target {
    if (!this.target) this.target = this.gfx.target({ width, height, format: 'rgba32f', filter: 'nearest' });
    else if (this.target.width !== width || this.target.height !== height) this.target.resize(width, height);
    return this.target;
  }

  /**
   * One mip level of one face as RGBA floats, bottom row first, `size >> level` texels a side.
   * Texel (i, j) of the result is the texel the GPU addresses with s = (i + 0.5) / n, t = (j + 0.5) / n.
   */
  async readFace(cube: WebGLTexture, size: number, face: number, level = 0): Promise<Float32Array> {
    const n = Math.max(1, size >> level);
    const f = CUBE_FACES[face];
    if (!f) throw new RangeError(`A cube has faces 0 to 5, not ${face}.`);
    const target = this.scratch(n, n);
    this.gfx.state();
    this.gfx.pass(this.faceProgram, target, { u_sky: cube, u_right: f.right, u_up: f.up, u_forward: f.forward, u_lod: level });
    return this.gfx.readFloatsAsync(target);
  }

  /**
   * The flux in the whole cube at one mip level, per channel: the sum over all texels of
   * radiance times solid angle, in Float64. Also the largest single texel's flux (the mean of
   * its three channels), for seeing whether one texel carries a star alone.
   */
  async totalFlux(cube: WebGLTexture, size: number, level = 0): Promise<{ flux: Vec3; largestTexel: number }> {
    const n = Math.max(1, size >> level);
    // The solid angle of a texel depends only on its column and row, and is the same on every face.
    const omega = new Float64Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) omega[j * n + i] = texelSolidAngle(n, i, j);
    let r = 0;
    let g = 0;
    let b = 0;
    let largest = 0;
    for (let face = 0; face < 6; face++) {
      const data = await this.readFace(cube, size, face, level);
      for (let k = 0; k < n * n; k++) {
        const w = omega[k]!;
        const fr = data[4 * k]! * w;
        const fg = data[4 * k + 1]! * w;
        const fb = data[4 * k + 2]! * w;
        r += fr;
        g += fg;
        b += fb;
        // The mean of the channels is enough to rank texels by brightness.
        const y = (fr + fg + fb) / 3;
        if (y > largest) largest = y;
      }
    }
    return { flux: [r, g, b], largestTexel: largest };
  }

  /**
   * The plain view as linear radiance, RGBA floats, bottom row first. `lod` below zero lets the
   * GPU choose the mip level from each pixel's footprint, as the lens pass will.
   */
  async renderView(cube: WebGLTexture, camera: SkyCamera, width: number, height: number, lod = -1): Promise<Float32Array> {
    const target = this.scratch(width, height);
    this.gfx.state();
    this.gfx.pass(this.viewProgram, target, {
      u_sky: cube,
      u_right: camera.right,
      u_up: camera.up,
      u_forward: camera.forward,
      u_tan: [camera.tanX, camera.tanY],
      u_gain: 1,
      u_lod: lod,
      u_display: 0,
      u_grid: 0,
    });
    return this.gfx.readFloatsAsync(target);
  }

  dispose(): void {
    this.target?.dispose();
    this.target = null;
    this.faceProgram.dispose();
    this.viewProgram.dispose();
  }
}
