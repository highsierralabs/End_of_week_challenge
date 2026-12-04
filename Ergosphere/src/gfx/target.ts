// Render targets (one to four colour attachments, optional depth), ping-pong pairs, and textures
// filled from the CPU.
//
// The one thing to know before changing anything: a target's wrapper outlives its GL objects.
// `allocate` runs again after a restored context and puts new handles into the same `textures`
// array; `resize` keeps the handles and only changes their storage. So `textures` is stable
// through a resize and changes through a context loss, and in both cases the contents are gone.
import { FORMATS, clampSize, requestedFormats, resolveFilter, resolveFormat } from './formats';
import { must, rebind, untrack, useScratchUnit, type Kit, type Resource } from './kit';
import { GfxError, type DataTexture, type DataTextureSpec, type DoubleTarget, type Target, type TargetFormat, type TargetSpec, type TextureFilter, type TextureWrap } from './types';

function setSampling(gl: WebGL2RenderingContext, filter: TextureFilter, wrap: TextureWrap): void {
  const f = filter === 'linear' ? gl.LINEAR : gl.NEAREST;
  const w = wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
}

function checkData(what: string, format: TargetFormat, width: number, height: number, data: Float32Array | Uint8Array): void {
  const info = FORMATS[format];
  const isFloat = data instanceof Float32Array;
  if (isFloat !== info.float) throw new GfxError(`${what}: a ${format} texture takes a ${info.float ? 'Float32Array' : 'Uint8Array'}.`);
  const need = width * height * info.channels;
  if (data.length !== need) throw new GfxError(`${what}: ${width} by ${height} texels of ${format} need ${need} numbers, got ${data.length}.`);
}

export class TargetImpl implements Target, Resource {
  framebuffer: WebGLFramebuffer | null = null;
  readonly textures: WebGLTexture[] = [];
  readonly formats: TargetFormat[] = [];
  readonly requested: readonly TargetFormat[];
  depthTexture: WebGLTexture | null = null;
  width: number;
  height: number;
  private depthBuffer: WebGLRenderbuffer | null = null;
  private readonly wantFilter: TextureFilter;
  private readonly wrap: TextureWrap;
  private readonly depth: boolean | 'texture';
  private disposed = false;

  constructor(
    private readonly kit: Kit,
    spec: TargetSpec,
  ) {
    this.requested = requestedFormats(spec.format, spec.count);
    this.width = spec.width;
    this.height = spec.height;
    this.wantFilter = spec.filter ?? 'nearest';
    this.wrap = spec.wrap ?? 'clamp';
    this.depth = spec.depth ?? false;
  }

  get format(): TargetFormat {
    return this.formats[0] ?? this.requested[0]!;
  }

  get filter(): TextureFilter {
    return resolveFilter(this.format, this.wantFilter, this.kit.caps.floatLinear);
  }

