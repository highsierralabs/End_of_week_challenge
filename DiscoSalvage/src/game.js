export const TAU = Math.PI * 2;
export const SECTORS = [
  { name: 'Prism Belt', quota: 6, rocks: 6, bpm: 106 },
  { name: 'Velvet Rift', quota: 9, rocks: 8, bpm: 114 },
  { name: 'Mirror Moon', quota: 0, rocks: 3, bpm: 122 },
];
export const wrap = (v, size) => ((v % size) + size) % size;
export const delta = (a, b, size) => wrap(b - a + size / 2, size) - size / 2;
export function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function offset(g, a, b) {
  return [delta(a.x, b.x, g.w), delta(a.y, b.y, g.h)];
}
function distance(g, a, b) {
  return Math.hypot(...offset(g, a, b));
}
function move(g, p, dt) {
  p.x = wrap(p.x + p.vx * dt, g.w);
  p.y = wrap(p.y + p.vy * dt, g.h);
}
function event(g, type, p, count = 1) {
  g.events.push({ type, x: p.x, y: p.y, count });
}
function rock(g, x, y, r, kind) {
  const { rand } = g;
  const speed = (11 + rand() * 14 + g.sector * 5) * (r < 22 ? 1.4 : 1);
  const angle = rand() * TAU;
  return {
    x,
    y,
    r,
    kind,
    seed: Math.floor(rand() * 100000),
    spin: rand() * TAU,
    turn: (rand() - 0.5) * 0.65,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    hp: r > 32 ? 3 : r > 20 ? 2 : 1,
    flash: 0,
  };
}
function randomRock(g) {
  let x = 0,
    y = 0;
  for (let i = 0; i < 20; i++) {
    x = g.rand() * g.w;
    y = g.rand() * g.h;
    if (distance(g, g.ship, { x, y }) > 175 && distance(g, g.dock, { x, y }) > 95) break;
  }
  return rock(g, x, y, 24 + g.rand() * 16, g.rand() < 0.5 ? 'chrome' : 'prism');
}
function core(x, y, vx = 0, vy = 0) {
  return { x, y, vx, vy, lock: 0 };
}
function sector(g) {
  const { w, h } = g;
  g.ship = { x: w * 0.42, y: h * 0.54, vx: 0, vy: 0, a: -0.28, inv: 2.5 };
  g.dock = { x: w * 0.76, y: h * 0.53 };
  g.shots = [];
  g.train = [];
  g.cores = [];
  g.rocks = [];
  g.secTime = 0;
  g.delivered = 0;
  g.loads = 0;
  g.layers = 1;
  g.cooldown = 0;
  g.spawn = 4;
  g.thrust = false;
  g.boss = null;
  g.rift = g.sector === 1 ? { x: w * 0.54, y: h * 0.49, r: 105 } : null;
  if (g.sector === 2) {
    g.ship.x = w * 0.18;
    g.ship.a = 0;
    g.boss = {
      x: w * 0.61,
      y: h * 0.48,
      r: Math.min(86, w * 0.127),
      spin: 0,
      panels: Array(8).fill(3),
      beam: 0,
      firing: false,
      warning: false,
    };
    g.layers = 4;
  }
  const anchors = [
    [0.17, 0.26, 36, 'chrome'],
    [0.65, 0.25, 32, 'prism'],
    [0.88, 0.7, 43, 'chrome'],
    [0.29, 0.8, 25, 'prism'],
    [0.91, 0.18, 22, 'prism'],
    [0.51, 0.74, 17, 'chrome'],
  ];
  for (let i = 0; i < SECTORS[g.sector].rocks; i++) {
    const a = anchors[i];
    g.rocks.push(a ? rock(g, a[0] * w, a[1] * h, a[2], a[3]) : randomRock(g));
  }
  if (!g.boss)
    for (let i = 0; i < 3; i++) g.cores.push(core(w * 0.42 + 65 + i * 25, h * 0.54 - 20 - i * 8));
}
export function createGame(w = 1080, h = 530, seed = 1986) {
  const g = {
    w,
    h,
    rand: seeded(seed),
    sector: 0,
    lives: 3,
    score: 0,
    time: 0,
    status: 'playing',
    events: [],
    peak: 0,
    total: 0,
  };
  sector(g);
  return g;
}
function shatter(g, r) {
  g.rocks.splice(g.rocks.indexOf(r), 1);
  g.score += 40;
  event(g, 'shatter', r, r.r);
  if (r.r > 27)
    for (const sign of [-1, 1]) {
      g.rocks.push(rock(g, r.x + sign * 12, r.y, r.r * 0.46, r.kind));
    }
  if (!g.boss)
    for (let i = 0; i < (r.r > 20 ? 3 : 1); i++)
      g.cores.push(core(r.x, r.y, (g.rand() - 0.5) * 100, (g.rand() - 0.5) * 100));
}
function updateShots(g, dt) {
  for (const s of [...g.shots]) {
    move(g, s, dt);
    s.life -= dt;
    const r = g.rocks.find((r) => distance(g, s, r) < r.r + 3);
    if (r) {
      r.flash = 0.12;
      r.hp--;
      s.life = 0;
      if (r.hp <= 0) shatter(g, r);
      else event(g, 'chip', s);
    } else if (g.boss) {
      const b = g.boss,
        dx = s.x - b.x,
        dy = s.y - b.y;
      if (Math.hypot(dx, dy) <= b.r + 4) {
        const i = Math.floor(wrap(Math.atan2(dy, dx) - b.spin, TAU) / (TAU / 8));
        if (b.panels[i] > 0) {
          b.panels[i]--;
          g.score += 60;
          event(g, b.panels[i] ? 'chip' : 'panel', s);
        }
        s.life = 0;
        if (!b.panels.some(Boolean)) {
          g.status = 'won';
          g.score += 2000;
          event(g, 'win', b);
        }
      }
    }
    if (s.life <= 0) g.shots.splice(g.shots.indexOf(s), 1);
  }
}
function spill(g, index) {
  for (const c of g.train.splice(index)) {
    c.vx *= 0.55;
    c.vy *= 0.55;
    c.lock = 1.7;
    g.cores.push(c);
  }
}
function hurt(g) {
  const p = g.ship;
  if (p.inv > 0) return;
  event(g, 'hit', p);
  g.lives--;
  spill(g, 0);
  if (!g.lives) {
    g.status = 'lost';
    return;
  }
  p.x = g.w * 0.17;
  p.y = g.h * 0.52;
  p.vx = p.vy = 0;
  p.inv = 3.5;
}
function cargo(g, dt) {
  const p = g.ship;
  for (const c of [...g.cores]) {
    c.lock -= dt;
    const [dx, dy] = offset(g, c, p),
      d = Math.hypot(dx, dy);
    if (g.rift) {
      const [rx, ry] = offset(g, g.rift, c),
        range = Math.hypot(rx, ry);
      if (range < g.rift.r) {
        c.vx -= ry * 1.5 * dt;
        c.vy += rx * 1.5 * dt;
      }
    }
    if (d < 72 && c.lock <= 0) {
      c.vx += dx * 9 * dt;
      c.vy += dy * 9 * dt;
      if (d < 25) {
        g.cores.splice(g.cores.indexOf(c), 1);
        g.train.push(c);
        g.peak = Math.max(g.peak, g.train.length);
        event(g, 'link', c);
        continue;
      }
    }
    c.vx *= Math.exp(-1.6 * dt);
    c.vy *= Math.exp(-1.6 * dt);
    move(g, c, dt);
  }
  let leader = p;
  for (const [i, c] of g.train.entries()) {
    const [dx, dy] = offset(g, c, leader),
      d = Math.hypot(dx, dy);
    const pull = (Math.max(0, d - 13) * 55) / (d || 1);
    c.vx += (dx * pull - c.vx * 6) * dt;
    c.vy += (dy * pull - c.vy * 6) * dt;
    move(g, c, dt);
    leader = c;
    if (g.rocks.some((r) => distance(g, c, r) < r.r * 0.76)) {
      spill(g, i);
      event(g, 'snap', c);
      break;
    }
  }
  if (
    g.train.length &&
    (distance(g, p, g.dock) < 47 || g.train.some((c) => distance(g, c, g.dock) < 39))
  ) {
    const n = g.train.length;
    g.train = [];
    g.delivered += n;
    g.total += n;
    g.loads++;
    g.score += 100 * n + 25 * n * (n - 1);
    g.layers = Math.min(4, g.loads + 1);
    event(g, 'bank', g.dock, n);
    if (g.delivered >= SECTORS[g.sector].quota && g.layers === 4) {
      g.status = 'interlude';
      g.score += 500;
      event(g, 'clear', g.dock);
    }
  }
}
export function advance(g) {
  if (g.status !== 'interlude') return;
  g.sector++;
  sector(g);
  g.status = 'playing';
}
function moon(g) {
  const b = g.boss,
    p = g.ship;
  b.spin = g.secTime * 0.22;
  b.beam = g.secTime * 0.35;
  const phase = g.secTime % 7;
  b.warning = phase >= 3.5 && phase < 5;
  b.firing = phase >= 5;
  const x = p.x - b.x,
    y = p.y - b.y;
  const beamDist = Math.abs(x * Math.sin(b.beam) - y * Math.cos(b.beam));
  if (Math.hypot(x, y) < b.r + 9 || (b.firing && beamDist < 12)) hurt(g);
}
export function step(g, input, dt) {
  if (g.status !== 'playing') return;
  g.events = [];
  g.time += dt;
  g.secTime += dt;
  g.cooldown -= dt;
  const p = g.ship;
  p.inv = Math.max(0, p.inv - dt);
  p.a += (Number(!!input.right) - Number(!!input.left)) * 3.7 * dt;
  g.thrust = !!input.up;
  if (g.thrust) {
    p.vx += Math.cos(p.a) * 280 * dt;
    p.vy += Math.sin(p.a) * 280 * dt;
  }
  const drag = Math.min(Math.exp(-0.46 * dt), 285 / (Math.hypot(p.vx, p.vy) || 1));
  p.vx *= drag;
  p.vy *= drag;
  move(g, p, dt);
  if (input.fire && g.cooldown <= 0) {
    g.cooldown = 0.16;
    g.shots.push({
      x: p.x + 18 * Math.cos(p.a),
      y: p.y + 18 * Math.sin(p.a),
      vx: p.vx * 0.25 + 485 * Math.cos(p.a),
      vy: p.vy * 0.25 + 485 * Math.sin(p.a),
      life: 1.12,
    });
    event(g, 'fire', p);
  }
  for (const r of g.rocks) {
    r.spin += r.turn * dt;
    r.flash = Math.max(0, r.flash - dt);
    move(g, r, dt);
  }
  updateShots(g, dt);
  if (g.status !== 'playing') return;
  if (g.rocks.some((r) => distance(g, r, p) < r.r * 0.84 + 8)) hurt(g);
  if (g.status !== 'playing') return;
  if (g.boss) {
    moon(g);
    return;
  }
  g.dock.x = g.w * (0.73 + 0.09 * Math.sin(g.secTime * 0.17));
  g.dock.y = g.h * (0.52 + 0.19 * Math.sin(g.secTime * 0.23));
  cargo(g, dt);
  g.spawn -= dt;
  if (g.spawn <= 0 && g.rocks.length < SECTORS[g.sector].rocks) {
    g.rocks.push(randomRock(g));
    g.spawn = 4;
  }
}
