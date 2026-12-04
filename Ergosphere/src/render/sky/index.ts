// The sky (plan T05): load the star file, draw the stars once into an HDR cube map, and hand the
// lens pass a texture to look directions up in. `loadSky(gfx, budget)` is the whole interface;
// the rest of this folder is re-exported for tests, labels and the dev page.
//
// The one thing to know before changing anything: the cube is a raw GL texture of this module,
// not a kit target (the kit has no cube targets), so the kit does not rebuild it after a lost
// context. This module does, in an `onRestore` listener, and the texture handle is then a NEW
// one. `sky.cube` is a getter for that reason: read it every frame, never keep the handle, and
// pass the `Sky` object itself where a `SkyResource` is wanted, not a copy of its fields.
import { type Mat3, type Vec3 } from '../../contracts/math';
import { type SkyResource, type TierBudget } from '../../contracts/render';
import { GfxError, type Geometry, type Gfx, type Program } from '../../gfx/index';
import { parseStars, type StarCatalog } from './catalog';
import { CUBE_FACES } from './cubemap';
import { SKY_TO_SIM } from './frame';
import { SKY_STAR_CHUNK, SKY_STAR_FRAG, SKY_STAR_VERT } from './sky.glsl';
import { buildStarAttributes, SKY_FLUX_V0, SKY_REACH_SIGMAS, skySigma, starCutoff, starNorm } from './splat';

export { BV_WHEN_UNKNOWN, encodeStars, findStar, parseStars, STAR_BYTES, STAR_FORMAT_VERSION, STAR_MAGIC, type StarCatalog, type StarFileSpec, type StarRecord } from './catalog';
export { bvToKelvin, magnitudeToFlux, starColour } from './colour';
export { CUBE_FACES, cubeToDir, dirToCube, dirToRaDec, raDecToDir, texelSolidAngle, type CubeFace, type CubePlace } from './cubemap';
export { EQUATORIAL_TO_ECLIPTIC, OBLIQUITY_J2000, OBLIQUITY_J2000_ARCSEC, SKY_TO_SIM } from './frame';
export { STAR_NAMES, type StarName } from './names';
export { SkyProbe, type SkyCamera } from './probe';
export { SKY_FACE_FRAG, SKY_STAR_CHUNK, SKY_STAR_FRAG, SKY_STAR_VERT, SKY_VIEW_FRAG } from './sky.glsl';
export { buildStarAttributes, depositedFlux, SKY_FLUX_V0, SKY_REACH_SIGMAS, SKY_SIGMA_TEXELS, skySigma, starCutoff, starNorm, starRadiance, type StarAttributes } from './splat';

/** Where the star file is, relative to the page (the site is served from a subfolder). */
export const STARS_URL = './data/stars.bin';

export interface SkyOptions {
  /** Address of the star file. Default `STARS_URL`; a page in a subfolder gives its own. */
  readonly url?: string;
  /** Flux given to a star of V magnitude 0, in scene radiance times steradians. Default `SKY_FLUX_V0`. */
  readonly fluxV0?: number;
}

/** The star map: a `SkyResource` for the pipeline plus what labels, tests and the notes want. */
export interface Sky extends SkyResource {
  /** The HDR cube map in the equatorial J2000 frame. A getter: the handle changes after a restored context. Trilinear filtering, mipmapped. */
  readonly cube: WebGLTexture;
  /** Rotation from the cube's frame to the simulation's (`SKY_TO_SIM`). */
  readonly toSim: Mat3;
  /** The parsed catalogue: positions, magnitudes, colours, catalogue numbers. */
  readonly stars: StarCatalog;
  /** Texels along an edge of a face: the budget's `skyCube`, or the GPU's limit if that is smaller. */
  readonly size: number;
  /** False where the GPU cannot draw into half-float textures: the cube is then 8-bit and bright stars clip. */
  readonly hdr: boolean;
  /** Standard deviation of a star's patch, radians. */
  readonly sigma: number;
  /** Flux of a magnitude 0 star. */
  readonly fluxV0: number;
  /** Sum of every star's flux per channel, linear sRGB: what the cube's radiance times solid angle adds up to. */
  readonly totalFlux: Vec3;
  /** The source, licence and changes of the star data, from the file's header. */
  readonly credit: string;
  /** Draw the stars into the cube again. Done by itself at creation and after a restored context. */
  redraw(): void;
  dispose(): void;
}

class SkyImpl implements Sky {
  readonly toSim: Mat3 = SKY_TO_SIM;
  readonly size: number;
  readonly sigma: number;
  readonly totalFlux: Vec3;
  private texture: WebGLTexture | null = null;
  private framebuffer: WebGLFramebuffer | null = null;
  private isHdr = true;
  private readonly program: Program;
  private readonly geometry: Geometry;
  private readonly stopListening: () => void;
  private disposed = false;

