import {placeMark} from '../alignment/papers.js';
import {displayLevel} from '../samples/levels.js';

const width=1440,left=136,right=1368,top=272,bottom=668;
const colors={page:'#faf8ef',plot:'#fffef9',ink:'#172d39',muted:'#455c66',grid:'#d2dad6',
  a:'#087381',b:'#a94c0d',pin:'#75406d',paper:'#557153',band:'#e2eadd',level:'#465769'};
const ms=n=>String(Number(n.toFixed(3)));
const time=n=>ms(n)+' ms';
const face='Arial, sans-serif';
const mono='Consolas, "Courier New", monospace';
const letter=i=>i===0?'A':'B';

function write(ctx,value,x,y,size=23,color=colors.ink,weight=400,font=face,align='left') {
  ctx.font=weight+' '+size+'px '+font;
  ctx.textAlign=align;
  ctx.fillStyle=color;
  ctx.fillText(value,x,y);
}

function rule(ctx,x1,y1,x2,y2,color,weight=1,dashes=[]) {
  ctx.strokeStyle=color;
  ctx.lineWidth=weight;
  ctx.setLineDash(dashes);
  ctx.beginPath();
  ctx.moveTo(x1,y1);
  ctx.lineTo(x2,y2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function wrapped(ctx,text,maxWidth,size) {
  ctx.font='400 '+size+'px '+face;
  const lines=[];
  let line='';
  for(const word of text.split(/\s+/)) {
    const next=line?line+' '+word:word;
    if(line && ctx.measureText(next).width>maxWidth) {lines.push(line);line=word;}
    else line=next;
  }
  if(line) lines.push(line);
  return lines;
}

function paperRows(ctx,paper,start,end) {
  if(!paper) return [];
  const labels=paper.marks.map(mark=>{
    const {location}=placeMark(mark,start,end);
    return mark.label+(location==='in window'?'':' ('+location+')');
  });
  const lines=wrapped(ctx,paper.note,right-72,22);
  let line='';
  for(const label of labels) {
    const joined=line?line+'  /  '+label:label;
    if(line && ctx.measureText(joined).width>right-72) {lines.push(line);line=label;}
    else line=joined;
  }
  if(line) lines.push(line);
  return lines;
}

function paperInk(ctx,marks,start,end,y,h) {
  for(const mark of marks) {
    const pos=placeMark(mark,start,end);
    if(pos.left===undefined) continue;
    const x=left+(right-left)*pos.left;
    const x2=left+(right-left)*pos.right;
    if(mark.kind==='band') {
      ctx.fillStyle=colors.band;
      ctx.fillRect(x,y,x2-x,h);
      rule(ctx,x,y,x,y+h,colors.paper,2);
      rule(ctx,x2,y,x2,y+h,colors.paper,2);
    } else if(mark.kind==='point') {
      rule(ctx,x,y,x,y+h,colors.paper,2,[4,5]);
    } else {
      const yBar=y+(mark.kind==='required'?22:9);
      rule(ctx,x,yBar,x2,yBar,colors.paper,5,mark.kind==='required'?[9,5]:[]);
    }
  }
}

function plotLane(ctx,fig,indices,y,h,start,end) {
  const span=right-left;
  ctx.fillStyle=colors.plot;
  ctx.fillRect(left,y,span,h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left,y,span,h);
  ctx.clip();
  if(fig.paper) paperInk(ctx,fig.paper.marks,start,end,y,h);
  const levels=fig.overlaid?[0,.25,.5,.75,1]:[0,.5,1];
  for(const v of levels) rule(ctx,left,y+h*(1-v),right,y+h*(1-v),colors.grid,1.5);
  for(let i=0;i<=8;i++) {
    const x=left+span*i/8;
    rule(ctx,x,y,x,y+h,colors.grid,i%2?1:1.5,i%2?[3,6]:[]);
  }
  if(fig.threshold && indices.includes(fig.threshold.channel)) {
    const levelY=y+h*(1-fig.threshold.level);
    rule(ctx,left,levelY,right,levelY,colors.level,2.5,[11,5,2,5]);
  }
  for(const i of indices) {
    const c=fig.channels[i];
    const path=new Path2D();
    path.addPath(new Path2D(c.path),new DOMMatrix([span/1000,0,0,h/100,left,y]));
    ctx.strokeStyle=i===0?colors.a:colors.b;
    ctx.lineWidth=4;
    ctx.lineJoin='round';
    ctx.setLineDash(i===0?[]:[12,6]);
    ctx.stroke(path);
  }
  if(fig.pin?.location==='in window') {
    const x=left+span*fig.pin.across;
    rule(ctx,x,y,x,y+h,colors.pin,4,[7,5]);
  }
  const x=left+span*(fig.cursor-fig.view.start)/(fig.view.end-fig.view.start);
  rule(ctx,x,y,x,y+h,colors.ink,2);
  ctx.restore();
  rule(ctx,left,y,left,y+h,colors.muted,1.5);
  rule(ctx,left,y+h,right,y+h,colors.muted,1.5);
  for(const v of levels) write(ctx,String(v),left-14,y+h*(1-v)+6,20,colors.muted,400,mono,'right');
  if(!fig.overlaid) write(ctx,letter(indices[0]),72,y+22,24,indices[0]?colors.b:colors.a,700);
  // Draw the marker centers on the actual curve, including either frame edge.
  for(const i of indices) {
    const cy=y+h*(1-fig.channels[i].reading);
    ctx.fillStyle=i===0?colors.a:colors.b;
    ctx.strokeStyle=colors.plot;
    ctx.lineWidth=2;
    ctx.beginPath();
    if(i===0) ctx.arc(x,cy,6.5,0,2*Math.PI);
    else {ctx.moveTo(x,cy-8);ctx.lineTo(x+8,cy);ctx.lineTo(x,cy+8);ctx.lineTo(x-8,cy);ctx.closePath();}
    ctx.fill();
    ctx.stroke();
  }
}

/** All artwork is vector-drawn at the output resolution. The capture paths and
 * cursor values arrive already projected by the same recorder used on screen. */
export function renderFigure(fig) {
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  if(!ctx) throw Error('Canvas unavailable');
  const start=fig.durationMs*fig.view.start,end=fig.durationMs*fig.view.end;
  const rows=paperRows(ctx,fig.paper,start,end);
  const paperY=fig.threshold?961:926;
  canvas.width=width;
  canvas.height=fig.paper?paperY+76+31*rows.length:paperY;
  ctx.fillStyle=colors.page;
  ctx.fillRect(0,0,width,canvas.height);
  ctx.fillStyle=colors.a;
  ctx.fillRect(72,43,42,9);
  write(ctx,'SABLE RIDGE OBSERVATORY',132,59,23,colors.ink,700);
  write(ctx,'NIGHT CLERK  /  SYNTHETIC RECORD',right,59,21,colors.muted,600,mono,'right');
  rule(ctx,72,80,right,80,colors.muted);
  write(ctx,fig.title,72,144,52,colors.ink,700,'Georgia, serif');
  const edition=fig.edition?fig.edition.charAt(0).toUpperCase()+fig.edition.slice(1):'Station';
  write(ctx,edition+' edition   /   Night '+fig.nightCode+'   /   '+fig.stationTime+' station time',72,185,24);
  write(ctx,ms(1/(fig.view.end-fig.view.start))+'×  /  '+(fig.overlaid?'Overlaid':'Separate lanes'),right,185,23,colors.muted,400,face,'right');
  write(ctx,'Relative amplitude (0–1)',72,239,23,colors.muted,600);
  fig.channels.forEach((channel,i)=>{
    const x=548+i*417;
    rule(ctx,x,230,x+50,230,i?colors.b:colors.a,5,i?[12,6]:[]);
    write(ctx,letter(i)+'  '+channel.label,x+63,238,24,colors.ink,600);
  });
  if(fig.overlaid) plotLane(ctx,fig,[0,1],top,bottom-top,start,end);
  else {
    const h=(bottom-top-32)/2;
    plotLane(ctx,fig,[0],top,h,start,end);
    plotLane(ctx,fig,[1],bottom-h,h,start,end);
  }
  for(let i=0;i<=4;i++) {
    const x=left+(right-left)*i/4;
    rule(ctx,x,bottom,x,bottom+7,colors.muted,1.5);
    write(ctx,ms(start+(end-start)*i/4),x,bottom+35,21,colors.ink,400,mono,
      i===0?'left':i===4?'right':'center');
  }
  write(ctx,'Elapsed time from strip start (ms)',(left+right)/2,746,24,colors.muted,600,face,'center');
  rule(ctx,72,778,right,778,colors.muted);
  ['CURSOR','CHANNEL A','CHANNEL B','REFERENCE PIN'].forEach((s,i)=>
    write(ctx,s,[72,380,670,960][i],815,20,colors.muted,700,mono));
  write(ctx,time(fig.cursor*fig.durationMs),72,856,32,colors.ink,700);
  fig.channels.forEach((ch,i)=>write(ctx,displayLevel(ch.reading),i?670:380,856,32,i?colors.b:colors.a,700));
  write(ctx,fig.pin?time(fig.pin.timeMs):'None',960,856,32,fig.pin?colors.pin:colors.ink,700);
  const pin=fig.pin;
  if(pin) write(ctx,'Cursor − pin  '+(pin.deltaMs<0?'−':pin.deltaMs>0?'+':'')+time(Math.abs(pin.deltaMs))+'  ·  '+pin.location,
    960,888,20,colors.ink);
  if(fig.threshold) {
    rule(ctx,72,907,119,907,colors.level,3,[11,5,2,5]);
    write(ctx,'Threshold on '+letter(fig.threshold.channel)+'   '+String(fig.threshold.level),134,915,23,colors.ink);
  }
  if(fig.paper) {
    rule(ctx,72,paperY-12,right,paperY-12,colors.muted);
    write(ctx,'Issued paper  /  '+fig.paper.name,72,paperY+29,28,colors.paper,700);
    rows.forEach((s,i)=>write(ctx,s,72,paperY+67+i*31,22,colors.ink));
  }
  return canvas;
}

export async function saveFigure(fig,current) {
  if(!current()) return;
  const canvas=renderFigure(fig);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('PNG unavailable')),'image/png'));
  if(!current()) return;
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  try {
    anchor.href=url;
    anchor.download='sable-ridge-synthetic-'+fig.nightCode+'-'+fig.stationTime.replace(':','')+'-figure.png';
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  }
}