  allocate(): void {
    const { gl, caps } = this.kit;
    if (this.requested.length > caps.maxDrawBuffers) {
      throw new GfxError(`A target with ${this.requested.length} colour attachments was asked for; this GPU draws into ${caps.maxDrawBuffers} at most.`);
    }
    this.width = clampSize(this.width, caps.maxTextureSize);
    this.height = clampSize(this.height, caps.maxTextureSize);
    this.formats.length = 0;
    this.textures.length = 0;
    this.depthTexture = null;
    this.depthBuffer = null;
    this.framebuffer = must(gl.createFramebuffer(), 'a framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    useScratchUnit(this.kit);
    const buffers: number[] = [];
    for (let i = 0; i < this.requested.length; i++) {
      const format = resolveFormat(this.requested[i]!, caps);
      const texture = must(gl.createTexture(), 'a texture');
      gl.bindTexture(gl.TEXTURE_2D, texture);
      setSampling(gl, resolveFilter(format, this.wantFilter, caps.floatLinear), this.wrap);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0);
      this.formats.push(format);
      this.textures.push(texture);
      buffers.push(gl.COLOR_ATTACHMENT0 + i);
    }
    if (this.depth === 'texture') {
      this.depthTexture = must(gl.createTexture(), 'a depth texture');
      gl.bindTexture(gl.TEXTURE_2D, this.depthTexture);
      setSampling(gl, 'nearest', 'clamp');
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTexture, 0);
    } else if (this.depth) {
      this.depthBuffer = must(gl.createRenderbuffer(), 'a depth buffer');
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthBuffer);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthBuffer);
    }
    gl.drawBuffers(buffers);
    this.store();
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindTexture(gl.TEXTURE_2D, null);
    rebind(this.kit);
    if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
      throw new GfxError(`A ${this.width} by ${this.height} target of ${this.formats.join(', ')} is not complete on this GPU (status 0x${status.toString(16)}).`);
    }
  }

  /** Give every attachment storage of the current size. Leaves the scratch unit's binding changed. */
  private store(): void {
    const gl = this.kit.gl;
    for (let i = 0; i < this.textures.length; i++) {
      const info = FORMATS[this.formats[i]!];
      gl.bindTexture(gl.TEXTURE_2D, this.textures[i]!);
      gl.texImage2D(gl.TEXTURE_2D, 0, info.internal, this.width, this.height, 0, info.format, info.type, null);
    }
    if (this.depthTexture) {
      gl.bindTexture(gl.TEXTURE_2D, this.depthTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.width, this.height, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    }
    if (this.depthBuffer) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthBuffer);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, this.width, this.height);
    }
  }

  release(): void {
    const gl = this.kit.gl;
    for (const texture of this.textures) gl.deleteTexture(texture);
    if (this.depthTexture) gl.deleteTexture(this.depthTexture);
    if (this.depthBuffer) gl.deleteRenderbuffer(this.depthBuffer);
    if (this.framebuffer) gl.deleteFramebuffer(this.framebuffer);
    this.textures.length = 0;
    this.depthTexture = null;
    this.depthBuffer = null;
    this.framebuffer = null;
  }

  resize(width: number, height: number): void {
    const w = clampSize(width, this.kit.caps.maxTextureSize);
    const h = clampSize(height, this.kit.caps.maxTextureSize);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    if (this.kit.lost || !this.framebuffer) return;
    useScratchUnit(this.kit);
    this.store();
    this.kit.gl.bindTexture(this.kit.gl.TEXTURE_2D, null);
    if (this.kit.bound === this) {
      this.kit.viewWidth = w;
      this.kit.viewHeight = h;
      this.kit.gl.viewport(0, 0, w, h);
    }
  }

  write(attachment: number, data: Float32Array | Uint8Array): void {
    const format = this.formats[attachment];
    const texture = this.textures[attachment];
    if (this.kit.lost) return;
    if (format === undefined || texture === undefined) throw new GfxError(`This target has no attachment ${attachment}.`);
    checkData('Target.write', format, this.width, this.height, data);
    const gl = this.kit.gl;
    const info = FORMATS[format];
    useScratchUnit(this.kit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.width, this.height, info.format, info.type, data);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.kit.bound === this) this.kit.bound = null;
    untrack(this.kit, this);
  }
}

export class DoubleTargetImpl implements DoubleTarget {
  constructor(
    private a: Target,
    private b: Target,
  ) {}

  get read(): Target {
    return this.a;
  }

  get write(): Target {
    return this.b;
  }

  swap(): void {
    const t = this.a;
    this.a = this.b;
    this.b = t;
  }

  resize(width: number, height: number): void {
    this.a.resize(width, height);
    this.b.resize(width, height);
  }

  dispose(): void {
    this.a.dispose();
    this.b.dispose();
  }
}

export class DataTextureImpl implements DataTexture, Resource {
  texture: WebGLTexture | null = null;
  width: number;
  height: number;
  readonly format: TargetFormat;
  private data: Float32Array | Uint8Array | null;
  private readonly wantFilter: TextureFilter;
  private readonly wrap: TextureWrap;
  private disposed = false;

  constructor(
    private readonly kit: Kit,
    spec: DataTextureSpec,
  ) {
    this.width = spec.width;
    this.height = spec.height;
    this.format = spec.format;
    this.data = spec.data;
    this.wantFilter = spec.filter ?? 'nearest';
    this.wrap = spec.wrap ?? 'clamp';
    if (this.data) checkData('dataTexture', this.format, this.width, this.height, this.data);
  }

  get filter(): TextureFilter {
    return resolveFilter(this.format, this.wantFilter, this.kit.caps.floatLinear);
  }

  allocate(): void {
    const gl = this.kit.gl;
    this.texture = must(gl.createTexture(), 'a texture');
    useScratchUnit(this.kit);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    setSampling(gl, this.filter, this.wrap);
    this.upload();
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private upload(): void {
    const gl = this.kit.gl;
    const info = FORMATS[this.format];
    gl.texImage2D(gl.TEXTURE_2D, 0, info.internal, this.width, this.height, 0, info.format, info.type, this.data);
  }

  release(): void {
    if (this.texture) this.kit.gl.deleteTexture(this.texture);
    this.texture = null;
  }

  update(data: Float32Array | Uint8Array, width = this.width, height = this.height): void {
    checkData('DataTexture.update', this.format, width, height, data);
    this.data = data;
    this.width = width;
    this.height = height;
    if (this.kit.lost || !this.texture) return;
    const gl = this.kit.gl;
    useScratchUnit(this.kit);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    this.upload();
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    untrack(this.kit, this);
  }
}
