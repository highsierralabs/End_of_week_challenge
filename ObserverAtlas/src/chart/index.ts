import { DAY, MAX_TIME, MIN_TIME } from '../contracts.ts';
import type { AtlasState, MountLeaf, Planet } from '../contracts.ts';
import { asterisms } from '../sky/asterisms.ts';
import { chartWindow, clampTime, findStation, nearestTime, projectTrail, sampleTrail } from './model.ts';
import type { Point, Projection, SkyPoint, Trail } from './model.ts';
import { Labels, fullDate, ink, markDates, pathD, plotStars, printFrame, shortDate, svg } from './engrave.ts';
import './chart.css';

interface Drawing {
  trail:Trail; projection:Projection; points:(Point&{time:number})[]; lengths:number[];
  past:SVGPathElement; cursor:SVGGElement; hover:SVGGElement;
}
let serial=0;

function markCurrent() {
  const marker=svg('g',{class:'sky-target','pointer-events':'none'});
  marker.append(svg('path',{d:'M-10 0H-6M6 0H10M0 -10V-6M0 6V10',stroke:'#ffeac2','stroke-width':1.1}),
    svg('circle',{r:5.1,fill:'#19334b',stroke:'#f0d297','stroke-width':1}),
    svg('circle',{r:2.8,fill:'#fa9166',stroke:'#ffe4a5','stroke-width':.7}));
  return marker;
}
function printEarth(root:SVGSVGElement,width:number,height:number) {
  const cx=width/2,cy=height*.4;
  root.replaceChildren(svg('rect',{width,height,fill:'#17374b'}));
  root.append(svg('rect',{x:5,y:5,width:width-10,height:height-10,fill:'none',stroke:'#b7a273','stroke-width':.75}));
  const globe=svg('g',{transform:`translate(${cx} ${cy})`,stroke:'#dcc799',fill:'none'});
  globe.append(svg('circle',{r:24}),svg('ellipse',{rx:11,ry:24}),svg('ellipse',{rx:24,ry:7}),
    svg('path',{d:'M-32 0H32M0 -31V31','stroke-width':.7}),svg('circle',{r:30,'stroke-dasharray':'1 5','stroke-width':.65}));
  root.append(globe,svg('text',{x:cx,y:cy+55,class:'sky-earth-title','text-anchor':'middle'},'Earth is the observing place.'));
}

