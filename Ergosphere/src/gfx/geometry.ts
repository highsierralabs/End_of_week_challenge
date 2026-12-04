// Points, lines, triangles and instanced quads drawn from typed arrays, with vertex inputs
// matched to the shader by name.
//
// The one thing to know before changing anything: a vertex array object ties buffers to the
// input locations of one program, so the geometry keeps one per program it has been drawn with
// and throws them all away when the context is restored. The typed arrays are kept by reference
// for that rebuild: a caller that reuses one array every frame gets its newest contents back.
import { must, untrack, type Kit, type Resource } from './kit';
import { GfxError, type AttributeSpec, type Geometry, type GeometryMode, type GeometrySpec, type Program } from './types';

interface Stream {
  buffer: WebGLBuffer | null;
  data: Float32Array;
  readonly size: number;
  /** Bytes the GPU buffer holds. */
  capacity: number;
}

export class GeometryImpl implements Geometry, Resource {
  readonly mode: GeometryMode;
  private readonly streams = new Map<string, Stream>();
  private readonly arrays = new Map<Program, WebGLVertexArrayObject>();
  private readonly dynamic: boolean;
  private disposed = false;

  constructor(
    private readonly kit: Kit,
    spec: GeometrySpec,
  ) {
    this.mode = spec.mode;
    this.dynamic = spec.dynamic ?? false;
    for (const [name, attribute] of Object.entries<AttributeSpec>(spec.attributes)) {
      if (![1, 2, 3, 4].includes(attribute.size)) throw new GfxError(`Vertex input ${name} has size ${String(attribute.size)}; a size is 1 to 4.`);
      this.streams.set(name, { buffer: null, data: attribute.data, size: attribute.size, capacity: 0 });
    }
    if (this.streams.size === 0) throw new GfxError('A geometry needs at least one vertex input.');
  }

  get count(): number {
    let n = Infinity;
    for (const s of this.streams.values()) n = Math.min(n, Math.floor(s.data.length / s.size));
    return Number.isFinite(n) ? n : 0;
  }

  allocate(): void {
    const gl = this.kit.gl;
    this.arrays.clear();
    for (const s of this.streams.values()) {
      s.buffer = must(gl.createBuffer(), 'a vertex buffer');
      gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, s.data, this.dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      s.capacity = s.data.byteLength;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  release(): void {
    const gl = this.kit.gl;
    for (const vao of this.arrays.values()) gl.deleteVertexArray(vao);
    this.arrays.clear();
    for (const s of this.streams.values()) {
      if (s.buffer) gl.deleteBuffer(s.buffer);
      s.buffer = null;
      s.capacity = 0;
    }
  }

  set(name: string, data: Float32Array): void {
    const s = this.streams.get(name);
    if (!s) throw new GfxError(`This geometry has no vertex input named ${name}.`);
    s.data = data;
    if (this.kit.lost || !s.buffer) return;
    const gl = this.kit.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer);
    if (data.byteLength > s.capacity) {
      gl.bufferData(gl.ARRAY_BUFFER, data, this.dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      s.capacity = data.byteLength;
    } else {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  private arrayFor(program: Program): WebGLVertexArrayObject {
    const known = this.arrays.get(program);
    if (known) return known;
    const gl = this.kit.gl;
    const vao = must(gl.createVertexArray(), 'a vertex array');
    gl.bindVertexArray(vao);
    for (const [name, s] of this.streams) {
      const location = program.attribute(name);
      // An input the shader does not use has no location; that is not an error.
      if (location < 0) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, s.size, gl.FLOAT, false, 0, 0);
      if (this.mode === 'quads') gl.vertexAttribDivisor(location, 1);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.arrays.set(program, vao);
    return vao;
  }

  draw(program: Program, count: number = this.count): void {
    if (this.kit.lost || this.disposed) return;
    const n = Math.max(0, Math.min(Math.floor(count), this.count));
    if (n === 0) return;
    const gl = this.kit.gl;
    program.use();
    if (program.status !== 'ready') return;
    gl.bindVertexArray(this.arrayFor(program));
    switch (this.mode) {
      case 'quads':
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        break;
      case 'points':
        gl.drawArrays(gl.POINTS, 0, n);
        break;
      case 'lines':
        gl.drawArrays(gl.LINES, 0, n);
        break;
      case 'line-strip':
        gl.drawArrays(gl.LINE_STRIP, 0, n);
        break;
      case 'triangles':
        gl.drawArrays(gl.TRIANGLES, 0, n);
        break;
      case 'triangle-strip':
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, n);
        break;
    }
    gl.bindVertexArray(null);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    untrack(this.kit, this);
  }
}

/** The empty vertex array the full-screen triangle is drawn with: its corners come from gl_VertexID. */
export class FullscreenTriangle implements Resource {
  private vao: WebGLVertexArrayObject | null = null;

  constructor(private readonly kit: Kit) {}

  allocate(): void {
    this.vao = this.kit.gl.createVertexArray();
  }

  release(): void {
    if (this.vao) this.kit.gl.deleteVertexArray(this.vao);
    this.vao = null;
  }

  draw(): void {
    if (this.kit.lost || !this.vao) return;
    const gl = this.kit.gl;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
