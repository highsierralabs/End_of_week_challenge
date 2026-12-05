// The sky (plan T05): load the star file, draw the stars once into an HDR cube map, and hand the
// lens pass a texture to look directions up in. `loadSky(gfx, budget)` is the whole interface;
// the rest of this folder is re-exported for tests, labels and the dev page.
//
// The one thing to know before changing anything: the cube is a raw GL texture of this module,
// not a kit target (the kit has no cube targets), so the kit does not rebuild it after a lost
// context. This module does, in an `onRestore` listener, and the texture handle is then a NEW
// one. `sky.cube` is a getter for that reason: read it every frame, never keep the handle, and
// pass the `Sky` object itself where a `SkyResource` is wanted, not a copy of its fields.
//
// Since the QA rev (2026-12-05) the sky comes in two parts: the bright stars (V <= 6.5,
// `stars.bin`) before the first picture, and the fainter ones (`stars-faint.bin.gz`) fetched
// after it and drawn into the same cube when they arrive (`addStars`). The handle does not
// change then; a sky whose second file never comes is simply the bright one.
import { type Mat3, type Vec3 } from '../../contracts/math';
import { type SkyResource, type TierBudget } from '../../contracts/render';
import { GfxError, type DataTexture, type Geometry, type Gfx, type Program } from '../../gfx/index';
import { parseStars, type StarCatalog } from './catalog';
import { CUBE_FACES } from './cubemap';
import { SKY_TO_SIM } from './frame';
import { STAR_POINT_TEXTURE_WIDTH, buildStarPoints, startStarPoints, type SkyPointTextures, type StarPointTable } from './points';
import { SKY_STAR_CHUNK, SKY_STAR_FRAG, SKY_STAR_VERT } from './sky.glsl';
import { buildStarAttributes, SKY_FLUX_V0, SKY_REACH_SIGMAS, skySigma, starCutoff, starNorm, type StarAttributes } from './splat';

export { BV_WHEN_UNKNOWN, encodeStars, encodeStarsCompact, findStar, parseStars, STAR_BYTES, STAR_FORMAT_COMPACT, STAR_FORMAT_VERSION, STAR_MAGIC, type StarCatalog, type StarFileSpec, type StarRecord } from './catalog';
export { bvToKelvin, magnitudeToFlux, starColour } from './colour';
export { CUBE_FACES, cubeToDir, dirToCube, dirToRaDec, raDecToDir, texelSolidAngle, type CubeFace, type CubePlace } from './cubemap';
export { EQUATORIAL_TO_ECLIPTIC, OBLIQUITY_J2000, OBLIQUITY_J2000_ARCSEC, SKY_TO_SIM } from './frame';
export { STAR_NAMES, type StarName } from './names';
export { STAR_POINT_BIN_MAX, STAR_POINT_GRID, STAR_POINT_REACH, STAR_POINT_TEXTURE_WIDTH, buildStarPoints, starPointBin, starPointSigmaOk, starPoints, type SkyPointTextures, type SkyWithPoints, type StarPointTable } from './points';
export { SkyProbe, type SkyCamera } from './probe';
export { SKY_FACE_FRAG, SKY_POINTS_CHUNK, SKY_STAR_CHUNK, SKY_STAR_FRAG, SKY_STAR_VERT, SKY_VIEW_FRAG } from './sky.glsl';
export { buildStarAttributes, depositedFlux, SKY_FLUX_V0, SKY_REACH_SIGMAS, SKY_SIGMA_TEXELS, skySigma, starCutoff, starNorm, starRadiance, type StarAttributes } from './splat';

/** Longest slice of the fainter stars' table built at once, milliseconds (Rev 5). */
const ADD_SLICE_MS = 4;

/** Where the star file is, relative to the page (the site is served from a subfolder). */
export const STARS_URL = './data/stars.bin';
/** Where the file of fainter stars is: fetched after the first picture, gzipped by the build script. */
export const STARS_FAINT_URL = './data/stars-faint.bin.gz';

