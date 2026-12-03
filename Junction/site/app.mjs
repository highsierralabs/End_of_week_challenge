import { CROSSINGS, DEFAULT_PLAN, ROADS, SCENARIOS, clonePlan, createRun, cycleLength, phaseAt, score, step } from './sim.mjs';

const $ = id => document.getElementById(id);
const map = $('map'), ctx = map.getContext('2d');
const chart = $('chart'), chartCtx = chart.getContext('2d');
let scenarioIndex = 0, selected = 0, plan = clonePlan(), run = null, playing = false, speed = 3, lastFrame = 0;
let best = {};
try { best = JSON.parse(localStorage.getItem('junction-best-v1') || '{}'); } catch { best = {}; }

function fit(canvas, context) {
  const rect = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width * dpr)), h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [rect.width, rect.height];
}

function setText(id, value) { $(id).textContent = value; }
function selectJunction(i) {
  selected = i; setText('junctionName', CROSSINGS[i].name.toUpperCase()); setText('offsetValue', plan.offsets[i] + 's');
  [...$('junctionPicker').children].forEach((b, j) => { b.classList.toggle('active', j === i); b.setAttribute('aria-pressed', j === i ? 'true' : 'false'); });
}
function resetRun() {
  run = createRun(SCENARIOS[scenarioIndex], plan);
  playing = false;
  setText('runLabel', 'RUN THE CITY'); setText('runIcon', '▶'); setText('runState', 'READY TO RUN');
  updateReadout();
}
function updatePlan() {
  plan.east = Number($('east').value); plan.north = Number($('north').value); plan.walk = Number($('walk').value);
  for (const id of ['east', 'north', 'walk']) setText(id + 'Value', plan[id] + 's');
  setText('cycleValue', cycleLength(plan) + 's');
  selectJunction(selected);
  const c = cycleLength(plan);
  $('cycleBar').innerHTML = [
    [plan.east, '#ffcf59'], [3, '#8b8b91'], [plan.north, '#74ead9'], [3, '#8b8b91'], [plan.walk, '#ff7bab'],
  ].map(([n, color]) => `<i style="width:${n / c * 100}%;background:${color}"></i>`).join('');
  resetRun();
}
function selectScenario(i) {
  scenarioIndex = i; selected = 0; plan = clonePlan(DEFAULT_PLAN);
  for (const id of ['east', 'north', 'walk']) $(id).value = plan[id];
  const s = SCENARIOS[i];
  setText('scenarioKicker', s.kicker); setText('scenarioName', s.name); setText('stageName', s.name.toUpperCase()); setText('scenarioDescription', s.description); setText('target', s.target);
  document.documentElement.style.setProperty('--scenario-accent', s.accent);
  for (const [j, button] of [...$('scenarioTabs').children].entries()) { button.classList.toggle('active', j === i); button.setAttribute('aria-current', j === i ? 'step' : 'false'); }
  updatePlan();
}
SCENARIOS.forEach((s, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = String(i + 1).padStart(2, '0'); b.title = s.name; b.setAttribute('aria-label', `Challenge ${i + 1}: ${s.name}`); b.addEventListener('click', () => selectScenario(i)); $('scenarioTabs').append(b); });
CROSSINGS.forEach((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = `0${i + 1}`; b.setAttribute('aria-label', `Select ${c.name} intersection`); b.addEventListener('click', () => selectJunction(i)); $('junctionPicker').append(b); });
for (const id of ['east', 'north', 'walk']) $(id).addEventListener('input', updatePlan);
for (const [id, delta] of [['offsetMinus', -2], ['offsetPlus', 2]]) $(id).addEventListener('click', () => { plan.offsets[selected] = (plan.offsets[selected] + delta + cycleLength(plan)) % cycleLength(plan); updatePlan(); });
$('presetButton').addEventListener('click', () => {
  const presets = [
    { east: 14, north: 12, walk: 18, offsets: [54, 36, 30, 31] },
    { east: 12, north: 12, walk: 18, offsets: [44, 20, 33, 52] },
    { east: 14, north: 14, walk: 16, offsets: [31, 50, 10, 40] },
    { east: 32, north: 17, walk: 17, offsets: [25, 36, 40, 38] },
    { east: 12, north: 14, walk: 16, offsets: [0, 34, 15, 23] },
  ];
  plan = clonePlan(presets[scenarioIndex]);
  plan.offsets = plan.offsets.map(n => n % cycleLength(plan));
  for (const id of ['east', 'north', 'walk']) $(id).value = plan[id];
  updatePlan();
});
$('resetButton').addEventListener('click', resetRun);
$('runButton').addEventListener('click', () => {
  if (run.ended) resetRun();
  playing = !playing; setText('runLabel', playing ? 'PAUSE THE CITY' : 'RESUME THE CITY'); setText('runIcon', playing ? 'Ⅱ' : '▶'); setText('runState', playing ? 'SIMULATION LIVE' : 'PAUSED');
});
document.querySelectorAll('.speed').forEach(button => button.addEventListener('click', () => { speed = Number(button.dataset.speed); document.querySelectorAll('.speed').forEach(b => b.classList.toggle('active', b === button)); }));
$('howButton').addEventListener('click', () => $('helpDialog').showModal());

