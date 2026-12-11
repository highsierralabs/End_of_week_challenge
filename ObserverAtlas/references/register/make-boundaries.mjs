// Run from ObserverAtlas. The installed MIT-licensed package holds the B1875 table.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const req=createRequire(import.meta.url);
const source=readFileSync(req.resolve('astronomy-engine'),'utf8');
const table=(key)=>source.split('const '+key+' = [')[1].split('];')[0];
const names=Array.from(table('ConstelNames').matchAll(/\['([^']+)', '([^']+)'\]/g),m=>[m[1],m[2]]);
const bounds=Array.from(table('ConstelBounds').matchAll(/\[\s*(\d+),\s*([\d.]+),\s*([\d.]+),\s*(-?[\d.]+)\s*\]/g),m=>m.slice(1).map((v,i)=>i?Math.round(Number(v)*10):Number(v)));
assert.equal(names.length,88);assert.equal(bounds.length,357);
const official={Ant:'Antlia',Boo:'Boötes',Cam:'Camelopardalis',PsA:'Piscis Austrinus'};
const distinct=a=>Array.from(new Set(a)).sort((a,b)=>a-b);
const xs=distinct(bounds.flatMap(b=>[b[1],b[2]])),ys=distinct([-21600,21600,...bounds.map(b=>b[3])]);
const cols=xs.length-1,rows=ys.length-1;
const grid=Array.from({length:rows},(_,j)=>Array.from({length:cols},(_,i)=>{
  const b=bounds.find(b=>b[1]<=xs[i]&&xs[i]<b[2]&&ys[j]>=b[3]);assert.ok(b);return b[0];
}));
const edges=names.map(()=>new Map()),centres=names.map(()=>[0,0,0]);
const key=(x,y)=>x%86400+','+y;
function edge(id,x,y,dx,dy){
  const group=edges[id],k=key(x,y);assert.ok(!group.has(k),'Ambiguous meeting at '+names[id][0]+' '+k);
  group.set(k,[x,y,dx,dy]);
}
const rad=Math.PI/(240*180);
for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const id=grid[j][i],x=xs[i],y=ys[j],dx=xs[i+1]-x,dy=ys[j+1]-y;
  if(j>0&&grid[j-1][i]!==id)edge(id,x,y,dx,0);
  if(grid[j][(i+1)%cols]!==id)edge(id,x+dx,y,0,dy);
  if(j+1<rows&&grid[j+1][i]!==id)edge(id,x+dx,y+dy,-dx,0);
  if(grid[j][(i+cols-1)%cols]!==id)edge(id,x,y+dy,0,-dy);
  const ra=(x+dx/2)*rad,dec=(y+dy/2)*rad,w=dx*(Math.sin((y+dy)*rad)-Math.sin(y*rad));
  centres[id][0]+=w*Math.cos(dec)*Math.cos(ra);centres[id][1]+=w*Math.cos(dec)*Math.sin(ra);centres[id][2]+=w*Math.sin(dec);
}
const records={};
for(const [id,[sym,rawName]] of names.entries()){
  const edgesLeft=edges[id],loops=[];
  while(edgesLeft.size){
    const start=edgesLeft.values().next().value;
    let [x,y]=start;const ends=[[x,y]];
    let lastDir=-1;
    do{
      const k=key((x%86400+86400)%86400,y),e=edgesLeft.get(k);assert.ok(e,'open boundary '+sym+' '+k);edgesLeft.delete(k);
      const dx=e[2],dy=e[3],dir=dx>0?0:dy>0?1:dx<0?2:3;
      if(dir===lastDir && Math.abs(x+dx-ends.at(-2)[0])<28800)ends.pop();
      x+=dx;y+=dy;ends.push([x,y]);lastDir=dir;
    }while(key((x%86400+86400)%86400,y)!==key(start[0],start[1]));
    loops.push(ends.flat().map(n=>n/10));
  }
  const [x,y,z]=centres[id],deg=180/Math.PI;
  records[sym]=[official[sym]??rawName,Math.round(((Math.atan2(y,x)*deg+360)%360)*1000)/1000,Math.round(Math.atan2(z,Math.hypot(x,y))*deg*1000)/1000,loops];
}
const json='{\n'+Object.entries(records).map(([k,v])=>'  '+JSON.stringify(k)+':'+JSON.stringify(v)).join(',\n')+'\n}\n';
writeFileSync('src/register-map/boundaries.json',json);
console.log(Object.keys(records).length+' B1875 regions, '+Object.values(records).reduce((a,r)=>a+r[3].length,0)+' closed components, '+Buffer.byteLength(json)+' bytes.');