export interface SkyOptions {
  /** Address of the star file. Default `STARS_URL`; a page in a subfolder gives its own. */
  readonly url?: string;
  /** Flux given to a star of V magnitude 0, in scene radiance times steradians. Default `SKY_FLUX_V0`. */
  readonly fluxV0?: number;
  /** Address of the file of fainter stars, fetched after the sky is made; null leaves them out. Default `STARS_FAINT_URL` beside `url`'s default. */
  readonly faintUrl?: string | null;
  /**
   * The fainter stars are fetched once this resolves (not at all if it rejects): pass the app's "first picture shown" to
   * fetch them after it. Default: two animation frames after `loadSky` resolves (Rev 4).
   */
  readonly faintAfter?: PromiseLike<unknown>;
}

/** The star map: a `SkyResource` for the pipeline plus what labels, tests and the notes want. */
export interface Sky extends SkyResource {
  /** The HDR cube map in the equatorial J2000 frame. A getter: the handle changes after a restored context. Trilinear filtering, mipmapped. */
  readonly cube: WebGLTexture;
  /** Rotation from the cube's frame to the simulation's (`SKY_TO_SIM`). */
  readonly toSim: Mat3;
  /** The parsed catalogue of the bright stars (V <= 6.5): positions, magnitudes, colours, catalogue numbers. */
  readonly stars: StarCatalog;
  /** The fainter stars, once their file has arrived and been drawn; null before (or without) them. */
  readonly faint: StarCatalog | null;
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
  /**
   * The stars as points for a lookup at screen resolution (rev 3, points.ts): the two lookup
   * textures, read through a getter because their handles change after a restored context. The
   * pipeline draws the sky from them where the cube's texels are coarser than a pixel.
   */
  readonly points: SkyPointTextures;
  /** The lookup table behind points, for tests and the dev page. */
  readonly pointTable: StarPointTable;
  /** Add a second catalogue (the fainter stars) and draw the cube again with both. A second call replaces the first's. Rev 5: the stars join over the next few frames (their lookup table is built in slices), not at once. */
  addStars(faint: StarCatalog): void;
  dispose(): void;
}

class SkyImpl implements Sky {
  readonly toSim: Mat3 = SKY_TO_SIM;
  readonly size: number;
  readonly sigma: number;
  private brightFlux: Vec3;
  private faintFlux: Vec3 = [0, 0, 0];
  private faintStars: StarCatalog | null = null;
  private texture: WebGLTexture | null = null;
  private framebuffer: WebGLFramebuffer | null = null;
  private isHdr = true;
  private readonly program: Program;
  private geometry: Geometry;
  private readonly bright: StarAttributes;
  private readonly stopListening: () => void;
  private disposed = false;
  /** Counts `addStars` calls, so that a table still being built for an older one is dropped (Rev 5). */
  private adding = 0;
  private table: StarPointTable;
  private pointIndex: DataTexture;
  private pointEntries: DataTexture;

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
    this.bright = attributes;
    this.brightFlux = attributes.total;
    if (!gfx.hasChunk('skystar')) gfx.registerChunk('skystar', SKY_STAR_CHUNK);
    this.program = gfx.program(SKY_STAR_VERT, SKY_STAR_FRAG, { name: 'sky stars' });
    this.geometry = gfx.quads({ a_dir: { data: attributes.dir, size: 3 }, a_flux: { data: attributes.flux, size: 3 } });
    this.table = buildStarPoints([attributes]);
    // Data textures: the kit keeps the arrays and uploads them again after a lost context.
    this.pointIndex = gfx.dataTexture({ width: STAR_POINT_TEXTURE_WIDTH, height: this.table.indexRows, format: 'rgba32f', data: this.table.index });
    this.pointEntries = gfx.dataTexture({ width: STAR_POINT_TEXTURE_WIDTH, height: this.table.entryRows, format: 'rgba32f', data: this.table.entries });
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

  get points(): SkyPointTextures {
    return { index: this.pointIndex.texture, entries: this.pointEntries.texture };
  }

  get pointTable(): StarPointTable {
    return this.table;
  }

