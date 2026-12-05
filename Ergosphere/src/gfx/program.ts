// A shader program that compiles without blocking the page: `allocate` hands the sources to the
// driver and returns, `isComplete` asks whether the driver has finished (free with
// KHR_parallel_shader_compile), and only `finish` reads the link status, which is the call that
// would otherwise stall until the compiler is done.
//
// The one thing to know before changing anything: never ask for COMPILE_STATUS, LINK_STATUS, an
// info log or a uniform location before `isComplete()` is true, except in `finish`. Any of
// those makes the browser wait for the compiler, which is the stall this file exists to avoid.
import { formatShaderLog, type Expansion } from './chunks';
import { type Kit, type Resource } from './kit';
import { ShaderError, type Program, type ProgramStatus } from './types';
import { buildUniformTable, type UniformTable } from './uniforms';
import { countOutputs } from './warm';

export class ProgramImpl implements Program, Resource {
  handle: WebGLProgram | null = null;
  status: ProgramStatus = 'pending';
  error: ShaderError | null = null;
  table: UniformTable = new Map();
  readonly ignored = new Set<string>();
  /** Colour attachments the fragment shader writes (Rev 3, warm.ts). */
  readonly outputs: number;
  /** True once the program has been drawn into a framebuffer of `outputs` attachments by `Gfx.warm` (Rev 3). */
  warmed = false;
  private vertexShader: WebGLShader | null = null;
  private fragmentShader: WebGLShader | null = null;
  private readonly attributes = new Map<string, number>();

  constructor(
    private readonly kit: Kit,
    readonly name: string,
    private readonly vertex: Expansion,
    private readonly fragment: Expansion,
  ) {
    this.outputs = countOutputs(fragment.text);
  }

  allocate(): void {
    if (this.status === 'disposed') return;
    const gl = this.kit.gl;
    this.status = 'pending';
    this.error = null;
    // A restored context builds everything again, the first-draw shaders too (warm.ts).
    this.warmed = false;
    this.table = new Map();
    this.attributes.clear();
    this.handle = null;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    const program = gl.createProgram();
    // Null means the context went away in this instant; the restore will call allocate again.
    if (!vs || !fs || !program) return;
    gl.shaderSource(vs, this.vertex.text);
    gl.compileShader(vs);
    gl.shaderSource(fs, this.fragment.text);
    gl.compileShader(fs);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    this.vertexShader = vs;
    this.fragmentShader = fs;
    this.handle = program;
  }

  release(): void {
    const gl = this.kit.gl;
    if (this.vertexShader) gl.deleteShader(this.vertexShader);
    if (this.fragmentShader) gl.deleteShader(this.fragmentShader);
    if (this.handle) gl.deleteProgram(this.handle);
    this.vertexShader = null;
    this.fragmentShader = null;
    this.handle = null;
  }

  /** True when `finish` would not wait. Costs nothing where the driver compiles in parallel. */
  isComplete(): boolean {
    if (this.status !== 'pending') return true;
    if (!this.handle || this.kit.lost) return false;
    const ext = this.kit.ext.parallel;
    if (!ext) return true;
    return this.kit.gl.getProgramParameter(this.handle, ext.COMPLETION_STATUS_KHR) === true;
  }

  /** `isComplete` for other plans (Rev 3): true when `use` would not wait for the compiler. */
  ready(): boolean {
    return this.isComplete();
  }

  /** Read the result of the link, waiting for it if need be. Throws `ShaderError` on failure. */
  finish(): void {
    if (this.status === 'ready' || this.status === 'disposed') return;
    if (this.status === 'failed') throw this.error ?? new ShaderError(`Program "${this.name}" failed to build.`, this.name);
    const gl = this.kit.gl;
    const program = this.handle;
    if (!program || this.kit.lost || gl.isContextLost()) return;
    const linked = gl.getProgramParameter(program, gl.LINK_STATUS) as boolean | null;
    // A context lost during the wait reports failure with no log: that is not a shader error.
    if (!linked && gl.isContextLost()) return;
    if (!linked) {
      this.error = new ShaderError(this.describeFailure(program), this.name);
      this.status = 'failed';
      this.release();
      throw this.error;
    }
    if (this.vertexShader) {
      gl.detachShader(program, this.vertexShader);
      gl.deleteShader(this.vertexShader);
      this.vertexShader = null;
    }
    if (this.fragmentShader) {
      gl.detachShader(program, this.fragmentShader);
      gl.deleteShader(this.fragmentShader);
      this.fragmentShader = null;
    }
    this.table = buildUniformTable(gl, program);
    this.status = 'ready';
  }

  private describeFailure(program: WebGLProgram): string {
    const gl = this.kit.gl;
    const parts: string[] = [`Program "${this.name}" failed to build.`];
    const stages: [string, WebGLShader | null, Expansion][] = [
      ['vertex', this.vertexShader, this.vertex],
      ['fragment', this.fragmentShader, this.fragment],
    ];
    let compileFailed = false;
    for (const [stage, shader, expansion] of stages) {
      if (!shader || gl.getShaderParameter(shader, gl.COMPILE_STATUS)) continue;
      compileFailed = true;
      parts.push(`${stage} shader:`, formatShaderLog(gl.getShaderInfoLog(shader) ?? '', expansion));
    }
    if (!compileFailed) parts.push(`link: ${(gl.getProgramInfoLog(program) ?? '').replace(/\0/g, '').trim() || 'no message from the driver'}`);
    return parts.join('\n');
  }

  use(): void {
    if (this.status !== 'ready') this.finish();
    if (this.status === 'ready') this.kit.gl.useProgram(this.handle);
  }

  attribute(name: string): number {
    if (this.status !== 'ready') this.finish();
    if (this.status !== 'ready' || !this.handle) return -1;
    let location = this.attributes.get(name);
    if (location === undefined) {
      location = this.kit.gl.getAttribLocation(this.handle, name);
      this.attributes.set(name, location);
    }
    return location;
  }

  dispose(): void {
    if (this.status === 'disposed') return;
    this.kit.resources.delete(this);
    this.release();
    this.status = 'disposed';
  }
}
