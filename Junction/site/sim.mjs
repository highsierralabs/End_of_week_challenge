// Junction's deterministic, deliberately abstract traffic model. No external data.
export const CROSSINGS = [
  { x: .32, y: .32, name: 'Northwest' },
  { x: .68, y: .32, name: 'Northeast' },
  { x: .32, y: .68, name: 'Southwest' },
  { x: .68, y: .68, name: 'Southeast' },
];

export const SCENARIOS = [
  { name: 'Morning thread', kicker: '01 / COMMUTE', description: 'Two eastbound corridors fill. A bus needs a clean run through both lights.', seed: 281, duration: 180, rates: [10, 4, 5, 4], bus: .12, bike: .09, people: 8, target: 76, accent: '#ffcc55' },
  { name: 'School bell', kicker: '02 / CROSSING', description: 'The north crossings are crowded. Give people enough time to reach the far curb.', seed: 407, duration: 180, rates: [6, 6, 5, 5], bus: .07, bike: .13, people: 17, target: 75, accent: '#73e9d6' },
  { name: 'Market hour', kicker: '03 / BALANCE', description: 'Delivery traffic and cyclists share the avenues. One green wave cannot serve everyone.', seed: 829, duration: 180, rates: [8, 7, 9, 4], bus: .08, bike: .19, people: 12, target: 75, accent: '#f48cba' },
  { name: 'Stadium spill', kicker: '04 / SURGE', description: 'A short rush lands at the west edge. Keep the queues from swallowing the next block.', seed: 1229, duration: 180, rates: [15, 4, 8, 5], bus: .1, bike: .06, people: 14, target: 66, accent: '#b39aff' },
  { name: 'Night pulse', kicker: '05 / FINESSE', description: 'Every mode moves at once. Find a plan that stays fair after the obvious rush is gone.', seed: 1901, duration: 180, rates: [8, 8, 8, 8], bus: .14, bike: .14, people: 15, target: 72, accent: '#9dd8ff' },
];

export const DEFAULT_PLAN = Object.freeze({ east: 21, north: 21, walk: 14, offsets: [0, 0, 0, 0] });
export function clonePlan(p = DEFAULT_PLAN) { return { east: p.east, north: p.north, walk: p.walk, offsets: [...p.offsets] }; }
export function cycleLength(p) { return p.east + p.north + p.walk + 6; }
export function phaseAt(t, p, junction) {
  const c = cycleLength(p);
  const q = ((t + p.offsets[junction]) % c + c) % c;
  if (q < p.east) return { kind: 'east', left: p.east - q, q };
  if (q < p.east + 3) return { kind: 'amber', left: p.east + 3 - q, q };
  if (q < p.east + 3 + p.north) return { kind: 'north', left: p.east + 3 + p.north - q, q };
  if (q < p.east + 6 + p.north) return { kind: 'amber', left: p.east + 6 + p.north - q, q };
  return { kind: 'walk', left: c - q, q };
}

function rng(seed) { let n = seed >>> 0; return () => { n = (Math.imul(1664525, n) + 1013904223) >>> 0; return n / 4294967296; }; }
const roadCoord = [.305, .335, .665, .695];
// Four corridors, each with two opposing lanes. Progress is a fraction of the map.
const ROADS = [
  { axis: 'x', lane: roadCoord[0], dir: 1, group: 0, crosses: [0, 1] },
  { axis: 'x', lane: roadCoord[1], dir: -1, group: 0, crosses: [1, 0] },
  { axis: 'x', lane: roadCoord[2], dir: 1, group: 0, crosses: [2, 3] },
  { axis: 'x', lane: roadCoord[3], dir: -1, group: 0, crosses: [3, 2] },
  { axis: 'y', lane: roadCoord[1], dir: 1, group: 1, crosses: [0, 2] },
  { axis: 'y', lane: roadCoord[0], dir: -1, group: 1, crosses: [2, 0] },
  { axis: 'y', lane: roadCoord[3], dir: 1, group: 1, crosses: [1, 3] },
  { axis: 'y', lane: roadCoord[2], dir: -1, group: 1, crosses: [3, 1] },
];
export { ROADS };

