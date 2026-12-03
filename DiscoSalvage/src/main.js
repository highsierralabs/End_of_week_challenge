import { createGame, step, advance, SECTORS } from './game.js';
import { renderer } from './art.js';
import { Sound } from './audio.js';
const $ = (s) => document.querySelector(s);
const canvas = $('#space'),
  screen = $('#screen'),
  draw = renderer(canvas),
  guide = $('#guide');
const local = {
  get(k) {
    try {
      return localStorage.getItem('disco-salvage.' + k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('disco-salvage.' + k, v);
    } catch {}
  },
};
const audio = new Sound(local.get('sound') !== 'off');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let g,
  mode = 'ready',
  best = Number(local.get('best')) || 0,
  last = 0,
  acc = 0,
  visual = 0,
  notice = 0,
  particles = [],
  manualResume = false;
const held = new Map(),
  controls = () => Object.fromEntries([...held.values()].map((k) => [k, true]));
const pad = (n) => String(n).padStart(6, '0');
const route = [...document.querySelectorAll('.route li')],
  hulls = [...document.querySelectorAll('#hull i')];
const meters = [...document.querySelectorAll('.meters i')];
const size = () =>
  matchMedia('(max-width:740px) and (orientation:portrait)').matches ? [600, 635] : [1080, 490];
const fresh = () => createGame(...size(), Math.floor(Math.random() * 0xffffffff));
g = fresh();
function resize() {
  const b = screen.getBoundingClientRect(),
    d = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(b.width * d));
  canvas.height = Math.max(1, Math.round(b.height * d));
  const [w, h] = size();
  if (w !== g.w) {
    for (const p of [
      g.ship,
      g.dock,
      g.boss,
      g.rift,
      ...g.rocks,
      ...g.cores,
      ...g.train,
      ...g.shots,
      ...particles,
    ].filter(Boolean)) {
      p.x = (p.x * w) / g.w;
      p.y = (p.y * h) / g.h;
    }
    g.w = w;
    g.h = h;
    if (g.boss) g.boss.r = Math.min(86, w * 0.127);
  }
  draw(g, mode, visual, particles, reduced.matches);
}
new ResizeObserver(resize).observe(screen);
function soundDisplay() {
  $('#sound').setAttribute('aria-pressed', String(audio.enabled));
  $('#sound-text').textContent = audio.enabled ? 'Sound on' : 'Muted';
}
soundDisplay();
$('#sound').onclick = () => {
  audio.setEnabled(!audio.enabled);
  local.set('sound', audio.enabled ? 'on' : 'off');
  soundDisplay();
};
function text(el, value) {
  if (el.textContent !== value) el.textContent = value;
}
function readouts() {
  const s = SECTORS[g.sector],
    ready = mode === 'ready';
  text($('#best'), pad(best));
  text($('#score'), pad(g.score));
  text($('#cargo'), String(g.train.length).padStart(2, '0'));
  text($('#mix'), ready ? 'STANDBY' : ['', 'BASS', 'DRUMS', 'CHORDS', 'LEAD'][g.layers]);
  meters.forEach((m, i) => m.classList.toggle('on', !ready && i < g.layers));
  hulls.forEach((h, i) => h.classList.toggle('off', i >= g.lives));
  $('#hull').setAttribute('aria-label', g.lives + ' lives');
  route.forEach((li, i) => li.classList.toggle('current', g.sector === i));
  text($('#sec-num'), 'SECTOR 0' + (g.sector + 1) + ' / 03');
  text($('#sec-title'), s.name);
  const standing = g.boss
    ? 'PANELS  ' + g.boss.panels.filter((v) => v === 0).length + ' / 8'
    : 'CORES  ' + g.delivered + ' / ' + s.quota + '    ·    HAULS  ' + Math.min(3, g.loads) + ' / 3';
  text($('#objective'), standing);
  text(
    $('#signal'),
    {
      ready: 'CABINET READY',
      playing: 'FLIGHT ACTIVE',
      paused: 'FLIGHT PAUSED',
      interlude: 'SECTOR CLEAR',
      won: 'MOON SHATTERED',
      lost: 'SIGNAL LOST',
    }[mode],
  );
}
function clearInput() {
  held.clear();
  document.querySelectorAll('.touch .held').forEach((b) => b.classList.remove('held'));
}
function show() {
  clearInput();
  acc = 0;
  $('#intro').hidden = mode !== 'ready';
  $('#hud').hidden = mode === 'ready';
  $('#pause').hidden = mode !== 'playing';
  document.body.classList.toggle('in-flight', mode === 'playing');
  const card = $('#overlay');
  card.hidden = ['ready', 'playing'].includes(mode);
  if (!card.hidden) {
    const result = {
      paused: [
        'FLIGHT HOLD',
        'Paused',
        'Your ship and cargo train are holding position.',
        'Resume flight',
      ],
      interlude: [
        'SECTOR 0' + (g.sector + 1) + ' CLEAR',
        SECTORS[g.sector].name + ' cleared',
        g.sector === 0
          ? 'Next stop, Velvet Rift. Its violet current sweeps loose cores into arcs.'
          : 'Next stop, Mirror Moon. Break its eight spinning panels and dodge the sweeping beams.',
        'Enter next sector',
      ],
      won: [
        'SALVAGE COMPLETE',
        'Moon shattered',
        g.total + ' cores delivered · longest train ' + g.peak + ' · score ' + pad(g.score),
        'Fly again',
      ],
      lost: [
        'FLIGHT ENDED',
        'Hull breached',
        g.total + ' cores delivered · longest train ' + g.peak + ' · score ' + pad(g.score),
        'Retry flight',
      ],
    }[mode];
    ['#overlay-kicker', '#overlay-title', '#overlay-copy', '#continue'].forEach((id, i) =>
      text($(id), result[i]),
    );
    $('#continue').focus({ preventScroll: true });
  }
  readouts();
}
function launch() {
  void audio.unlock();
  g = fresh();
  mode = 'playing';
  particles = [];
  notice = 0;
  text($('#toast'), '');
  show();
}
function act() {
  if (mode === 'ready' || mode === 'won' || mode === 'lost') launch();
  else if (mode === 'interlude') {
    advance(g);
    particles = [];
    notice = 0;
    text($('#toast'), '');
    mode = 'playing';
    show();
  } else if (mode === 'paused') {
    void audio.unlock();
    mode = 'playing';
    show();
  }
}
function pause() {
  if (mode === 'playing') {
    mode = 'paused';
    show();
  }
}
$('#launch').onclick = launch;
$('#continue').onclick = act;
$('#pause').onclick = pause;
$('#manual').onclick = () => {
  manualResume = mode === 'playing';
  pause();
  guide.showModal();
  clearInput();
};
guide.addEventListener('close', () => {
  if (manualResume && mode === 'paused' && !document.hidden) act();
  manualResume = false;
});
window.addEventListener('blur', () => {
  clearInput();
  pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearInput();
    pause();
  }
});
const keys = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  Space: 'fire',
};
window.addEventListener('keydown', (e) => {
  if (guide.open || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code === 'Enter' && mode !== 'playing') {
    if (e.target.closest('button') && !['launch', 'continue'].includes(e.target.id)) return;
    e.preventDefault();
    if (!e.repeat) act();
    return;
  }
  if (['KeyP', 'Escape'].includes(e.code)) {
    e.preventDefault();
    if (!e.repeat) {
      if (mode === 'playing') pause();
      else if (mode === 'paused') act();
    }
    return;
  }
  if (mode === 'playing' && keys[e.code]) {
    e.preventDefault();
    held.set(e.code, keys[e.code]);
  }
});
window.addEventListener('keyup', (e) => held.delete(e.code));
for (const b of document.querySelectorAll('[data-control]')) {
  b.addEventListener('pointerdown', (e) => {
    if (mode !== 'playing') return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    held.set(e.pointerId, b.dataset.control);
    b.classList.add('held');
  });
  b.addEventListener('lostpointercapture', (e) => {
    held.delete(e.pointerId);
    b.classList.remove('held');
  });
}
function effects(events) {
  for (const ev of events) {
    audio.fx(ev.type);
    const n =
      { shatter: 18, panel: 24, hit: 24, chip: 4, link: 5, bank: 22, win: 75, snap: 6 }[ev.type] || 0;
    const colors =
      ev.type === 'bank' || ev.type === 'link'
        ? ['#daff71', '#91ffc9']
        : ['#ff74d5', '#b7a5ff', '#93fff7'];
    for (let i = 0; i < (reduced.matches ? n * 0.25 : n); i++) {
      const a = Math.random() * Math.PI * 2,
        speed = 25 + Math.random() * 130,
        life = 0.18 + Math.random() * 0.46;
      particles.push({
        x: ev.x,
        y: ev.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life,
        max: life,
        width: 1 + Math.random() * 2,
        color: colors[i % colors.length],
      });
    }
    const msg = {
      bank: '+' + ev.count + ' CORES  /  ' + ['', 'BASS', 'DRUMS', 'CHORDS', 'FULL MIX'][g.layers],
      snap: 'TRAIN SEVERED',
      hit: 'HULL HIT',
      panel: 'PANEL SHATTERED',
    }[ev.type];
    if (msg) {
      text($('#toast'), msg);
      notice = 1.5;
    }
  }
}
function frame(ms) {
  const dt = Math.min(0.08, (ms - last) / 1000 || 0);
  last = ms;
  if (mode === 'playing' || mode === 'ready' || mode === 'won') visual += dt;
  if (mode === 'playing') {
    acc += dt;
    const input = controls();
    while (acc >= 1 / 60 && mode === 'playing') {
      step(g, input, 1 / 60);
      effects(g.events);
      acc -= 1 / 60;
      if (g.status !== 'playing') {
        mode = g.status;
        show();
      }
    }
    notice -= dt;
    if (notice <= 0) text($('#toast'), '');
    if (g.score > best) {
      best = g.score;
      local.set('best', best);
    }
    readouts();
  }
  if (mode === 'playing' || mode === 'won') {
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    particles = particles.filter((p) => p.life > 0);
  }
  audio.run(mode === 'playing', g.sector, g.layers, SECTORS[g.sector].bpm);
  draw(g, mode, visual, particles, reduced.matches);
  requestAnimationFrame(frame);
}
show();
resize();
requestAnimationFrame(frame);
