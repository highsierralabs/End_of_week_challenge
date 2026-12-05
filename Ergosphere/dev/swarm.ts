// The swarm's dev page (plan T33): the GPU step against the Float64 reference (src/swarm/
// integrate.ts) in frozen potentials, frame by frame with the same fields, and the cost of the
// step and the draw at the phone's and the desktop's particle counts. Drive it with
// `window.swarmDev.run(name)` or `?check=name`, which leaves the result in `window.swarmCheck`.
//
// The one thing to know before changing anything: the GPU and the CPU are handed exactly the
// same fields (tests/swarm/frozen.ts) and the GPU's particles start from the CPU's numbers rounded
// to Float32, so what differs is Float32 against Float64 and nothing else.
import { createGfx, type Gfx } from '../src/gfx/index';
import { AU_M, SIM_LENGTH_M } from '../src/contracts/units';
import { SWARM_ETA, swarmAdvance, type SwarmField, type SwarmParticle } from '../src/swarm/integrate';
import { createPointUniforms, createSwarmEngine, type SwarmEngine } from '../src/render/swarm/engine';
import { createStepUniforms, packStep } from '../src/render/swarm/pack';
import { atPericentre, binary, binaryField, jacobi, keplerEnergy, staticBody, staticHole } from '../tests/swarm/frozen';

type Result = Record<string, unknown> & { pass: boolean };
declare global {
  interface Window {
    swarmDev?: { run(name: string): Promise<Result> };
    swarmCheck?: Result | { error: string };
  }
}

const SUN = SIM_LENGTH_M / AU_M;
const SUN_R = 6.957e8 / AU_M;
const canvas = document.getElementById('c') as HTMLCanvasElement;
canvas.width = 64;
canvas.height = 64;
const gfx: Gfx = createGfx(canvas);
const logEl = document.getElementById('log') as HTMLElement;
const log = (s: string): void => { logEl.textContent = s; };
const fix = (x: number): number => Number(x.toPrecision(3));

async function settle(): Promise<void> {
  await gfx.compile();
}

function upload(engine: SwarmEngine, ps: readonly SwarmParticle[]): void {
  const pos = new Float32Array(4 * engine.capacity);
  const vel = new Float32Array(4 * engine.capacity);
  ps.forEach((p, i) => {
    pos.set([p.x[0]!, p.x[1]!, p.x[2]!, 1], 4 * i);
    vel.set([p.v[0]!, p.v[1]!, p.v[2]!, p.lag], 4 * i);
  });
  engine.seed(pos, vel);
}

/** Run `frames` frames on the CPU and the GPU with the same fields; read the GPU back every `every` frames and hand both to `measure`. */
async function compare(ps: SwarmParticle[], frames: number, fieldAt: (f: number) => SwarmField, maxSub: number, every: number, measure: (f: number, gpu: { pos: Float32Array; vel: Float32Array }) => void): Promise<void> {
  const engine = createSwarmEngine(gfx, 256)!;
  await settle();
  // The CPU starts from the GPU's rounded numbers.
  for (const p of ps) for (let c = 0; c < 3; c++) { p.x[c] = Math.fround(p.x[c]!); p.v[c] = Math.fround(p.v[c]!); }
  upload(engine, ps);
  const u = createStepUniforms();
  for (let f = 1; f <= frames; f++) {
    const field = fieldAt(f);
    for (const p of ps) swarmAdvance(field, p, maxSub);
    engine.step(packStep(u, field, [0, 0, 0], maxSub, SWARM_ETA));
    if (f % every === 0) measure(f, await engine.read());
  }
  engine.dispose();
}

