import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, advance, delta, TAU } from '../src/game.js';
const tick = (g, i = {}, n = 1) => {
  for (let k = 0; k < n; k++) step(g, i, 1 / 60);
};
test('flight rotates, thrusts, fires and wraps across the seam', () => {
  const g = createGame();
  g.rocks = [];
  g.ship.x = g.w - 1;
  g.ship.a = 0;
  g.ship.vx = 180;
  tick(g, { up: true, right: true, fire: true }, 10);
  assert.ok(g.ship.x < 60 && g.ship.y > g.h * 0.54 && g.shots.length);
  assert.ok(g.ship.a > 0);
  assert.equal(delta(1078, 2, 1080), 4);
});
test('mirrored rocks fracture and release magnetic cores', () => {
  const g = createGame(),
    r = g.rocks[0],
    before = g.cores.length;
  r.hp = 1;
  g.shots.push({ x: r.x, y: r.y, vx: 0, vy: 0, life: 0.5 });
  tick(g);
  assert.ok(!g.rocks.includes(r));
  assert.equal(g.cores.length, before + 3);
  assert.ok(g.rocks.filter((r) => r.r < 20).length >= 2);
});
test('a train links across the seam and a rock can shear its tail', () => {
  const g = createGame();
  g.rocks = [];
  g.ship.x = 3;
  g.cores = [{ x: g.w - 5, y: g.ship.y, vx: 0, vy: 0, lock: 0 }];
  tick(g);
  assert.equal(g.train.length, 1);
  const c = g.train[0];
  g.rocks = [{ x: c.x, y: c.y, r: 6, vx: 0, vy: 0, spin: 0, turn: 0, hp: 1, flash: 0 }];
  tick(g);
  assert.equal(g.train.length, 0);
  assert.equal(g.cores.length, 1);
  assert.ok(c.lock > 0);
});
test('hauls add layers, award train bonuses and open each sector', () => {
  const g = createGame();
  for (let sector = 0; sector < 2; sector++) {
    g.rocks = [];
    g.cores = [];
    const before = g.score;
    for (let load = 1; load <= 3; load++) {
      Object.assign(g.ship, { x: g.w * 0.73, y: g.h * 0.52 });
      g.train = Array.from({ length: 3 }, () => ({ ...g.ship }));
      tick(g);
      assert.equal(g.layers, load + 1);
    }
    assert.equal(g.status, 'interlude');
    assert.equal(g.score - before, 3 * 450 + 500);
    advance(g);
    assert.equal(g.sector, sector + 1);
  }
  assert.ok(g.boss);
  assert.equal(g.layers, 4);
});
test('warned beams damage exposed ships only while live', () => {
  const g = createGame();
  g.sector = 1;
  g.status = 'interlude';
  advance(g);
  g.rocks = [];
  function onBeam(t) {
    g.secTime = t;
    g.ship.inv = 0;
    Object.assign(g.ship, {
      x: g.boss.x + 130 * Math.cos(t * 0.35),
      y: g.boss.y + 130 * Math.sin(t * 0.35),
    });
    tick(g);
  }
  onBeam(4);
  assert.ok(g.boss.warning);
  assert.equal(g.lives, 3);
  onBeam(5.5);
  assert.equal(g.lives, 2);
  tick(g);
  assert.equal(g.lives, 2);
});
test('destroying the eight rotating panels wins and losing the last hull ends flight', () => {
  const g = createGame();
  g.sector = 1;
  g.status = 'interlude';
  advance(g);
  g.rocks = [];
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 3; j++) {
      const a = g.boss.spin + ((i + 0.5) * TAU) / 8;
      g.shots.push({
        x: g.boss.x + Math.cos(a) * g.boss.r,
        y: g.boss.y + Math.sin(a) * g.boss.r,
        vx: 0,
        vy: 0,
        life: 1,
      });
      tick(g);
    }
  assert.equal(g.status, 'won');
  assert.equal(
    g.boss.panels.reduce((a, b) => a + b),
    0,
  );
  const h = createGame();
  h.lives = 1;
  h.ship.inv = 0;
  Object.assign(h.ship, { x: h.rocks[0].x, y: h.rocks[0].y });
  tick(h);
  assert.equal(h.status, 'lost');
});
