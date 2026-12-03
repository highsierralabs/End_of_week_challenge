import { paintLandscape } from './landscape.js';
import { paintInk } from './rubbing.js';
import { plates, routeNames } from './story.js';

const WIDTH = 1800;
const HEIGHT = 2520;
const PAPER = '#f4eddb';
const INK = '#203f3b';
const PALE_INK = '#54655b';
const TERRACOTTA = '#984c34';

const NOTES = {
  quay: 'Two halves cross the stone seam. Fit them together and the circle closes.',
  orchard: 'One leaf leans left. A bite has been taken from the right side of the fruit.',
  slipway: 'The forked tail is uneven. One feather runs almost to the edge of the timber.',
  school: 'A divided circle between two sets of cuts. Some children stood very straight.',
};
const LAST_LINES = {
  orchard: 'On the new school door, a small hand knows just where to reach.',
  slipway: 'The swallow on the ferry takes its reflection out to sea.',
};

export function keepsakeRecord(route) {
  if (route !== 'orchard' && route !== 'slipway') throw new RangeError('Choose a completed Low Water route.');
  return {
    path: routeNames[route],
    scene: 'return-' + route,
    sheets: ['quay', route, 'school'],
    closing: LAST_LINES[route],
    filename: 'low-water-' + route + '-fieldbook.png',
  };
}

function rule(ctx, x1, y1, x2, y2, colour = '#9ca99a', width = .8) {
  ctx.beginPath();
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function type(ctx, text, x, y, font, colour = INK, align = 'left') {
  ctx.font = font;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function caps(ctx, words, x, y, size = 13, colour = PALE_INK, align = 'left') {
  const text = words.toUpperCase();
  ctx.font = 'bold ' + size + 'px Arial, sans-serif';
  ctx.textAlign = 'left';
  const gap = size * .15;
  const span = [...text].reduce((sum, ch) => sum + ctx.measureText(ch).width + gap, -gap);
  let at = align === 'right' ? x - span : x;
  ctx.fillStyle = colour;
  for (const ch of text) {
    ctx.fillText(ch, at, y);
    at += ctx.measureText(ch).width + gap;
  }
}

function paragraph(ctx, text, x, y, width, font, lineHeight, colour) {
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.fillStyle = colour;
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (line && ctx.measureText(next).width > width) {
      ctx.fillText(line, x, y);
      y += lineHeight;
      line = word;
    } else line = next;
  }
  ctx.fillText(line, x, y);
}

function paper(ctx) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, 1000, 1400);
  let seed = 11207;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Sparse original laid-paper fibres stay quiet around the type.
  for (let i = 0; i < 30000; i++) {
    ctx.fillStyle = i % 4 ? 'rgba(140,119,77,.06)' : 'rgba(255,255,245,.5)';
    ctx.fillRect(random()*1000, random()*1400, .3 + random()*2.1, .35 + random()*.68);
  }
}

function pressMark(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = TERRACOTTA;
  ctx.beginPath();
  ctx.arc(19, 0, 6.7, 0, 2*Math.PI);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(0, 6); ctx.lineTo(9, -2); ctx.lineTo(17, 6); ctx.closePath(); ctx.fill();
  for (let i=0; i<3; i++) rule(ctx, 0, 9+i*3, 33-i*4, 9+i*3, INK, 1.3);
  ctx.restore();
}

function landscape(ctx, info) {
  const x = 63, y = 233, w = 874, h = 335;
  ctx.save();
  ctx.translate(x,y);
  ctx.beginPath();
  ctx.rect(0,0,w,h);
  ctx.clip();
  paintLandscape(ctx, w, h, {scene:info.scene,time:0,tide:plates[info.scene].tide,reducedMotion:true});
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.1;
  ctx.strokeRect(x,y,w,h);
}

function section(ctx, id, number, y) {
  const x = 63;
  const h = 176;
  // Plate and the adjoining note form one field-book entry. The tinted mount
  // has only the impression on it; the exported paper has no UI furniture.
  const bg = ctx.createLinearGradient(x,y,x+300,y+h);
  bg.addColorStop(0,'#e6dcc1');
  bg.addColorStop(.55,'#eae1c9');
  bg.addColorStop(1,'#e3d7b9');
  ctx.fillStyle = bg;
  ctx.fillRect(x,y,300,h);
  ctx.save();
  ctx.translate(x,y);
  paintInk(ctx,300,h,id);
  ctx.restore();
  ctx.strokeStyle = '#abac97';
  ctx.lineWidth = .65;
  ctx.strokeRect(x,y,300,h);
  const p = plates[id], left = 393;
  caps(ctx,'Sheet ' + number + '   /   ' + p.time,left,y+29,13,TERRACOTTA);
  type(ctx,p.object,left,y+76,'37px Georgia, serif');
  paragraph(ctx,NOTES[id],left,y+112,511,'23px Georgia, serif',30,PALE_INK);
}

export function renderKeepsake(route) {
  const info = keepsakeRecord(route);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) throw new Error('Your browser could not prepare the print.');
  ctx.scale(WIDTH / 1000, HEIGHT / 1400);
  paper(ctx);
  pressMark(ctx,64,58);
  caps(ctx,'Bellstrand    /    Coastal fieldbook',113,65,15,INK);
  caps(ctx,'Spring low water',937,65,14,TERRACOTTA,'right');
  rule(ctx,63,86,937,86,INK,1.8);
  type(ctx,'Low Water',58,183,'94px Georgia, serif');
  type(ctx,info.path,936,155,'italic 32px Georgia, serif',INK,'right');
  type(ctx,'East bank to upper village',936,184,'19px Georgia, serif',PALE_INK,'right');
  landscape(ctx,info);
  type(ctx,plates[info.scene].caption,64,597,'italic 23px Georgia, serif');
  caps(ctx,'08:10   /   Flood tide',937,595,12,PALE_INK,'right');
  rule(ctx,63,623,937,623,INK,1.3);
  for (let i=0; i<info.sheets.length; i++) {
    const y = 646+i*196;
    section(ctx,info.sheets[i],i+1,y);
    if(i<info.sheets.length-1) rule(ctx,393,y+185,937,y+185);
  }
  rule(ctx,63,1234,937,1234,INK,1.2);
  caps(ctx,'Back on the dry shore',64,1271,13,TERRACOTTA);
  paragraph(ctx,info.closing,63,1315,857,'italic 33px Georgia, serif',38,INK);
  return canvas;
}

export async function saveKeepsake(route) {
  const record = keepsakeRecord(route);
  const canvas = renderKeepsake(route);
  const blob = await new Promise((resolve,reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(new Error('The fieldbook image could not be encoded.')), 'image/png');
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = record.filename;
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Leave the object URL valid while the browser accepts the download.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  return record.filename;
}
