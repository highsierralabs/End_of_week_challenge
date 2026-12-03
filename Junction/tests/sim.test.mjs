import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PLAN, SCENARIOS, clonePlan, createRun, cycleLength, phaseAt, runToEnd, score, step } from '../site/sim.mjs';

test('each cycle has protected phases and fixed amber clearances', () => {
  const p = clonePlan();
  assert.equal(cycleLength(p), 62);
  assert.equal(phaseAt(0, p, 0).kind, 'east');
  assert.equal(phaseAt(21, p, 0).kind, 'amber');
  assert.equal(phaseAt(24, p, 0).kind, 'north');
  assert.equal(phaseAt(45, p, 0).kind, 'amber');
  assert.equal(phaseAt(48, p, 0).kind, 'walk');
  assert.equal(phaseAt(62, p, 0).kind, 'east');
  p.offsets[1] = 21;
  assert.equal(phaseAt(0, p, 1).kind, 'amber');
});

test('the same arrivals and plan always reproduce a run', () => {
  const a = runToEnd(SCENARIOS[0], DEFAULT_PLAN), b = runToEnd(SCENARIOS[0], DEFAULT_PLAN);
  assert.deepEqual(score(a), score(b));
  assert.deepEqual(a.history, b.history);
  assert.equal(a.agents.length, b.agents.length);
});

test('short walk time lowers the score and all rounds finish', () => {
  const good = runToEnd(SCENARIOS[1], DEFAULT_PLAN);
  const short = clonePlan(); short.walk = 8;
  const bad = runToEnd(SCENARIOS[1], short);
  assert.equal(good.ended, true);
  assert.equal(bad.ended, true);
  assert.ok(score(bad).clearance > 0);
  assert.ok(score(bad).total < score(good).total);
});

test('all challenge targets are reachable by a timing plan', () => {
  const plans = [
    [14, 12, 18, [54, 36, 30, 31]],
    [12, 12, 18, [44, 20, 33, 52]],
    [14, 14, 16, [31, 50, 10, 40]],
    [32, 17, 17, [25, 36, 40, 38]],
    [12, 14, 16, [0, 34, 15, 23]],
  ];
  SCENARIOS.forEach((scenario, i) => {
    const [east, north, walk, offsets] = plans[i];
    assert.ok(score(runToEnd(scenario, { east, north, walk, offsets })).total >= scenario.target, scenario.name);
  });
});

test('step clamps oversized time jumps', () => {
  const run = createRun(SCENARIOS[0], DEFAULT_PLAN);
  step(run, 99);
  assert.equal(run.time, .25);
});
