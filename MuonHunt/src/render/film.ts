// What this device can draw the picture into (plan T04, follow-up 5). The scene is drawn in linear
// light into a half-float buffer (so the sun and the glows can be brighter than white), with 4
// samples on the high build, then tone mapped. A browser that hands out a WebGL 2 context does not
// promise that: a half-float colour buffer is an optional extension, and a multisampled one more
// optional still, and a framebuffer that is not complete draws nothing, which reads as a blank
// window. So the buffers are tried before they are used, and the best that works is chosen:
//
//   half-float with 4 samples, with 2, with none, then 8 bits per channel with 4, 2, none (the glows
//   and the sun clip at white, and the picture is flatter; but it draws), then nothing: the scene
//   says so (SceneInitError) instead of showing an empty window.
//
// The tests are on framebuffers made the way three makes the scene's target: the real colour
// format and sample count, and the depth buffer it gives every target (24 bits, as many samples as
// the colour; a multisampled target is also resolved into a plain one of the same format, which is
// tried too), checked with checkFramebufferStatus and getError. A device can pass a colour-only
// test and still refuse the depth buffer or the samples that go with it. The same probe runs again
// when a lost context comes back (the scene calls chooseFilm then), because a restored context is
// a new one and may be given less. No browser state is left changed except what three has to be
// told about afterwards (renderer.resetState()). Not covered: the multisampled-render-to-texture
// extension some mobile GPUs offer, which three uses instead of renderbuffers where it exists.
export type FilmType = 'half' | 'byte';

export interface Film {
  type: FilmType;
  /** samples of the scene's buffer: 4, 2 or 0 */
  samples: number;
  /** what was tried and failed, for the log and the error detail */
  tried: string[];
}

/** the parts of a WebGL 2 context the probe uses (a test supplies a stand-in) */
export interface ProbeGL {
  readonly FRAMEBUFFER: number;
  readonly RENDERBUFFER: number;
  readonly TEXTURE_2D: number;
  readonly COLOR_ATTACHMENT0: number;
  readonly DEPTH_ATTACHMENT: number;
  readonly DEPTH_COMPONENT24: number;
  readonly FRAMEBUFFER_COMPLETE: number;
  readonly NO_ERROR: number;
  readonly RGBA8: number;
  readonly RGBA16F: number;
  readonly RGBA32F: number;
  readonly RGBA: number;
  readonly HALF_FLOAT: number;
  readonly FLOAT: number;
  readonly UNSIGNED_BYTE: number;
  getError(): number;
  createFramebuffer(): unknown;
  bindFramebuffer(target: number, framebuffer: unknown): void;
  deleteFramebuffer(framebuffer: unknown): void;
  createRenderbuffer(): unknown;
  bindRenderbuffer(target: number, renderbuffer: unknown): void;
  deleteRenderbuffer(renderbuffer: unknown): void;
  renderbufferStorage(target: number, internalFormat: number, width: number, height: number): void;
  renderbufferStorageMultisample(target: number, samples: number, internalFormat: number, width: number, height: number): void;
  framebufferRenderbuffer(target: number, attachment: number, renderbufferTarget: number, renderbuffer: unknown): void;
  createTexture(): unknown;
  bindTexture(target: number, texture: unknown): void;
  deleteTexture(texture: unknown): void;
  texImage2D(target: number, level: number, internalFormat: number, width: number, height: number, border: number, format: number, type: number, pixels: null): void;
  framebufferTexture2D(target: number, attachment: number, textureTarget: number, texture: unknown, level: number): void;
  checkFramebufferStatus(target: number): number;
}

export type ProbeFormat = 'RGBA8' | 'RGBA16F' | 'RGBA32F';

/**
 * True when a framebuffer with a colour buffer of this format (a multisampled renderbuffer when
 * `samples` is above 0, else a texture) is complete and made without an error. With `depth`, a
 * 24-bit depth renderbuffer with the same number of samples is attached too, as three does for
 * every render target; the buffers of the sand bake have none, so they are probed without it.
 */
export function canRender(gl: ProbeGL, format: ProbeFormat, samples: number, depth = false): boolean {
  const size = 16;
  const internal = format === 'RGBA8' ? gl.RGBA8 : format === 'RGBA16F' ? gl.RGBA16F : gl.RGBA32F;
  const type = format === 'RGBA8' ? gl.UNSIGNED_BYTE : format === 'RGBA16F' ? gl.HALF_FLOAT : gl.FLOAT;
  let ok = false;
  const fbo = gl.createFramebuffer();
  let rb: unknown = null;
  let depthRb: unknown = null;
  let tex: unknown = null;
  try {
    // earlier errors are not this probe's
    while (gl.getError() !== gl.NO_ERROR) {
      // drain
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    if (samples > 0) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internal, size, size);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    } else {
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, size, size, 0, gl.RGBA, type, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }
    if (depth) {
      depthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      if (samples > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, size, size);
      else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, size);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    }
    ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && gl.getError() === gl.NO_ERROR;
  } catch {
    ok = false;
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    if (rb) gl.deleteRenderbuffer(rb);
    if (depthRb) gl.deleteRenderbuffer(depthRb);
    if (tex) gl.deleteTexture(tex);
    while (gl.getError() !== gl.NO_ERROR) {
      // drain
    }
  }
  return ok;
}

/**
 * The best buffer for the scene this context can draw into, or null when it can draw into none.
 * `wantSamples` is what the build would like (4 on the high build, 0 on the low).
 */
export function chooseFilm(gl: ProbeGL, wantSamples: number): Film | null {
  const tried: string[] = [];
  const counts = [4, 2, 0].filter((n) => n <= wantSamples);
  if (!counts.includes(0)) counts.push(0);
  for (const [type, format] of [['half', 'RGBA16F'], ['byte', 'RGBA8']] as const) {
    // the scene's target as three builds it: colour and depth. A multisampled one is resolved into a
    // plain one of the same format: both must be complete
    if (!canRender(gl, format, 0, true)) {
      tried.push(`${format}`);
      continue;
    }
    for (const samples of counts) {
      if (samples === 0 || canRender(gl, format, samples, true)) return { type, samples, tried };
      tried.push(`${format} x${samples}`);
    }
  }
  return null;
}
