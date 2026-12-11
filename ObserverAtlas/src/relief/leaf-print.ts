import type { Astronomy, Planet } from '../contracts.ts';
import { asterisms } from '../sky/asterisms.ts';
import { fieldFor, projectTrail, sampleTrail } from '../chart/model.ts';
import type { FieldWindow, Projection } from '../chart/model.ts';
import { figure, letter, paper, rule, surface } from './prints.ts';
import type { Art } from './prints.ts';
import { ROMAN } from './mechanism.ts';
import { PLANETS } from '../contracts.ts';

export const LEAF_W = 5.56,
  LEAF_D = 7.5,
  HINGE_X = 0.71;
const W = 864,
  H = 1168;
export function pixelOnLeaf(x: number, y: number) {
  return { x: (x / W) * LEAF_W, z: (y / H - 0.5) * LEAF_D };
}
export function endpaperPrint() {
  const { canvas, ctx } = surface(768, 1024);
  paper(ctx, 768, 1024, '#b8bd9c', 88);
  // A block-printed diaper of lozenges belongs to the backing beneath the hinged card.
  ctx.strokeStyle = '#687c7588';
  ctx.lineWidth = 1.7;
  for (let n = -18; n < 30; n++) {
    ctx.beginPath();
    ctx.moveTo(n * 38, 0);
    ctx.lineTo(n * 38 + 1024, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(n * 38 + 1024, 0);
    ctx.lineTo(n * 38, 1024);
    ctx.stroke();
  }
  for (let y = 0; y < 1024; y += 76)
    for (let x = 0; x < 768; x += 76) {
      ctx.save();
      ctx.translate(x + (y % 152 ? 38 : 0), y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#a48e5a';
      ctx.fillRect(-3, -3, 6, 6);
      ctx.restore();
    }
  for (const m of [16, 23, 27])
    rule(ctx, m, m, 768 - 2 * m, 1024 - 2 * m, '#776640', m === 23 ? 3 : 1);
  return canvas;
}
export interface SkySheet {
  canvas: HTMLCanvasElement;
  frame: FieldWindow;
  project: Projection | null;
}
export function observationPrint(
  astro: Astronomy,
  art: Art,
  planet: Planet,
  time: number,
  previous?: FieldWindow,
): SkySheet {
  const { canvas, ctx } = surface(W, H);
  paper(ctx, W, H, '#f1e2c0', 165);
  for (const m of [22, 29, 34])
    rule(ctx, m, m, W - 2 * m, H - 2 * m, '#8f7b54', m === 29 ? 2.7 : 1.15);
  letter(ctx, 'TABULA SECUNDA', W / 2, 69, '22px Cinzel,Georgia', '#7b623d');
  letter(ctx, 'An Earthly Sight', W / 2, 143, '76px "IM Fell English",Georgia', '#312e29');
  ctx.beginPath();
  ctx.moveTo(101, 201);
  ctx.lineTo(W - 101, 201);
  ctx.strokeStyle = '#8e7956';
  ctx.lineWidth = 2;
  ctx.stroke();
  const name = planet.toLowerCase();
  figure(ctx, art, name, 98, 235, 159, 159);
  letter(
    ctx,
    'PLANET   ' + ROMAN[PLANETS.indexOf(planet)],
    480,
    256,
    '21px Cinzel,Georgia',
    '#806e4f',
  );
  letter(ctx, planet, 480, 326, '78px "IM Fell English",Georgia', '#8c492f');
  const frame = fieldFor(planet, time, previous);
  const rect = { x: 86, y: 466, width: W - 172, height: 375 };
  const blue = ctx.createLinearGradient(0, 436, 0, 867);
  blue.addColorStop(0, '#204654');
  blue.addColorStop(1, '#142e42');
  ctx.fillStyle = blue;
  ctx.fillRect(65, 432, W - 130, 447);
  rule(ctx, 72, 439, W - 144, 433, '#d5bc83', 2);
  rule(ctx, 81, 448, W - 162, 415, '#b9a376', 1);
  letter(ctx, 'E   ←', 107, 455, '14px Georgia', '#e4d4af');
  letter(ctx, 'EQUATORIAL · J2000', W / 2, 455, '15px Cinzel,Georgia', '#e4d4af');
  letter(ctx, 'N   ↑', W - 108, 455, '14px Georgia', '#e4d4af');
  let projection: Projection | null = null;
  if (planet !== 'Earth') {
    const read = (t: number) => astro.sight(planet, t)!;
    const trail = sampleTrail(read, frame.start, frame.end);
    projection = projectTrail(trail, rect);
    const project = projection.project;
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();
    ctx.strokeStyle = '#c3c4a653';
    ctx.lineWidth = 1;
    for (let ra = 0; ra < 360; ra += 5) {
      const p = project(ra, 0);
      ctx.beginPath();
      ctx.moveTo(p.x, rect.y);
      ctx.lineTo(p.x, rect.y + rect.height);
      ctx.stroke();
    }
    for (let dec = -80; dec < 81; dec += 5) {
      const p = project(0, dec);
      ctx.beginPath();
      ctx.moveTo(rect.x, p.y);
      ctx.lineTo(rect.x + rect.width, p.y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#c3b88f88';
    ctx.lineWidth = 1.25;
    for (const [a, b] of asterisms) {
      const p = project(a.ra, a.dec),
        q = project(b.ra, b.dec);
      if (Math.abs(p.x - q.x) > 180 * projection.pixelsPerRa) continue;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }
    const named = [];
    for (const star of astro.stars) {
      const p = project(star.ra, star.dec);
      if (!projection.contains(p)) continue;
      const r = Math.max(0.65, 3.35 - star.mag * 0.43);
      ctx.fillStyle = star.mag < 3 ? '#ffdda1' : '#dfddc7';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
      ctx.fill();
      if (star.name && projection.contains(p, 25)) named.push({ star, p });
    }
    named.sort((a, b) => a.star.mag - b.star.mag);
    const labels: { x: number; y: number }[] = [];
    for (const { star, p } of named) {
      if (
        labels.length >= 5 ||
        labels.some((q) => Math.abs(q.x - p.x) < 105 && Math.abs(q.y - p.y) < 26)
      )
        continue;
      letter(
        ctx,
        star.name,
        p.x + 6,
        p.y + 10,
        'italic 17px "EB Garamond",Georgia',
        '#f2e2bf',
        'left',
      );
      labels.push(p);
    }
    ctx.beginPath();
    trail.samples.forEach((s, i) => {
      const p = project(s.ra, s.dec);
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    });
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#f5c980';
    ctx.stroke();
    for (const station of trail.stations) {
      if (station.time < frame.start || station.time > frame.end) continue;
      const p = project(station.ra, station.dec);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = '#ffe6ad';
      ctx.fillStyle = '#1e3b4b';
      ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
      ctx.strokeRect(-3.2, -3.2, 6.4, 6.4);
      ctx.restore();
    }
    ctx.restore();
  } else {
    letter(ctx, 'Terra', W / 2, 620, 'italic 94px "IM Fell English",Georgia', '#e3c999');
    letter(ctx, 'The observing place', W / 2, 719, 'italic 29px "EB Garamond",Georgia', '#ecdcb6');
  }
  const caption =
    planet === 'Earth'
      ? 'The Earth is the origin of each line of sight.'
      : 'Fig. II.   The apparent path among the fixed stars.';
  letter(ctx, caption, W / 2, 922, 'italic 27px "EB Garamond",Georgia', '#625740');
  const st = ctx.createLinearGradient(0, 967, 0, 1065);
  st.addColorStop(0, '#d5c399');
  st.addColorStop(0.45, '#f0e4c3');
  st.addColorStop(1, '#dbc69b');
  ctx.fillStyle = st;
  ctx.fillRect(154, 969, W - 308, 98);
  rule(ctx, 157, 972, W - 314, 92, '#8e794a', 1.7);
  letter(ctx, 'OBSERVATION IN UNIVERSAL TIME', W / 2, 995, '15px Cinzel,Georgia', '#756343');
  letter(
    ctx,
    'The Observer’s Atlas',
    W / 2,
    1115,
    'italic 26px "IM Fell English",Georgia',
    '#806d50',
  );
  return { canvas, frame, project: projection };
}

export function datePrint() {
  const { canvas, ctx } = surface(512, 64);
  return {
    canvas,
    set(time: number) {
      ctx.clearRect(0, 0, 512, 64);
      letter(
        ctx,
        new Intl.DateTimeFormat('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(time),
        256,
        32,
        '38px "EB Garamond",Georgia',
        '#3b392a',
      );
    },
  };
}
