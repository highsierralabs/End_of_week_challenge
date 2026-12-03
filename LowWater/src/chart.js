import { stopAt } from './model.js';

const places = {
  bank: { name: 'East bank', x: 293, y: 162, labelX: 333, labelY: 184, align: 'right' },
  quay: { name: 'Lower quay', x: 184, y: 132, labelX: 189, labelY: 120, align: 'left' },
  fork: { name: 'Road fork', x: 147, y: 118, labelX: 145, labelY: 105, align: 'center' },
  orchard: { name: 'Orchard stair', x: 77, y: 85, labelX: 80, labelY: 72, align: 'center' },
  slipway: { name: 'Old slipway', x: 110, y: 153, labelX: 109, labelY: 178, align: 'center' },
  school: { name: 'School lane', x: 43, y: 40, labelX: 58, labelY: 40, align: 'left' },
  upper: { name: 'Upper village', x: 294, y: 63, labelX: 330, labelY: 51, align: 'right' }
};

const roads = {
  shore: 'M293 162 C278 154 270 168 255 159 S229 145 215 146 Q202 146 184 132',
  fork: 'M184 132 Q166 124 161 126 T147 118',
  orchard: 'M147 118 C127 121 125 100 107 99 S85 96 77 85',
  slipway: 'M147 118 C136 122 149 138 135 142 S122 149 110 153',
  orchardSchool: 'M77 85 C66 79 73 64 59 61 S52 50 43 40',
  slipwaySchool: 'M110 153 C83 151 75 133 72 119 S59 100 57 86 S39 58 43 40',
  upper: 'M293 162 C305 149 302 137 314 125 S323 100 309 90 Q295 83 294 63'
};

// Route knowledge follows the story. At the fork the two named destinations
// have been offered but neither road has been walked.
export function chartState(walk) {
  const visited = ['bank'];
  const traced = [];
  if (walk.phase === 'cover') return { current: 'bank', visited, traced, offered: [] };
  visited.push('quay'); traced.push('shore');
  if (walk.phase === 'fork') {
    traced.push('fork');
    return { current: 'fork', visited, traced, offered: ['orchard', 'slipway'] };
  }
  if (walk.index >= 1) {
    visited.push(walk.route);
    traced.push('fork', walk.route);
  }
  if (walk.index >= 2) {
    visited.push('school'); traced.push(walk.route + 'School');
  }
  if (walk.phase === 'shore' || walk.phase === 'ending') {
    visited.push('upper'); traced.push('upper');
    return {current: 'upper', visited, traced, offered: []};
  }
  return { current: stopAt(walk), visited, traced, offered: [] };
}

const coast = [
  'M-16 -14 H167 C165 6 151 19 168 31 C179 42 195 47 190 57 C185 67 165 62 166 76 C167 89 185 87 179 99 C174 110 192 110 193 124 Q198 132 184 138 C171 145 154 132 150 145 C145 156 126 149 122 159 C119 171 104 156 92 167 C78 179 64 166 53 181 C36 194 11 181 -16 198 Z',
  'M314 -15 H377 V223 H243 C244 209 260 202 269 196 C279 191 270 181 281 176 C293 170 281 159 287 153 C295 144 284 136 284 130 C284 123 298 124 294 115 C286 101 271 106 281 88 C289 75 267 77 275 62 C280 54 289 57 288 46 C286 26 310 30 307 14 Q304 3 314 -15 Z'
];
const rises = [
  'M-4 54 C1 24 31 13 51 7 S93 -2 113 -8',
  'M-4 77 C17 69 1 47 20 33 C41 20 72 20 86 7 S110 0 130 -6',
  'M-4 94 C19 87 9 57 31 45 C49 36 48 31 74 27 S110 10 124 2',
  'M-5 116 C22 104 24 102 26 79 S43 60 53 49 C77 30 98 44 123 22 S151 12 164 -3',
  'M325 2 C303 15 326 29 307 43 S303 61 317 74 Q329 85 325 101',
  'M338 -3 C318 15 338 30 320 45 S314 61 329 76 Q341 88 336 104'
];