const checks: Record<string, () => Promise<Result>> = {
  async kepler() {
    const a = 2.7;
    const period = 2 * Math.PI * Math.sqrt((a * a * a) / SUN);
    const span = period / 50;
    const es = [0, 0.15, 0.3];
    const ps = es.map((e) => { const s = atPericentre(SUN, a * (1 - e), e); return { x: s.x, v: s.v, lag: 0, alive: true }; });
    const e0 = ps.map((p) => keplerEnergy(SUN, p.x, p.v));
    const worstGpu = es.map(() => 0);
    const worstCpu = es.map(() => 0);
    const worstPos = es.map(() => 0);
    const field: SwarmField = { span, holes: [], bodies: [staticBody([0, 0, 0], SUN, SUN_R)] };
    await compare(ps, 5000, () => field, 64, 50, (_f, g) => {
      es.forEach((_e, i) => {
        const x = [g.pos[4 * i]!, g.pos[4 * i + 1]!, g.pos[4 * i + 2]!];
        const v = [g.vel[4 * i]!, g.vel[4 * i + 1]!, g.vel[4 * i + 2]!];
        worstGpu[i] = Math.max(worstGpu[i]!, Math.abs(keplerEnergy(SUN, x, v) / e0[i]! - 1));
        worstCpu[i] = Math.max(worstCpu[i]!, Math.abs(keplerEnergy(SUN, ps[i]!.x, ps[i]!.v) / e0[i]! - 1));
        worstPos[i] = Math.max(worstPos[i]!, Math.hypot(x[0]! - ps[i]!.x[0]!, x[1]! - ps[i]!.x[1]!, x[2]! - ps[i]!.x[2]!) / a);
      });
    });
    // After 100 orbits the two runs differ in phase by rounding grown over 5,000 frames; energy is the fair test.
    const pass = worstGpu.every((w, i) => w < Math.max(3 * worstCpu[i]!, 2e-5));
    return { pass, orbits: 100, eccentricities: es, energyDriftGpu: worstGpu.map(fix), energyDriftCpu: worstCpu.map(fix), positionGapOverA: worstPos.map(fix) };
  },
  async jacobi() {
    const b = binary(SUN * (1 - 1e-3), SUN * 1e-3, 5.2, SUN_R, 4.8e-4);
    const pj = (2 * Math.PI) / b.omega;
    const span = pj / 1000;
    const ps = [3, 2.2, 3.8].map((r) => ({ x: [r, 0, 0.05], v: [0, Math.sqrt(SUN / r), 0], lag: 0, alive: true }));
    const c0 = ps.map((p) => jacobi(b, 0, p.x, p.v));
    const worstGpu = ps.map(() => 0);
    const worstCpu = ps.map(() => 0);
    await compare(ps, 20000, (f) => binaryField(b, (f - 1) * span, f * span), 64, 200, (f, g) => {
      ps.forEach((p, i) => {
        const x = [g.pos[4 * i]!, g.pos[4 * i + 1]!, g.pos[4 * i + 2]!];
        const v = [g.vel[4 * i]!, g.vel[4 * i + 1]!, g.vel[4 * i + 2]!];
        worstGpu[i] = Math.max(worstGpu[i]!, Math.abs(jacobi(b, f * span, x, v) / c0[i]! - 1));
        worstCpu[i] = Math.max(worstCpu[i]!, Math.abs(jacobi(b, f * span, p.x, p.v) / c0[i]! - 1));
      });
    });
    return { pass: worstGpu.every((w) => w < 1e-4), jupiterOrbits: 20, radiiAu: [3, 2.2, 3.8], jacobiDriftGpu: worstGpu.map(fix), jacobiDriftCpu: worstCpu.map(fix) };
  },
  async pass() {
    // Units of the hole's mass; the same pass as tests/swarm/integrate.test.ts.
    const field: SwarmField = { span: 2000, holes: [staticHole(1, 0.7)], bodies: [] };
    const ps = [{ x: [-4000, 400, 30], v: [0.05, 0, 0], lag: 0, alive: true }, { x: [-4000, 0.5, 0], v: [0.2, 0, 0], lag: 0, alive: true }];
    let gpu: { pos: Float32Array; vel: Float32Array } = { pos: new Float32Array(8), vel: new Float32Array(8) };
    await compare(ps, 100, () => field, 64, 100, (_f, g) => { gpu = g; });
    const p = ps[0]!;
    const dv = Math.hypot(gpu.vel[0]! - p.v[0]!, gpu.vel[1]! - p.v[1]!, gpu.vel[2]! - p.v[2]!) / Math.hypot(p.v[0]!, p.v[1]!, p.v[2]!);
    const turnDeg = (Math.atan2(gpu.vel[1]!, gpu.vel[0]!) * 180) / Math.PI;
    return { pass: dv < 1e-3 && gpu.pos[7]! === 0 && !ps[1]!.alive, turnDegGpu: fix(turnDeg), velocityGapGpuCpu: fix(dv), plungerSwallowedGpu: gpu.pos[7]! === 0, plungerSwallowedCpu: !ps[1]!.alive };
  },
  async cost() {
    // A belt of particles round a Sun with nine other bodies and a hole: the asteroid scene's load.
    const out: Record<string, unknown> = {};
    const target = gfx.target({ width: 1600, height: 900, format: 'rgba16f', depth: true });
    for (const n of [4096, 16384, 32768]) {
      const engine = createSwarmEngine(gfx, n)!;
      await settle();
      const ps: SwarmParticle[] = [];
      for (let i = 0; i < n; i++) {
        const r = 2.1 + (1.2 * i) / n;
        const th = i * 2.399963;
        const v = Math.sqrt(SUN / r);
        ps.push({ x: [r * Math.cos(th), r * Math.sin(th), 0.02 * Math.sin(i)], v: [-v * Math.sin(th), v * Math.cos(th), 0], lag: 0, alive: true });
      }
      upload(engine, ps);
      const bodies = [staticBody([0, 0, 0], SUN, SUN_R)];
      for (let k = 1; k <= 9; k++) bodies.push(staticBody([0.4 * k * k, 0.3 * k, 0], SUN * 3e-6 * k, 4e-5));
      const field: SwarmField = { span: (2e6 / 60) * (3e8 / AU_M), holes: [{ ...staticHole(SUN, 0), p0: [3, 3, 1], p1: [3, 3, 1] }], bodies };
      const u = packStep(createStepUniforms(), field, [0, 0, 0], 64, SWARM_ETA);
      const pu = createPointUniforms();
      pu.u_cam.set([0, -6, 5]);
      pu.u_toRender = 1;
      const f = [0, 0.77, -0.64];
      pu.u_fwd.set(f);
      pu.u_right.set([1, 0, 0]);
      pu.u_up.set([0, 0.64, 0.77]);
      pu.u_tan.set([0.7, 0.4]);
      pu.u_look.set([0.42, 0.36, 0.3, 1.1]);
      const steps: number[] = [];
      const draws: number[] = [];
      for (let frame = 0; frame < 120; frame++) {
        gfx.timers.frame(performance.now());
        gfx.timers.begin('swarm step');
        engine.step(u);
        gfx.timers.end();
        gfx.bind(target);
        gfx.clear(0, 0, 0, 0, true);
        gfx.timers.begin('swarm draw');
        engine.draw(pu, n);
        gfx.timers.end();
        await new Promise((r) => requestAnimationFrame(r));
        const s = gfx.timers.last('swarm step');
        const d = gfx.timers.last('swarm draw');
        if (frame > 20 && s !== null) steps.push(s);
        if (frame > 20 && d !== null) draws.push(d);
      }
      const med = (xs: number[]): number | null => (xs.length ? fix([...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)]!) : null);
      out[`n${n}`] = { stepMsMedian: med(steps), drawMsMedian: med(draws), samples: steps.length };
      engine.dispose();
    }
    target.dispose();
    return { pass: true, gpuTimer: gfx.timers.gpu, renderer: gfx.caps.renderer, ...out };
  },
};

async function run(name: string): Promise<Result> {
  const check = checks[name];
  if (!check) throw new Error(`no check "${name}"`);
  log(`Running ${name}...`);
  const result = await check();
  log(`${name}\n${JSON.stringify(result, null, 2)}`);
  return result;
}

window.swarmDev = { run };
document.querySelectorAll<HTMLButtonElement>('button[data-check]').forEach((b) => b.addEventListener('click', () => { void run(b.dataset.check!); }));
const wanted = new URLSearchParams(location.search).get('check');
if (wanted) run(wanted).then((r) => { window.swarmCheck = r; }, (e: unknown) => { window.swarmCheck = { error: String(e) }; log(String(e)); });
