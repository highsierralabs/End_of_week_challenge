import { seeded, TAU } from './game.js';
const pink = '#ff48c8',
  aqua = '#78ffed',
  lime = '#c6ff4c';
const sin = Math.sin,
  cos = Math.cos;
function line(c, pts, stroke, width = 1) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.stroke();
}
function poly(c, pts, fill, stroke, width = 1) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
}
function ellipse(c, x, y, rx, ry, color) {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fill();
}
function glow(c, x, y, r, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
function spark(c, x, y, r, color) {
  poly(
    c,
    [
      [x, y - r],
      [x + r * 0.15, y - r * 0.16],
      [x + r * 0.85, y],
      [x + r * 0.14, y + r * 0.14],
      [x, y + r],
      [x - r * 0.14, y + r * 0.15],
      [x - r * 0.85, y],
      [x - r * 0.14, y - r * 0.14],
    ],
    color,
  );
}
function sky(w, h, sector, title) {
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const c = layer.getContext('2d'),
    rand = seeded(482 + sector);
  c.fillStyle = '#070918';
  c.fillRect(0, 0, w, h);
  glow(c, w * 0.73, h * 0.43, w * 0.58, sector === 1 ? '#4b1558' : '#102d3f');
  glow(c, w * 0.88, h * 0.69, w * 0.33, '#580e62');
  // Diffuse galactic dust and distant compact stars establish depth behind the curtains.
  for (let i = 0; i < 220; i++) {
    const u = rand(),
      y = h * (0.86 - 0.7 * u + 0.045 * sin(u * 18) + (rand() - 0.5) * 0.29);
    glow(c, u * w, y, h * (0.018 + 0.067 * rand()), i % 4 ? '#8a48810b' : '#90bfef15');
  }
  // Hundreds of fine vertical filaments share curved lower edges, like auroral curtains.
  for (let band = 0; band < 3; band++)
    for (let x = 0; x < w; x += 1.4) {
      const u = x / w,
        wave =
          0.12 * sin(u * 8.8 + band * 0.22) + 0.048 * sin(u * 25 + band * 0.4) + 0.018 * sin(u * 49);
      const y = h * (0.38 + wave + band * 0.045 - 0.19 * u),
        len = h * (0.12 + 0.18 * (1 + sin(u * 11)) + 0.08 * rand());
      const alpha =
        (0.22 + 0.49 * rand()) * (0.78 + 0.22 * sin(u * 65 + 1)) * (title ? 0.56 + 0.44 * u : 0.86);
      const rgb = sector === 1 ? '234,69,255' : band === 2 ? '53,237,204' : '146,255,76';
      const g = c.createLinearGradient(0, y - len, 0, y + 8);
      g.addColorStop(0, 'transparent');
      g.addColorStop(0.77, 'rgba(' + rgb + ',' + alpha * 0.37 + ')');
      g.addColorStop(0.95, 'rgba(' + rgb + ',' + alpha + ')');
      g.addColorStop(1, 'transparent');
      c.fillStyle = g;
      c.fillRect(x, y - len, 1.7, len + 8);
    }
  if (!title) {
    const px = w * (sector === 1 ? 0.81 : 0.15),
      py = h * 0.7,
      pr = h * 0.123;
    glow(c, px, py, pr * 1.6, sector === 1 ? '#ac439f32' : '#2a819838');
    const grad = c.createRadialGradient(
      px - pr * 0.53,
      py - pr * 0.76,
      2,
      px + pr * 0.25,
      py + pr * 0.28,
      pr * 1.52,
    );
    grad.addColorStop(0, sector === 1 ? '#a86785' : '#46878e');
    grad.addColorStop(0.27, sector === 1 ? '#593654' : '#234251');
    grad.addColorStop(0.72, '#111424');
    grad.addColorStop(1, '#151124');
    c.save();
    c.beginPath();
    c.arc(px, py, pr, 0, TAU);
    c.clip();
    c.fillStyle = grad;
    c.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    for (let i = 0; i < 42; i++) {
      const y = py - pr + rand() * pr * 2;
      c.beginPath();
      c.moveTo(px - pr, y);
      c.bezierCurveTo(px - pr * 0.3, y + pr * 0.22, px + pr * 0.4, y + pr * 0.05, px + pr, y - pr * 0.4);
      c.lineWidth = rand() * 3 + 0.4;
      c.strokeStyle = 'rgba(147,160,189,' + (0.025 + rand() * 0.06) + ')';
      c.stroke();
    }
    c.restore();
  }
  for (let i = 0; i < Math.floor((w * h) / 680); i++) {
    const x = rand() * w,
      y = rand() * h,
      b = rand(),
      color = rand() < 0.3 ? '#82d9ff' : '#fff3ff';
    c.globalAlpha = 0.22 + rand() * 0.7;
    if (b > 0.988) spark(c, x, y, 2 + rand() * 3, color);
    else c.fillRect(x, y, b > 0.84 ? 1.6 : 0.9, b > 0.84 ? 1.6 : 0.9);
  }
  c.globalAlpha = 1;
  return layer;
}
function shard(c, x, y, r, angle, hue = 310) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  const p = [
    [0, -r],
    [r * 0.39, -r * 0.18],
    [r * 0.23, r * 0.62],
    [-r * 0.09, r],
    [-r * 0.36, r * 0.09],
  ];
  poly(c, p, 'hsl(' + hue + ' 85% 28%)', 'hsl(' + hue + ' 100% 73%)', Math.max(0.7, r * 0.025));
  poly(c, [p[0], p[1], [r * 0.04, r * 0.04]], 'hsl(' + hue + ' 98% 76%)');
  poly(c, [p[0], [r * 0.04, r * 0.04], p[4]], 'hsl(' + hue + ' 95% 53%)');
  poly(c, [p[1], p[2], p[3], [r * 0.04, r * 0.04]], 'hsl(' + (hue - 34) + ' 85% 39%)');
  line(c, [p[0], [r * 0.04, r * 0.04], p[3]], '#ffc5fc', Math.max(0.6, r * 0.021));
  c.restore();
}
function disco(c, x, y, r, phase, shattered = null) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.23);
  const rows = r > 65 ? 21 : 10,
    columns = rows * 2;
  const project = (lat, lon) => [
    r * cos(lat) * sin(lon),
    r * (sin(lat) + 0.22 * cos(lat) * cos(lon) * (1 - Math.abs(sin(lat)))),
  ];
  ellipse(c, 0, 0, r, r, '#181731');
  for (let j = 0; j < rows; j++) {
    const top = (j / rows - 0.5) * Math.PI,
      bottom = ((j + 1) / rows - 0.5) * Math.PI;
    for (let i = -1; i < columns / 2 + 1; i++) {
      const a = -Math.PI / 2 + ((i + ((phase * 0.6) % 1)) * TAU) / columns;
      const l = Math.max(-Math.PI / 2, a),
        q = Math.min(Math.PI / 2, a + TAU / columns);
      if (q <= l) continue;
      const lat = (top + bottom) / 2,
        lon = (l + q) / 2;
      const nx = cos(lat) * sin(lon),
        ny = sin(lat),
        nz = cos(lat) * cos(lon);
      const tile = (Math.floor(phase * 0.6) - i) * 13 + j * 7;
      const speck = 0.5 + 0.5 * sin(tile * 17.13 + j * 13.47);
      const light = Math.max(0, nz * 0.48 - nx * 0.66 - ny * 0.58);
      const reflection = sin(lat * 8 + nx * 2.1 + 0.6) * 0.5 + 0.5;
      let hue = ny > 0.16 ? 290 + nx * 27 : 202 + nx * 42 + ny * 20;
      let lum = 4 + 33 * light + 26 * reflection + speck * 19;
      if (reflection > 0.82 && light > 0.66) lum += 13;
      if (ny < -0.3 && nx > 0.18) {
        hue = 77 + ny * 12;
        lum += 8;
      }
      if (ny > 0.3 && nx < -0.1) hue = 316;
      const strip = Math.max(0, 1 - Math.abs(ny + 0.28 + 0.44 * nx + 0.1 * sin(nx * 6)) / 0.14);
      const hot = Math.max(0, 1 - Math.hypot((nx + 0.38) * 1.1, (ny + 0.46) * 1.4) / 0.38);
      lum = Math.min(97, lum + strip * 31 + hot * 29);
      const pts = [project(top, l), project(top, q), project(bottom, q), project(bottom, l)];
      const size = r > 65 ? 0.9 : 0.55;
      poly(c, pts, 'hsl(' + hue + ' ' + (50 + reflection * 37) + '% ' + lum + '%)', '#25213c', size);
      if (speck > 0.78) line(c, [pts[0], pts[1]], 'rgba(255,255,255,.65)', size * 0.83);
    }
  }
  c.strokeStyle = '#d2c8ff';
  c.lineWidth = Math.max(0.8, r * 0.012);
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.stroke();
  for (const [px, py, sz] of [
    [-0.42, -0.49, 0.18],
    [0.71, -0.63, 0.12],
    [-0.73, 0.38, 0.08],
    [0.25, 0.71, 0.12],
  ]) {
    const size = r * sz * (0.85 + 0.15 * sin(phase * 2 + px * 10));
    glow(c, px * r, py * r, size * 1.7, '#fff5');
    spark(c, px * r, py * r, size, '#fffaff');
  }
  c.restore();
  if (shattered)
    for (let i = 0; i < 8; i++) {
      const a = shattered.spin + (i * TAU) / 8;
      c.beginPath();
      c.moveTo(x, y);
      c.arc(x, y, r + 1, a, a + TAU / 8);
      c.closePath();
      if (!shattered.panels[i]) {
        c.fillStyle = 'rgba(9,4,31,.92)';
        c.fill();
      }
      c.strokeStyle = shattered.panels[i] ? '#fff9' : '#a34e9b';
      c.lineWidth = 1.5;
      c.stroke();
      if (shattered.panels[i]) {
        c.beginPath();
        c.arc(x, y, r - 3, a + 0.035, a + TAU / 8 - 0.035);
        c.strokeStyle = ['', pink, '#ffdc80', aqua][shattered.panels[i]];
        c.lineWidth = 4;
        c.stroke();
      }
    }
}
// Cache the small mirror balls in rotation phases so a busy field costs a few blits per frame.
const mirrors = new Map();
function smallMirror(c, x, y, r, spin) {
  const radius = Math.ceil(r),
    phase = Math.floor((((spin % 8) + 8) % 8) * 8),
    key = radius * 64 + phase;
  let sprite = mirrors.get(key);
  if (!sprite) {
    sprite = document.createElement('canvas');
    const extent = radius + 4;
    sprite.width = sprite.height = extent * 4;
    const ctx = sprite.getContext('2d');
    ctx.scale(2, 2);
    disco(ctx, extent, extent, radius, phase / 8);
    mirrors.set(key, sprite);
    if (mirrors.size > 240) mirrors.delete(mirrors.keys().next().value);
  }
  const extent = radius + 4;
  c.drawImage(sprite, x - extent, y - extent, extent * 2, extent * 2);
}
function rockArt(c, r) {
  const { x, y } = r,
    size = r.r;
  if (r.kind === 'chrome') {
    shard(c, x + size * 0.62, y - size * 0.4, size * 0.72, 0.65);
    smallMirror(c, x, y, size * 0.93, r.spin + 12);
  } else {
    for (const [dx, dy, k, a, h] of [
      [-0.48, 0.02, 0.71, -0.65, 281],
      [0.38, 0.05, 0.86, 0.75, 303],
      [0.03, -0.12, 1.09, 0.1, 313],
      [-0.13, 0.33, 0.66, -0.29, 291],
    ])
      shard(c, x + dx * size, y + dy * size, size * k, a + 0.25 * sin(r.spin + r.seed), h);
  }
  if (r.flash > 0) glow(c, x, y, size * 1.6, '#fff9');
}
function ship(c, x, y, a, t, flame, inv = 0, scale = 1) {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.scale(scale, scale);
  if (flame) {
    const f = 29 + sin(t * 47) * 5;
    glow(c, -18, 0, 24, '#09e6ff8c');
    poly(
      c,
      [
        [-11, -5],
        [-f - 9, 0],
        [-11, 5],
      ],
      '#448aff',
    );
    poly(
      c,
      [
        [-12, -3],
        [-f, 0],
        [-12, 3],
      ],
      '#91ffff',
    );
  }
  poly(
    c,
    [
      [-16, -13],
      [0, -10],
      [20, 0],
      [0, 10],
      [-16, 13],
      [-10, 3],
      [-10, -3],
    ],
    '#d2c7ff',
    '#331b58',
    1.4,
  );
  poly(
    c,
    [
      [-16, -13],
      [2, -6],
      [20, 0],
      [-6, -3],
    ],
    '#ff56be',
  );
  poly(
    c,
    [
      [-16, 13],
      [-6, 3],
      [20, 0],
      [1, 7],
    ],
    '#a835a7',
  );
  poly(
    c,
    [
      [-7, -4],
      [4, -4],
      [13, 0],
      [4, 4],
      [-7, 4],
    ],
    '#472761',
  );
  poly(
    c,
    [
      [-4, -2],
      [4, -2],
      [9, 0],
      [3, 2],
      [-5, 2],
    ],
    '#86ffff',
  );
  if (inv > 0) {
    c.beginPath();
    c.arc(0, 0, 23, 0, TAU);
    c.strokeStyle = 'rgba(134,255,243,' + (0.25 + 0.22 * sin(t * 12)) + ')';
    c.stroke();
  }
  c.restore();
}
function dock(c, d, t) {
  const { x, y } = d;
  glow(c, x, y, 72, '#ed3cff39');
  c.save();
  c.translate(x, y);
  c.scale(1, 0.54);
  c.rotate(Math.PI / 4);
  c.shadowColor = pink;
  c.shadowBlur = 10;
  c.fillStyle = '#32134a';
  c.fillRect(-32, -32, 64, 64);
  c.shadowBlur = 0;
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 5; j++) {
      c.fillStyle =
        'hsl(' + (285 + 45 * sin(i * 2 + j + t * 2)) + ' 90% ' + (41 + 19 * sin(i + j + t * 3)) + '%)';
      c.fillRect(-30 + i * 12, -30 + j * 12, 11, 11);
    }
  c.strokeStyle = '#ffe7ff';
  c.lineWidth = 2;
  c.strokeRect(-32, -32, 64, 64);
  c.restore();
  c.font = 'bold 9px monospace';
  c.textAlign = 'center';
  c.fillStyle = '#ffb6eb';
  c.fillText('DANCE FLOOR', x, y + 37);
}
function gem(c, p, t) {
  c.save();
  c.translate(p.x, p.y);
  c.rotate(0.18 * sin(t * 2 + p.x));
  poly(
    c,
    [
      [0, -7],
      [5, 0],
      [0, 7],
      [-5, 0],
    ],
    '#b8fc47',
    '#edffb7',
    1,
  );
  poly(
    c,
    [
      [0, -7],
      [5, 0],
      [0, 6],
    ],
    '#53b540',
  );
  c.restore();
}
function link(c, a, b, w, h) {
  if (Math.abs(a.x - b.x) < w / 2 && Math.abs(a.y - b.y) < h / 2)
    line(
      c,
      [
        [a.x, a.y],
        [b.x, b.y],
      ],
      '#c7ff6680',
      1.5,
    );
}
function titleArt(c, w, h, t, small) {
  const x = w * (small ? 0.69 : 0.747),
    y = h * (small ? 0.245 : 0.461),
    r = Math.min(w * (small ? 0.17 : 0.134), h * 0.277);
  glow(c, x, y, r * 2.25, '#c72baa38');
  // A tilted orbit carries crystal debris in front of and behind the mirror ball.
  function debris(front) {
    for (let i = 0; i < 39; i++) {
      const a = i * 2.39996 + t * 0.038,
        side = sin(a);
      if (side > 0 !== front) continue;
      const ring = 1.42 + 0.16 * sin(i * 7.13);
      const dx = cos(a) * r * ring,
        dy = side * r * 0.35 + sin(i * 5) * r * 0.14;
      const px = x + dx * 0.94 + dy * 0.34,
        py = y - dx * 0.34 + dy * 0.94;
      shard(
        c,
        px,
        py,
        r * (0.034 + 0.076 * (0.5 + 0.5 * sin(i * 51))),
        a + i + t * 0.1,
        i % 4 === 0 ? 174 : 308,
      );
    }
  }
  debris(false);
  for (const [dx, dy, k, a, hue] of [
    [0.36, -0.89, 0.62, 0.4, 296],
    [0.68, -0.66, 0.63, 0.76, 313],
    [0.93, -0.42, 0.43, 1.17, 275],
    [-0.82, 0.49, 0.52, -2.32, 293],
    [-0.48, 0.85, 0.42, -2.66, 319],
  ])
    shard(c, x + dx * r, y + dy * r, k * r, a, hue);
  disco(c, x, y, r, t * 0.48);
  debris(true);
  for (const [x0, y0, size, a] of [
    [0.53, 0.15, 11, 0.7],
    [0.92, 0.75, 23, 0.65],
    [0.5, 0.78, 17, -0.5],
    [0.96, 0.25, 10, -0.5],
  ])
    shard(c, x0 * w, y0 * h, size * (small ? 0.65 : 1), a + t * 0.12);
  if (!small) ship(c, w * 0.58, h * 0.79, -0.49, t, true, 0, 1.16);
}
export function renderer(canvas) {
  const c = canvas.getContext('2d', { alpha: false });
  let key = '',
    bg;
  return (g, mode, t, particles, reduced = false) => {
    const title = mode === 'ready',
      w = g.w,
      h = g.h,
      small = w < 740;
    const k = [w, h, g.sector, title].join('/');
    if (k !== key) {
      bg = sky(w, h, g.sector, title);
      key = k;
    }
    c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    c.drawImage(bg, 0, 0);
    if (title) {
      titleArt(c, w, h, reduced ? 0 : t, small);
      return;
    }
    if (g.rift) {
      const { x, y, r } = g.rift;
      glow(c, x, y, r, '#b424dd39');
      for (let i = 0; i < 30; i++) {
        const a = i * 2.39996 + t * 0.51,
          ring = r * (0.25 + (0.72 * ((i * 7) % 30)) / 30);
        c.beginPath();
        c.arc(x, y, ring, a, a + 0.12 + (i % 4) * 0.034);
        c.strokeStyle = 'rgba(235,125,255,' + (0.11 + 0.07 * (i % 4)) + ')';
        c.lineWidth = 1;
        c.stroke();
      }
    }
    if (!g.boss) dock(c, g.dock, t);
    for (const r of g.rocks) rockArt(c, r);
    if (g.boss && g.status !== 'won') {
      const b = g.boss;
      if (b.firing || b.warning) {
        const len = w + h,
          dx = cos(b.beam) * len,
          dy = sin(b.beam) * len;
        c.setLineDash(b.warning ? [9, 12] : []);
        const points = [
          [b.x - dx, b.y - dy],
          [b.x + dx, b.y + dy],
        ];
        line(c, points, b.warning ? '#ffaa686e' : '#ff399e80', b.warning ? 2 : 18);
        if (b.firing) line(c, points, '#fff1c8', 4);
        c.setLineDash([]);
      }
      // The exposed inner spindle remains visible through destroyed armor sectors.
      glow(c, b.x, b.y, b.r * 0.9, '#ff25d14d');
      disco(c, b.x, b.y, b.r * 0.32, -b.spin * 3);
      for (let i = 0; i < 8; i++) {
        const a = b.spin + ((i + 0.5) * TAU) / 8;
        line(
          c,
          [
            [b.x + b.r * 0.31 * cos(a), b.y + b.r * 0.31 * sin(a)],
            [b.x + b.r * 0.74 * cos(a), b.y + b.r * 0.74 * sin(a)],
          ],
          '#c67dcd',
          2,
        );
      }
      c.save();
      c.beginPath();
      for (let i = 0; i < 8; i++)
        if (b.panels[i]) {
          c.moveTo(b.x, b.y);
          c.arc(b.x, b.y, b.r + 3, b.spin + (i * TAU) / 8, b.spin + ((i + 1) * TAU) / 8);
          c.closePath();
        }
      c.clip();
      disco(c, b.x, b.y, b.r, b.spin * 4, b);
      c.restore();
    }
    g.cores.forEach((p) => gem(c, p, t));
    let lead = g.ship;
    for (const p of g.train) {
      link(c, lead, p, w, h);
      gem(c, p, t);
      lead = p;
    }
    for (const s of g.shots)
      line(
        c,
        [
          [s.x - s.vx * 0.022, s.y - s.vy * 0.022],
          [s.x, s.y],
        ],
        '#b5fffd',
        3,
      );
    if (g.status !== 'lost') ship(c, g.ship.x, g.ship.y, g.ship.a, t, g.thrust, g.ship.inv);
    for (const p of particles) {
      c.globalAlpha = Math.max(0, p.life / p.max);
      line(
        c,
        [
          [p.x - p.vx * 0.024, p.y - p.vy * 0.024],
          [p.x, p.y],
        ],
        p.color,
        p.width,
      );
    }
    c.globalAlpha = 1;
  };
}