  constructor(
    private readonly gfx: Gfx,
    readonly stars: StarCatalog,
    wantSize: number,
    readonly fluxV0: number,
  ) {
    const gl = gfx.gl;
    const limit = gfx.lost ? wantSize : (gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE) as number);
    this.size = Math.max(16, Math.min(Math.floor(wantSize), limit || wantSize));
    this.sigma = skySigma(this.size);
    const attributes = buildStarAttributes(stars, fluxV0);
    this.totalFlux = attributes.total;
    if (!gfx.hasChunk('skystar')) gfx.registerChunk('skystar', SKY_STAR_CHUNK);
    this.program = gfx.program(SKY_STAR_VERT, SKY_STAR_FRAG, { name: 'sky stars' });
    this.geometry = gfx.quads({ a_dir: { data: attributes.dir, size: 3 }, a_flux: { data: attributes.flux, size: 3 } });
    if (!gfx.lost) this.build();
    // The kit has rebuilt its own program and geometry by the time this runs (context.ts).
    this.stopListening = gfx.onRestore(() => this.build());
  }

  get cube(): WebGLTexture {
    if (!this.texture) throw new GfxError('The sky has no texture: the WebGL context is lost or the sky was disposed.');
    return this.texture;
  }

  get hdr(): boolean {
    return this.isHdr;
  }

  get credit(): string {
    return this.stars.credit;
  }

  /** Make the cube texture and its framebuffer anew (the old handles, if any, died with their context) and fill it. */
  private build(): void {
    if (this.disposed) return;
    const { gl, caps } = this.gfx;
    this.isHdr = caps.colorFloat16;
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) throw new GfxError('Could not create the sky cube: the WebGL context is lost or out of memory.');
    this.texture = texture;
    this.framebuffer = framebuffer;
    this.scratchUnit();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
    const levels = Math.floor(Math.log2(this.size)) + 1;
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, levels, this.isHdr ? gl.RGBA16F : gl.RGBA8, this.size, this.size);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    this.redraw();
  }

  /** The kit keeps the last texture unit for work like this, so no sampler's binding is disturbed. */
  private scratchUnit(): void {
    const gl = this.gfx.gl;
    gl.activeTexture(gl.TEXTURE0 + Math.max(0, this.gfx.caps.maxTextureUnits - 1));
  }

  redraw(): void {
    if (this.disposed || this.gfx.lost || !this.texture || !this.framebuffer) return;
    const gfx = this.gfx;
    const gl = gfx.gl;
    const size = this.size;
    // Stars add: two that overlap are the sum of both.
    gfx.state({ blend: 'add' });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.viewport(0, 0, size, size);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    for (let face = 0; face < 6; face++) {
      const f = CUBE_FACES[face]!;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, this.texture, 0);
      if (face === 0) {
        const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
          gfx.bind(null);
          gfx.state();
          throw new GfxError(`A ${size} by ${size} sky cube cannot be drawn into on this GPU (status 0x${status.toString(16)}).`);
        }
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      // About nine thousand small squares a face: one short draw call each.
      gfx.uniforms(this.program, {
        u_right: f.right,
        u_up: f.up,
        u_forward: f.forward,
        u_reach: SKY_REACH_SIGMAS * this.sigma,
        u_texel: 2 / size,
        u_size: size,
        u_inv2s2: 1 / (2 * this.sigma * this.sigma),
        u_cutoff: starCutoff(this.sigma),
        u_norm: starNorm(this.sigma),
      });
      this.geometry.draw(this.program);
    }
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X, null, 0);
    // Put the kit's idea of what is bound, and the plain state, back.
    gfx.bind(null);
    gfx.state();
    // Smaller copies for when a screen pixel covers many texels: each level is the average of
    // the one below, so the flux in a patch of sky is the same at every level.
    this.scratchUnit();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.texture);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopListening();
    const gl = this.gfx.gl;
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.framebuffer) gl.deleteFramebuffer(this.framebuffer);
    this.texture = null;
    this.framebuffer = null;
    this.geometry.dispose();
    this.program.dispose();
  }
}

/** Fetch and parse the star file. Rejects with a plain sentence when it is missing or not a star file. */
export async function fetchStars(url: string = STARS_URL): Promise<StarCatalog> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The star catalogue could not be loaded (the server answered ${response.status}).`);
  return parseStars(await response.arrayBuffer());
}

/** Draw a sky from a catalogue that is already in memory. `size` is texels along an edge of a face. */
export function createSky(gfx: Gfx, stars: StarCatalog, size: number, options: SkyOptions = {}): Sky {
  return new SkyImpl(gfx, stars, size, options.fluxV0 ?? SKY_FLUX_V0);
}

/**
 * Load the star file and draw the sky at the size the quality tier's budget gives. The lens pass
 * samples `sky.cube` with a direction turned into the cube's frame by the transpose of
 * `sky.toSim`.
 */
export async function loadSky(gfx: Gfx, budget: Pick<TierBudget, 'skyCube'>, options: SkyOptions = {}): Promise<Sky> {
  const stars = await fetchStars(options.url ?? STARS_URL);
  return createSky(gfx, stars, budget.skyCube, options);
}
