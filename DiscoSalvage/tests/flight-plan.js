import { createGame, step, advance, delta } from '../src/game.js';
function pilot(g) {
  const p = g.ship;
  const off = (a, b) => [delta(a.x, b.x, g.w), delta(a.y, b.y, g.h)];
  const dist = (a, b) => Math.hypot(...off(a, b));
  const nearest = (arr) =>
    arr.reduce((best, r) => (!best || dist(p, r) < dist(p, best) ? r : best), null);
  let target =
    g.train.length >= 2 || (g.train.length && !g.cores.some((c) => dist(p, c) < 120))
      ? g.dock
      : nearest(g.cores.filter((c) => c.lock <= 0));
  let aimShoot = false;
  if (!target) {
    target = nearest(g.rocks);
    aimShoot = true;
  }
  if (g.boss) {
    const b = g.boss;
    // Cruise in a wide orbit. Aim at the target between acceleration pulses.
    const ang = Math.atan2(p.y - b.y, p.x - b.x);
    const d = Math.hypot(p.x - b.x, p.y - b.y);
    const desired = ang + 0.75,
      radius = b.r + 112;
    target = { x: b.x + radius * Math.cos(desired), y: b.y + radius * Math.sin(desired) };
    if ((g.secTime % 4 < 2.5 && d > b.r + 70 && !b.warning && !b.firing) || g.ship.inv > 0.1) {
      const [x, y] = off(p, b);
      const err = Math.atan2(Math.sin(Math.atan2(y, x) - p.a), Math.cos(Math.atan2(y, x) - p.a));
      return { left: err < -0.04, right: err > 0.04, up: false, fire: true };
    }
  }
  if (!target) return { fire: true, right: true, up: true };
  const [dx, dy] = off(p, target),
    d = Math.hypot(dx, dy) || 1;
  let vx = (dx / d) * Math.min(185, d * 2.3) - p.vx,
    vy = (dy / d) * Math.min(185, d * 2.3) - p.vy;
  let avoiding = false;
  for (const r of g.rocks) {
    const [rx, ry] = off(p, r);
    const ax = rx + (r.vx - p.vx) * 0.36,
      ay = ry + (r.vy - p.vy) * 0.36,
      range = Math.hypot(ax, ay) || 1;
    const limit = r.r + 60;
    if (range < limit) {
      const rep = (limit - range) * 8;
      vx -= (ax / range) * rep;
      vy -= (ay / range) * rep;
      avoiding = true;
    }
  }
  let fireOnly = aimShoot && d < 330 && !avoiding;
  if (fireOnly) {
    vx = dx;
    vy = dy;
  }
  const angle = Math.atan2(vy, vx),
    error = Math.atan2(Math.sin(angle - p.a), Math.cos(angle - p.a));
  return {
    left: error < -0.035,
    right: error > 0.035,
    up: !fireOnly && Math.abs(error) < 0.55 && Math.hypot(vx, vy) > 15,
    fire: true,
  };
}
export function flightPlan(seed, max = 300 * 60) {
  const g = createGame(1080, 490, seed),
    seq = [],
    events = [];
  for (let t = 0; t < max; t++) {
    const input = pilot(g);
    seq.push(input);
    step(g, input, 1 / 60);
    for (const e of g.events)
      if (['bank', 'clear', 'hit', 'win', 'panel'].includes(e.type))
        events.push([t, e.type, g.sector, g.total]);
    if (g.status === 'interlude') {
      advance(g);
      seq.push('advance');
    }
    if (g.status !== 'playing') break;
  }
  return { g, seq, events };
}