  get credit(): string {
    return this.stars.credit;
  }

  get faint(): StarCatalog | null {
    return this.faintStars;
  }

  get totalFlux(): Vec3 {
    return [this.brightFlux[0] + this.faintFlux[0], this.brightFlux[1] + this.faintFlux[1], this.brightFlux[2] + this.faintFlux[2]];
  }

  addStars(faint: StarCatalog): void {
    if (this.disposed) return;
    const more = buildStarAttributes(faint, this.fluxV0);
    // Rev 5 (backlog D4): the lookup table of all the stars is built in slices of a few
    // milliseconds between frames; in one go it held the main thread about 0.3 s just after the
    // first picture. The stars join the sky when it is done; a later call takes over.
    const token = ++this.adding;
    const builder = startStarPoints([this.bright, more]);
    const slice = (): void => {
      if (this.disposed || token !== this.adding) return;
      if (!builder.step(performance.now() + ADD_SLICE_MS)) {
        setTimeout(slice, 0);
        return;
      }
      this.joinStars(faint, more, builder.result());
    };
    slice();
  }

  /** The fainter stars into the geometry, the lookup table and the cube (Rev 5: once their table is built). */
  private joinStars(faint: StarCatalog, more: StarAttributes, table: StarPointTable): void {
    const n = this.bright.count + more.count;
    const dir = new Float32Array(3 * n);
    const flux = new Float32Array(3 * n);
    dir.set(this.bright.dir);
    dir.set(more.dir, 3 * this.bright.count);
    flux.set(this.bright.flux);
    flux.set(more.flux, 3 * this.bright.count);
    const next = this.gfx.quads({ a_dir: { data: dir, size: 3 }, a_flux: { data: flux, size: 3 } });
    this.geometry.dispose();
    this.geometry = next;
    this.faintStars = faint;
    this.faintFlux = more.total;
    this.table = table;
    this.pointIndex.update(this.table.index, STAR_POINT_TEXTURE_WIDTH, this.table.indexRows);
    this.pointEntries.update(this.table.entries, STAR_POINT_TEXTURE_WIDTH, this.table.entryRows);
    this.redraw();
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
    this.pointIndex.dispose();
    this.pointEntries.dispose();
  }
}

/** Fetch and parse the star file. Rejects with a plain sentence when it is missing or not a star file. */
export async function fetchStars(url: string = STARS_URL): Promise<StarCatalog> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The star catalogue could not be loaded (the server answered ${response.status}).`);
  return parseStars(await unpacked(await response.arrayBuffer()));
}

/**
 * The bytes themselves, or unpacked when they are gzipped (they start 1f 8b). A server that sent
 * a .gz file with its own Content-Encoding has had the browser unpack it already, so the bytes
 * are looked at rather than the address.
 */
async function unpacked(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buffer, 0, Math.min(2, buffer.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buffer;
  if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot unpack the file of fainter stars.');
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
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
  const sky = createSky(gfx, stars, budget.skyCube, options);
  const faintUrl = options.faintUrl === undefined ? (options.url === undefined ? STARS_FAINT_URL : null) : options.faintUrl;
  // After the first picture, not before it: the fainter stars are about 110 kB to fetch (twice that
  // unpacked) and their drawing takes a frame. Rev 4: the fetch waits for `faintAfter`, or by
  // default for two animation frames after the sky is handed back, which is the first picture
  // drawn with it when the caller draws at once. Without them (an old browser, a failed fetch)
  // the sky is the bright stars, as before; `addStars` ignores a sky disposed meanwhile.
  if (faintUrl !== null) {
    const after = options.faintAfter ?? afterTwoFrames();
    Promise.resolve(after)
      .then(() => fetchStars(faintUrl))
      .then(
        (faint) => sky.addStars(faint),
        () => undefined,
      );
  }
  return sky;
}

/** Resolves after the second animation frame from now (at once where there are no animation frames, as in Node). */
export function afterTwoFrames(): Promise<void> {
  if (typeof requestAnimationFrame !== 'function') return Promise.resolve();
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}
