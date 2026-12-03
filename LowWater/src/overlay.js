import { paintInk } from './rubbing.js';

// Horizontal travel and a slight rotation both vanish when the sheet meets the
// carving. The same transform serves the range control and direct touch.
export function registration(fraction) {
  const t = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  return { x: -.64 * (1-t), y: .12 * (1-t), angle: -.095 * (1-t) };
}
function polygon(ctx, color, vertices) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [i,[x,y]] of vertices.entries()) {
    if (i) ctx.lineTo(x,y); else ctx.moveTo(x,y);
  }
  ctx.closePath(); ctx.fill();
}
function layer(width,height) {
  const c=document.createElement('canvas');
  c.width=width; c.height=height;
  return c;
}
function tint(ink,color) {
  const c=layer(ink.width,ink.height), g=c.getContext('2d');
  g.drawImage(ink,0,0);
  g.globalCompositeOperation='source-in';g.fillStyle=color;g.fillRect(0,0,c.width,c.height);
  return c;
}
function board(route) {
  const w=760,h=376,c=layer(w,h),g=c.getContext('2d');
  const ferry=route === 'slipway';
  const ink=layer(390,258);paintInk(ink.getContext('2d'),390,258,route);
  const grad=g.createLinearGradient(0,0,w,h);
  grad.addColorStop(0,ferry?'#2e5656':'#c79967');
  grad.addColorStop(.65,ferry?'#386863':'#c08c58');
  grad.addColorStop(1,ferry?'#194544':'#967447');
  g.fillStyle=grad;g.fillRect(0,0,w,h);
  let seed=395;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  // Grain comes in families of slightly wavering lines around two growth knots.
  for(let i=0;i<135;i++) {
    const y=random()*h, x=-80+random()*w,length=20+random()*280;
    g.strokeStyle=i%3?'#102e2b30':'#fff1c62e';g.lineWidth=.5+random()*1.3;
    g.beginPath();g.moveTo(x,y);
    g.bezierCurveTo(x+length*.33,y-7*Math.sin(y/24),x+length*.75,y+5*Math.cos(y/28),x+length,y-1);g.stroke();
  }
  for(const y of [63,308]) {
    g.fillStyle=ferry?'#c5a675':'#5e533a';g.fillRect(0,y,760,2);
    g.fillStyle='#f4d49b65';g.fillRect(0,y+2,760,2);
  }
  // The recessed sign, its bevel and four oxidized nail heads.
  polygon(g,'#142f2d65',[[192,62],[597,64],[630,99],[616,294],[578,315],[194,314],[160,280],[163,94]]);
  polygon(g,ferry?'#b58b61':'#dfb37e',[[193,55],[594,56],[618,84],[611,278],[579,303],[195,302],[164,276],[166,82]]);
  polygon(g,ferry?'#3d635b':'#bc8f5e',[[196,62],[590,63],[609,88],[604,275],[575,296],[198,294],[172,272],[173,87]]);
  for(const [x,y] of [[193,91],[587,93],[192,267],[585,269]]) {
    g.fillStyle='#243e36';g.beginPath();g.arc(x,y,3.7,0,Math.PI*2);g.fill();
    g.fillStyle='#b3a481';g.fillRect(x-2,y-2,3,1);
  }
  const x=196,y=50;
  g.drawImage(tint(ink,ferry?'#aac7a8':'#f6d2a3'),x+2,y+3);
  g.drawImage(tint(ink,ferry?'#173e3b':'#6b4936'),x,y);
  return {base:c, ink, x,y};
}
export function mountComparison(canvas, range, route, onChange) {
  const art=board(route), ctx=canvas.getContext('2d');
  let value=Number(range.value)/100, pointer=null, origin=0, start=0;
  const listeners=new AbortController();
  function paint() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h) return;
    const ratio=Math.min(2,devicePixelRatio||1);
    const px=Math.round(w*ratio),py=Math.round(h*ratio);
    if(canvas.width!==px || canvas.height!==py){canvas.width=px;canvas.height=py;}
    // Scale a postcard as a single plate so the old and new cut stay congruent.
    const factor=Math.max(w/760,h/376);
    ctx.setTransform(ratio*factor,0,0,ratio*factor,ratio*(w-760*factor)/2,ratio*(h-376*factor)/2);
    ctx.drawImage(art.base,0,0);
    const r=registration(value);
    ctx.save();ctx.translate(391+r.x*450,184+r.y*260);ctx.rotate(r.angle);
    ctx.shadowColor='#25373055';ctx.shadowBlur=9;ctx.shadowOffsetY=4;
    polygon(ctx,'rgba(251,240,206,.77)',[[-178,-124],[153,-124],[177,-100],[178,117],[-170,122],[-179,104]]);
    ctx.shadowBlur=0;ctx.shadowOffsetY=0;
    polygon(ctx,'#e1cf9f',[[153,-124],[177,-100],[152,-102]]);
    ctx.globalAlpha=.87;ctx.drawImage(art.ink,art.x-391,art.y-184);ctx.restore();
  }
  function set(v) {
    value=Math.max(0,Math.min(1,v));
    if(value>.985) value=1;
    range.value=String(Math.round(value*100));paint();onChange(value===1);
  }
  range.addEventListener('input',()=>set(Number(range.value)/100),{signal:listeners.signal});
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0 || pointer!==null)return;
    pointer=e.pointerId;origin=e.clientX;start=value;canvas.setPointerCapture(pointer);
  },{signal:listeners.signal});
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId!==pointer)return;
    set(start+(e.clientX-origin)/(canvas.clientWidth*.4));
  },{signal:listeners.signal});
  for(const name of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(name,e=>{
    if(e.pointerId===pointer)pointer=null;
  },{signal:listeners.signal});
  const observer=new ResizeObserver(paint);observer.observe(canvas);set(value);
  return { align:()=>set(1), destroy(){listeners.abort();observer.disconnect();} };
}