export function createRun(scenario, plan) {
  const rand = rng(scenario.seed);
  const agents = [];
  let id = 0;
  // Pre-sample all arrivals: identical demand across plans. Rate is agents/min per lane.
  ROADS.forEach((road, ri) => {
    let t = rand() * 4;
    while (t < scenario.duration - 10) {
      const rate = scenario.rates[Math.floor(ri / 2)] * (scenario.name === 'Stadium spill' && t < 75 && ri < 2 ? 1.6 : 1);
      t += -Math.log(Math.max(1e-9, 1 - rand())) * 60 / rate;
      if (t >= scenario.duration - 10) break;
      const choice = rand();
      const kind = choice < scenario.bus ? 'bus' : choice < scenario.bus + scenario.bike ? 'bike' : 'car';
      agents.push({ id: id++, road: ri, kind, arrival: t, progress: -.10, crossed: 0, delay: 0, done: false });
    }
  });
  const walkers = [];
  for (let j = 0; j < 4; j++) {
    let t = rand() * 3;
    while (t < scenario.duration - 10) {
      t += -Math.log(Math.max(1e-9, 1 - rand())) * 60 / (scenario.people / 4);
      if (t < scenario.duration - 10) walkers.push({ id: id++, junction: j, arrival: t, wait: 0, progress: 0, started: false, done: false, unsafe: false });
    }
  }
  return { scenario, plan: clonePlan(plan), time: 0, agents, walkers, completed: [], walked: [], history: [], lastSample: 0, ended: false };
}

function crossingPosition(road, j) { return road.axis === 'x' ? CROSSINGS[j].x : CROSSINGS[j].y; }
function axisPosition(a) { return a.road === undefined ? 0 : a.progress; }
export function step(run, dt = .1) {
  if (run.ended) return;
  dt = Math.min(.25, Math.max(.01, dt));
  run.time += dt;
  const { plan, scenario } = run;
  const sorted = run.agents.filter(a => !a.done && a.arrival <= run.time).sort((a, b) => b.progress - a.progress);
  const leader = new Map();
  for (const a of sorted) {
    const road = ROADS[a.road];
    const speed = a.kind === 'bike' ? .024 : a.kind === 'bus' ? .029 : .034;
    let next = a.progress + speed * dt;
    if (leader.has(a.road)) next = Math.min(next, leader.get(a.road) - (a.kind === 'bus' ? .045 : .025));
    // Stop just before each controlled crossing until its protected phase.
    for (let k = a.crossed; k < 2; k++) {
      const x = crossingPosition(road, road.crosses[k]);
      const at = road.dir === 1 ? x : 1 - x;
      const stop = at - .045;
      if (a.progress <= stop + .002 && next > stop && phaseAt(run.time, plan, road.crosses[k]).kind !== (road.group ? 'north' : 'east')) {
        next = Math.min(next, stop);
        break;
      }
      if (next > at + .045) a.crossed = k + 1;
    }
    next = Math.max(a.progress, next);
    if (next - a.progress < speed * dt * .5) a.delay += dt;
    a.progress = next;
    leader.set(a.road, next);
    if (a.progress > 1.1) { a.done = true; run.completed.push(a); }
  }
  for (const w of run.walkers) {
    if (w.done || w.arrival > run.time) continue;
    const phase = phaseAt(run.time, plan, w.junction);
    if (!w.started) {
      if (phase.kind === 'walk' && phase.left >= 13) { w.started = true; }
      else w.wait += dt;
    }
    if (w.started) { w.progress += dt / 13; if (w.progress >= 1) { w.done = true; run.walked.push(w); } }
  }
  if (run.time - run.lastSample >= 2) {
    run.lastSample = run.time;
    run.history.push({ time: run.time, queue: sorted.filter(a => !a.done && a.delay > 1 && a.progress < 1).length, finished: run.completed.length });
  }
  if (run.time >= scenario.duration) run.ended = true;
}

export function score(run) {
  const { completed, walked, agents, walkers, scenario } = run;
  const active = agents.filter(a => a.arrival <= Math.min(run.time, scenario.duration - 10));
  const activeWalk = walkers.filter(w => w.arrival <= Math.min(run.time, scenario.duration - 10));
  const vehicleDelay = completed.length ? completed.reduce((n, a) => n + a.delay * (a.kind === 'bus' ? 4 : a.kind === 'bike' ? 2 : 1), 0) /
    completed.reduce((n, a) => n + (a.kind === 'bus' ? 4 : a.kind === 'bike' ? 2 : 1), 0) : 0;
  const pedestrianWait = activeWalk.length ? activeWalk.reduce((n, w) => n + w.wait, 0) / activeWalk.length : 0;
  const backlog = active.length - completed.length;
  const clearance = run.plan.walk >= 13 ? 0 : (13 - run.plan.walk) * 4;
  // Scores are game scores, not estimates of real-world injury or emissions.
  const total = Math.max(0, Math.min(100, Math.round(100 - vehicleDelay * .45 - pedestrianWait * .4 - backlog * .14 - clearance)));
  return { total, vehicleDelay, pedestrianWait, backlog, clearance, completed: completed.length, walkers: walked.length, active: active.length, activeWalk: activeWalk.length, target: scenario.target };
}

export function runToEnd(scenario, plan) { const run = createRun(scenario, plan); while (!run.ended) step(run, .2); return run; }