function drawChart(canvas, state) {
  const c = canvas.getContext('2d');
  if (!c) return;
  const w = 360, h = 211;
  const ink = '#2d514b', sand = '#ede5c8', water = '#bdd2c4';
  c.scale(canvas.width / w, canvas.height / h);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const stroke = (path, colour, width, dash = []) => {
    c.strokeStyle = colour; c.lineWidth = width; c.setLineDash(dash);
    c.stroke(new Path2D(path)); c.setLineDash([]);
  };
  c.fillStyle = water; c.fillRect(0, 0, w, h);
  // Offsetting both contours into the sound makes the narrow pale lines that
  // run beside the coastline on the printed chart.
  for (const [index, outline] of coast.entries()) {
    for (const [distance, opacity] of [[17,.27], [10,.49], [4,.72]]) {
      c.save();
      c.translate(index === 0 ? distance : -distance, distance * 0.42);
      c.globalAlpha = opacity;
      stroke(outline, ink, .65);
      c.restore();
    }
  }
  let seed = 1651;
  const next = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 150; i++) {
    const x = next() * w, y = next() * h;
    stroke('M' + x + ' ' + y + ' l3 -.3', '#85a79b', .55);
  }
  for (const outline of coast) {
    c.fillStyle = sand; c.fill(new Path2D(outline)); stroke(outline, ink, 1.4);
  }
  for (const path of rises) stroke(path, '#beb597', .8);
  for (const outline of coast) {
    c.save(); c.clip(new Path2D(outline));
    for (let n = 0; n < 425; n++) {
      c.fillStyle = n % 3 ? '#c6b998' : '#b6aa89';
      c.fillRect(next() * w, next() * h, .6 + next(), .55);
    }
    c.restore();
  }
  // Parallel low-water causeway edges. The walk itself is a dark broken
  // line, so its meaning survives monochrome display and colour differences.
  stroke(roads.shore, '#9b9f81', 5.5);
  stroke(roads.shore, '#e8deb9', 3.8);
  for (const route of state.offered) stroke(roads[route], '#a0997b', 1.1, [1.4,3]);
  for (const route of state.traced) stroke(roads[route], '#304f48', 1.8, [4.6,2.4]);

  // A small hand-cut north arrow keeps chart orientation consistent.
  c.fillStyle = ink;
  c.beginPath(); c.moveTo(238, 18); c.lineTo(235, 34); c.lineTo(238, 30); c.closePath(); c.fill();
  stroke('M238 18 L242 34 L238 30 Z', ink, .8);
  c.fillStyle = ink; c.font = 'bold 9px Georgia, serif'; c.textAlign = 'center'; c.fillText('N', 238, 14);
  function point(id) {
    const p = places[id], current = id === state.current;
    c.fillStyle = current ? '#a4452e' : sand;
    c.strokeStyle = current ? '#7f3527' : ink;
    c.lineWidth = current ? 1.5 : 1.2;
    c.beginPath(); c.arc(p.x, p.y, current ? 4.4 : 2.8, 0, Math.PI * 2); c.fill(); c.stroke();
    if (current) {
      c.strokeStyle = '#a4452e'; c.lineWidth = .95;
      c.beginPath(); c.arc(p.x, p.y, 7.8, 0, Math.PI * 2); c.stroke();
    }
    c.font = (current ? 'bold ' : '') + '17px Georgia, serif';
    c.textAlign = p.align;
    c.strokeStyle = sand; c.lineWidth = 3.6;
    c.strokeText(p.name, p.labelX, p.labelY);
    c.fillStyle = current ? '#763222' : ink;
    c.fillText(p.name, p.labelX, p.labelY);
  }
  const labels = new Set([...state.visited, ...state.offered, state.current]);
  for (const id of labels) if (id !== state.current) point(id);
  point(state.current);
  // Printer's fold and neatline.
  c.fillStyle = '#2040350d'; c.fillRect(179, 0, 1.4, h);
  c.fillStyle = '#fff9dc60'; c.fillRect(180.6, 0, 1.1, h);
  c.strokeStyle = '#6d8271'; c.lineWidth = .8; c.strokeRect(3, 3, w - 6, h - 6);
}

export function renderChart(walk) {
  const state = chartState(walk);
  const figure = document.createElement('figure');
  figure.className = 'coast-chart';
  const heading = document.createElement('h3'); heading.textContent = 'Pocket chart';
  const canvas = document.createElement('canvas');
  canvas.width = 900; canvas.height = 528;
  canvas.setAttribute('aria-hidden', 'true');
  drawChart(canvas, state);
  const caption = document.createElement('figcaption');
  const current = document.createElement('strong');
  current.textContent = 'Current position · ' + places[state.current].name;
  const itinerary = document.createElement('span');
  if (state.offered.length) itinerary.textContent = 'From the east bank through the lower quay. Ahead lie the orchard stair and the old slipway.';
  else if (state.visited.length > 1) itinerary.textContent = state.visited.map(id => places[id].name).join(' → ');
  else itinerary.textContent = 'Your route will appear as you walk.';
  caption.append(current, itinerary);
  figure.append(heading, canvas, caption);
  return figure;
}