function line(x1, y1, x2, y2, color, width = 1) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
function box(x, y, w, h, fill, radius = 0) { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fill(); }
function label(text, x, y, size, color, align = 'left') { ctx.fillStyle = color; ctx.font = `800 ${size}px Arial, sans-serif`; ctx.textAlign = align; ctx.fillText(text, x, y); }
function mapGeometry(w, h) { const side = Math.min(w * .87, h * .96); return { ox: (w - side) / 2, oy: (h - side) / 2, side }; }
function renderMap() {
  const [w, h] = fit(map, ctx); const { ox, oy, side } = mapGeometry(w, h), xy = (x, y) => [ox + x * side, oy + y * side];
  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, w, h); grad.addColorStop(0, '#17243a'); grad.addColorStop(1, '#111b2d'); ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
  // Small, irregular city blocks give a diagrammatic map some texture without assets.
  for (let row = 0; row < 5; row++) for (let col = 0; col < 5; col++) {
    const px = ox + (col * .21 + .025) * side, py = oy + (row * .21 + .025) * side;
    box(px, py, side * .12, side * .10, (row + col) % 3 === 0 ? '#24344a' : '#1e2d43', 3);
    if ((row * 7 + col * 3) % 4 === 0) box(px + side * .02, py + side * .025, side * .045, side * .028, '#31475b', 2);
  }
  for (const v of [.32, .68]) {
    box(ox, oy + (v - .055) * side, side, side * .11, '#344056');
    box(ox + (v - .055) * side, oy, side * .11, side, '#344056');
    for (let t = .02; t < 1; t += .065) {
      line(...xy(t, v), ...xy(Math.min(t + .032, 1), v), '#7a7d83', 1);
      line(...xy(v, t), ...xy(v, Math.min(t + .032, 1)), '#7a7d83', 1);
    }
  }
  // Pedestrian crossings are visible at each junction.
  CROSSINGS.forEach((c, i) => {
    const [x, y] = xy(c.x, c.y);
    for (let k = -3; k <= 3; k++) { box(x + k * side * .012 - 2, y - side * .075, 4, side * .02, '#d5d8cf'); box(x - side * .075, y + k * side * .012 - 2, side * .02, 4, '#d5d8cf'); }
    const phase = phaseAt(run.time, run.plan, i).kind;
    const color = phase === 'east' ? '#ffcf59' : phase === 'north' ? '#74ead9' : phase === 'walk' ? '#ff7bab' : '#a7a9a9';
    if (i === selected) { ctx.strokeStyle = '#f8f4eb'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.strokeRect(x - side * .075, y - side * .075, side * .15, side * .15); ctx.setLineDash([]); }
    ctx.shadowColor = color; ctx.shadowBlur = 15; box(x - 10, y - 10, 20, 20, '#11172a', 4); box(x - 5, y - 5, 10, 10, color, 2); ctx.shadowBlur = 0;
    label(`0${i + 1}`, x + 14, y + 5, 10, '#f7f5eb');
  });
  const shown = run.agents.filter(a => a.arrival <= run.time && !a.done);
  for (const a of shown) {
    const road = ROADS[a.road], p = road.dir === 1 ? a.progress : 1 - a.progress;
    const [x, y] = road.axis === 'x' ? xy(p, road.lane) : xy(road.lane, p);
    ctx.save(); ctx.translate(x, y); if (road.axis === 'y') ctx.rotate(Math.PI / 2); if (road.dir < 0) ctx.rotate(Math.PI);
    const color = a.kind === 'bus' ? '#ff7bab' : a.kind === 'bike' ? '#74ead9' : '#ffcf59';
    box(-5, -3, a.kind === 'bus' ? 15 : a.kind === 'bike' ? 5 : 9, a.kind === 'bike' ? 3 : 6, color, 2);
    ctx.restore();
  }
  for (const p of run.walkers) if (p.arrival <= run.time && p.started && !p.done) { const c = CROSSINGS[p.junction]; const [x, y] = xy(c.x - .06 + p.progress * .12, c.y - .062); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill(); }
  label('FICTIONAL DISTRICT / 4 CONTROLLED JUNCTIONS', 16, 23, 9, '#8190a7');
  if (!run.time && !playing) { box(w / 2 - 110, h / 2 + side * .18, 220, 28, '#101729cf', 3); label('TUNE THE SIGNALS. THEN PRESS RUN.', w / 2, h / 2 + side * .18 + 19, 10, '#f4e9c7', 'center'); }
}
function renderChart() {
  const [w, h] = fit(chart, chartCtx); const c = chartCtx; c.clearRect(0, 0, w, h);
  const hist = run.history, max = Math.max(10, ...hist.map(x => x.queue));
  c.strokeStyle = '#334158'; c.lineWidth = 1;
  for (let i = 0; i < 4; i++) { const y = 12 + i * (h - 23) / 3; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  if (!hist.length) return;
  c.beginPath(); hist.forEach((p, i) => { const x = p.time / run.scenario.duration * w, y = h - 12 - p.queue / max * (h - 25); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
  c.strokeStyle = '#ffcf59'; c.lineWidth = 2.5; c.stroke();
}
function updateReadout() {
  const time = Math.min(run.time, run.scenario.duration); setText('clock', `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(Math.floor(time % 60)).padStart(2, '0')}`);
  if (!run.ended) { for (const id of ['score', 'vehicleDelay', 'pedestrianWait', 'backlog']) setText(id, '—'); setText('verdict', 'RUN A PLAN TO SEE HOW IT HOLDS UP'); return; }
  const s = score(run); setText('score', s.total); setText('vehicleDelay', `${s.vehicleDelay.toFixed(1)}s`); setText('pedestrianWait', `${s.pedestrianWait.toFixed(1)}s`); setText('backlog', s.backlog);
  const passed = s.total >= s.target; setText('verdict', passed ? 'TARGET CLEARED' : 'TRY ANOTHER TIMING PLAN');
  const reasons = [];
  if (s.clearance) reasons.push(`The ${plan.walk}s walk phase is shorter than the 13s crossing time. That costs ${s.clearance} points.`);
  if (s.backlog > 15) reasons.push(`${s.backlog} travelers were still on the grid after three minutes. Try longer greens or a coordinated offset.`);
  if (s.pedestrianWait > 20) reasons.push(`People waited ${s.pedestrianWait.toFixed(0)} seconds on average. A shorter cycle or longer walk phase may help.`);
  if (!reasons.length) reasons.push(passed ? 'A balanced run. Try changing one phase and see whether the improvement survives.' : 'Close, but the delay adds up. Try shifting neighboring lights into a wave.');
  const previous = best[scenarioIndex];
  if (!previous || s.total > previous) { best[scenarioIndex] = s.total; try { localStorage.setItem('junction-best-v1', JSON.stringify(best)); } catch {} reasons.push('New personal best for this challenge.'); }
  $('analysis').textContent = reasons.join(' ');
  setText('runLabel', 'RUN IT AGAIN'); setText('runIcon', '↻'); setText('runState', 'ROUND COMPLETE');
}
map.addEventListener('click', event => {
  const rect = map.getBoundingClientRect(), { ox, oy, side } = mapGeometry(rect.width, rect.height);
  const x = (event.clientX - rect.left - ox) / side, y = (event.clientY - rect.top - oy) / side;
  let nearest = -1, distance = Infinity;
  CROSSINGS.forEach((c, i) => { const d = Math.hypot(x - c.x, y - c.y); if (d < distance) { distance = d; nearest = i; } });
  if (distance < .18) selectJunction(nearest);
});
function frame(ts) {
  const delta = Math.min(.08, (ts - (lastFrame || ts)) / 1000); lastFrame = ts;
  if (playing) {
    let remaining = delta * speed;
    while (remaining > 0 && !run.ended) { const d = Math.min(.2, remaining); step(run, d); remaining -= d; }
    if (run.ended) { playing = false; updateReadout(); } else updateReadout();
  }
  renderMap(); renderChart(); requestAnimationFrame(frame);
}
selectScenario(0); requestAnimationFrame(frame);
window.__junction = { get run() { return run; }, get plan() { return plan; }, choose: selectScenario, finish() { while (!run.ended) step(run, .2); playing = false; updateReadout(); } };