export const mountChart:MountLeaf = (host,astro,actions)=>{
  const id='atlas-sky-'+(++serial);
  const sheet=document.createElement('section');
  sheet.className='sky-leaf';
  sheet.setAttribute('aria-label','Geocentric star chart');
  sheet.innerHTML=`
    <div class="sky-window"><svg class="sky-plate" role="img"></svg><output class="sky-tooltip" hidden></output></div>
    <div class="sky-legend"><span><i class="sky-solid"></i> Past</span><span><i class="sky-dashed"></i> Future</span><span><i class="sky-diamond"></i> Station</span></div>
    <div class="sky-stations"><button type="button" data-dir="-1" aria-label="Find previous planetary station">‹ Earlier station</button><button type="button" data-dir="1" aria-label="Find next planetary station">Later station ›</button></div>
    <button class="sky-earth-action" type="button" hidden>Sight Mars from Earth →</button>
    <span class="sky-announcement" role="status"></span>`;
  host.append(sheet);
  const root=sheet.querySelector<SVGSVGElement>('.sky-plate')!;
  const window=sheet.querySelector<HTMLElement>('.sky-window')!;
  const tooltip=sheet.querySelector<HTMLOutputElement>('.sky-tooltip')!;
  const legend=sheet.querySelector<HTMLElement>('.sky-legend')!;
  const stations=sheet.querySelector<HTMLElement>('.sky-stations')!;
  const announcement=sheet.querySelector<HTMLElement>('.sky-announcement')!;
  const earthAction=sheet.querySelector<HTMLButtonElement>('.sky-earth-action')!;
  const abort=new AbortController();
  const {signal}=abort;
  let state:Readonly<AtlasState>|undefined;
  let lastPlanet:Planet|undefined;
  let lastKey='';
  let drawing:Drawing|undefined;
  let width=0,height=0;
  let cachedRead=new Map<number,SkyPoint>();
  let pointerStart:Point|undefined;
  let blockedDirection:1|-1|0=0,blockedAt=NaN,blockedPlanet:Planet|undefined;

  const read=(time:number):SkyPoint=>{
    const cached=cachedRead.get(time);
    if(cached)return cached;
    const value=astro.sight(state!.planet,time);
    if(!value)throw new Error('The observing place has no geocentric sight.');
    if(cachedRead.size>1800)cachedRead=new Map();
    cachedRead.set(time,value);
    return value;
  };
  function hideHover(){
    tooltip.hidden=true;
    drawing?.hover.setAttribute('visibility','hidden');
  }
  function print() {
    if(!state || width<60 || height<60)return;
    const {planet,time}=state;
    const span=chartWindow(planet,time);
    const key=[planet,span.start,width,height].join('/');
    if(key!==lastKey){
      hideHover();
      if(planet!==lastPlanet){cachedRead.clear();lastPlanet=planet;}
      lastKey=key;
      drawing=undefined;
      root.replaceChildren();
      root.setAttribute('viewBox',`0 0 ${width} ${height}`);
      const earth=planet==='Earth';
      stations.hidden=earth; legend.hidden=earth; earthAction.hidden=!earth;
      if(earth){
        printEarth(root,width,height);
        root.setAttribute('aria-label','Earth is the observing place. Choose another planet to plot it among the stars.');
        return;
      }
      const trail=sampleTrail(read,span.start,span.end);
      const projection=projectTrail(trail,{x:width<250?24:31, y:22, width:width-(width<250?38:47),height:height-45});
      const field=printFrame(root,projection,id,width,height);
      const named=plotStars(field,projection,astro.stars,asterisms);
      const points=trail.samples.map(p=>({...projection.project(p.ra,p.dec),time:p.time}));
      const lengths=[0];
      for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y));
      const d=pathD(points);
      const path=svg('g',{fill:'none','stroke-linecap':'round','stroke-linejoin':'round'});
      const past=svg('path',{d,stroke:'#f2c37b','stroke-width':1.65,pathLength:1000});
      path.append(svg('path',{d,stroke:'#112b3c','stroke-width':3.5,opacity:.8}),
        svg('path',{d,stroke:'#ead2a2','stroke-width':1.5,'stroke-dasharray':'1 3.8'}),past);
      field.append(path);
      const labels=new Labels(projection.rect);
      for(const s of trail.stations) {
        const p=projection.project(s.ra,s.dec);
        field.append(svg('path',{d:`M${ink(p.x)} ${ink(p.y-3.7)}l3.7 3.7 -3.7 3.7 -3.7 -3.7z`,fill:'#1b3847',stroke:'#f3d9a2','stroke-width':1.15}));
        labels.print(field,p,shortDate.format(s.time),'station');
      }
      for(const p of named.filter(p=>p.star.mag<2.6).slice(0,4))labels.print(field,p,p.star.name,'star',1);
      markDates(field,projection,trail,labels);
      const printedBright=new Set(named.filter(p=>p.star.mag<2.6).slice(0,4).map(p=>p.star));
      for(const p of named.filter(p=>!printedBright.has(p.star)).slice(0,Math.max(2,Math.round(width/64))))labels.print(field,p,p.star.name,'star',1);
      const hover=svg('g',{visibility:'hidden','pointer-events':'none'});
      hover.append(svg('circle',{r:4.8,fill:'none',stroke:'#fcf5dd','stroke-width':.8,'stroke-dasharray':'2 2'}));
      const cursor=markCurrent();
      field.append(hover,cursor);
      drawing={trail,projection,points,lengths,past,cursor,hover};
    }
    if(!drawing)return;
    const {trail,projection,lengths,past,cursor}=drawing;
    const where=read(time);
    const p=projection.project(where.ra,where.dec);
    cursor.setAttribute('transform',`translate(${ink(p.x)} ${ink(p.y)})`);
    const t=Math.max(0,Math.min(lengths.length-1,(time-trail.start)/(trail.end-trail.start)*(lengths.length-1)));
    const i=Math.min(lengths.length-2,Math.floor(t));
    const passed=lengths[i]+(lengths[i+1]-lengths[i])*(t-i);
    const ratio=1000*passed/(lengths.at(-1)||1);
    past.setAttribute('stroke-dasharray',ink(ratio)+' 1001');
    const label=`${planet} against J2000 stars from Earth on ${fullDate.format(time)}. Trail from ${fullDate.format(trail.start)} to ${fullDate.format(trail.end)}. East is left, north is up.`;
    if(root.getAttribute('aria-label')!==label)root.setAttribute('aria-label',label);
  }

  function resize(){
    const w=window.clientWidth,h=window.clientHeight;
    if(w===width && h===height)return;
    width=w;height=h;print();
  }
  const observer=new ResizeObserver(resize);
  observer.observe(window);
  earthAction.addEventListener('click',()=>actions.setPlanet('Mars'),{signal});
  stations.addEventListener('click',ev=>{
    const button=(ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-dir]');
    if(!state || !button || !stations.contains(button))return;
    const direction=Number(button.dataset.dir)===1?1:-1;
    actions.pause();
    const station=findStation(read,state.time,direction);
    if(station){
      // The public clock is continuous UTC. Preserve sub-day time at each reversal.
      actions.setTime(station.time);
      announcement.textContent=state.planet+' begins '+(station.after==='direct'?'eastward':'westward')+' motion on '+fullDate.format(station.time)+'.';
    }else{
      blockedDirection=direction;blockedAt=state.time;blockedPlanet=state.planet;
      button.disabled=true;
      announcement.textContent='No '+(direction>0?'later':'earlier')+' station in the supported date range.';
      tooltip.textContent=announcement.textContent;tooltip.hidden=false;
    }
  },{signal});
  function pointerPoint(e:PointerEvent):Point|undefined {
    const matrix=root.getScreenCTM();
    if(!matrix)return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    if(Number.isFinite(p.x)&&Number.isFinite(p.y))return p;
  }
  function choose(e:PointerEvent,commit:boolean) {
    if(!drawing || !state)return;
    const p=pointerPoint(e);
    if(!p)return;
    const choice=nearestTime(drawing.points,p);
    if(choice.distance>(e.pointerType==='touch'?23:14)){
      hideHover();return;
    }
    if(commit){
      actions.pause(); actions.setTime(clampTime(choice.time));hideHover();return;
    }
    const at=read(choice.time);
    const q=drawing.projection.project(at.ra,at.dec);
    drawing.hover.setAttribute('transform',`translate(${ink(q.x)} ${ink(q.y)})`);drawing.hover.setAttribute('visibility','visible');
    tooltip.textContent=fullDate.format(choice.time)+' · select to visit';tooltip.hidden=false;
  }
  root.addEventListener('pointermove',e=>{ if(e.pointerType==='mouse' && e.buttons===0)choose(e,false); },{signal});
  root.addEventListener('pointerleave',hideHover,{signal});
  root.addEventListener('pointercancel',()=>{pointerStart=undefined;hideHover();},{signal});
  root.addEventListener('pointerdown',e=>{ if(e.isPrimary && e.button===0)pointerStart={x:e.clientX,y:e.clientY}; },{signal});
  root.addEventListener('pointerup',e=>{
    if(e.isPrimary && pointerStart && Math.hypot(e.clientX-pointerStart.x,e.clientY-pointerStart.y)<8)choose(e,true);
    pointerStart=undefined;
  },{signal});
  resize();
  return {
    update(next) {
      state=next;
      const sameFailure=state.time===blockedAt && state.planet===blockedPlanet;
      if(!sameFailure)blockedDirection=0;
      for(const b of stations.querySelectorAll<HTMLButtonElement>('button')){
        const dir=Number(b.dataset.dir);
        b.disabled=dir===blockedDirection || (dir<0?state.time<=MIN_TIME+DAY/24:state.time>=MAX_TIME-DAY/24);
      }
      print();
    },
    destroy(){abort.abort();observer.disconnect();sheet.remove();drawing=undefined;cachedRead.clear();}
  };
};
