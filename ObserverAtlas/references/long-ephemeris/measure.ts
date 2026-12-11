import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {DAY, PLANETS, type Planet} from '../../src/contracts.ts';
import {astro} from '../../src/sky/index.ts';
import manifest from './manifest.json' with {type:'json'};

const rad=Math.PI/180;
const stamp=(time:number)=>new Date(time).toISOString().slice(0,10);
const signed=(a:number,b:number)=>(b-a+540)%360-180;
type View='orbit'|'sight';
interface Sample {error:number;date:string}
interface Values {view:View;planet:Planet;angle:Sample[];distance:Sample[];seam:string}
function position(planet:Planet,view:View,time:number){
  if(view==='orbit'){
    const s=astro.orbit(planet,time);
    return {lon:s.lon,lat:s.lat,range:s.radius};
  }
  const s=astro.sight(planet,time)!;
  return {lon:s.ra,lat:s.dec,range:s.distance};
}

// Locate an actual printed coordinate wrap inside a candidate interval.
// Do not infer the number of revolutions from just the endpoints.
function checkSeam(planet:Planet,view:View,start:number,end:number){
  let previous=position(planet,view,start).lon;
  for(let time=start+DAY;time<=end;time+=DAY){
    const next=position(planet,view,time).lon;
    if(Math.abs(next-previous)>180){
      let lo=time-DAY,hi=time;
      while(hi-lo>1000){
        const mid=Math.floor((lo+hi)/2);
        if((position(planet,view,mid).lon>180)===(previous>180))lo=mid;else hi=mid;
      }
      const a=position(planet,view,lo),b=position(planet,view,hi);
      assert.ok(Math.abs(b.lon-a.lon)>359.999 && Math.abs(signed(a.lon,b.lon))<.001);
      assert.ok(Math.abs(b.lat-a.lat)<.001 && Math.abs(b.range-a.range)<1e-5);
      return stamp(hi);
    }
    previous=next;
  }
  return '';
}

export function measure(){
  const bytes=gunzipSync(readFileSync(new URL('./vectors.f64.gz',import.meta.url)));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest.sha256Raw);
  assert.equal(bytes.length,manifest.epochs*15*24);
  assert.equal(manifest.vectors,manifest.epochs*15);
  const first=Date.parse(manifest.first+'T00:00:00Z'),step=manifest.cadenceDays*DAY;
  assert.equal(stamp(first+(manifest.epochs-1)*step),manifest.last);
  const expected=PLANETS.flatMap(planet=>planet==='Earth'?['Earth/orbit']:[planet+'/orbit',planet+'/sight']);
  assert.deepEqual(manifest.series.map(s=>s.planet+'/'+s.view),expected);
  let offset=0;
  const results:Values[]=[];
  for(const source of manifest.series){
    const view=source.view as View,planet=source.planet as Planet,angle:Sample[]=[],distance:Sample[]=[];
    let previous:number|null=null,seam='';
    for(let i=0;i<manifest.epochs;i++){
      const time=first+i*step,date=stamp(time),observed=position(planet,view,time);
      const x=bytes.readDoubleLE(offset),y=bytes.readDoubleLE(offset+8),z=bytes.readDoubleLE(offset+16);
      offset+=24;
      const range=Math.hypot(x,y,z),lon=observed.lon*rad,lat=observed.lat*rad;
      const u=Math.cos(lat)*Math.cos(lon),v=Math.cos(lat)*Math.sin(lon),w=Math.sin(lat);
      const cross=Math.hypot(v*z-w*y,w*x-u*z,u*y-v*x);
      const separation=Math.atan2(cross,u*x+v*y+w*z)/rad*3600;
      const percent=100*Math.abs(observed.range-range)/range;
      assert.ok(Number.isFinite(separation) && Number.isFinite(percent) && range>0 && observed.range>0);
      assert.ok(observed.lon>=0 && observed.lon<360 && Math.abs(observed.lat)<=90);
      angle.push({date,error:separation});distance.push({date,error:percent});
      const referenceLongitude=(Math.atan2(y,x)/rad+360)%360;
      // A second, independently wrapped angular coordinate guards the RA/longitude seam.
      assert.ok(Math.abs(signed(referenceLongitude,observed.lon))<.1,planet+' '+view+' '+date);
      if(!seam && previous!==null && Math.abs(previous-referenceLongitude)>180)seam=checkSeam(planet,view,time-step,time);
      previous=referenceLongitude;
    }
    assert.ok(seam,'Local seam bracket for '+planet+' '+view);
    results.push({view,planet,angle,distance,seam});
  }
  assert.equal(offset,bytes.length);
  return results;
}

function summary(samples:Sample[],digits:number){
  const ranked=[...samples].sort((a,b)=>a.error-b.error);
  const quantile=(p:number)=>{
    const index=(ranked.length-1)*p,lo=Math.floor(index);
    return (ranked[lo].error+(index-lo)*(ranked[Math.ceil(index)].error-ranked[lo].error)).toFixed(digits);
  };
  const worst=ranked[ranked.length-1];
  return [quantile(.5),quantile(.95),worst.error.toFixed(digits),worst.date].join(' | ');
}

export function render(rows:Values[]){
  const out=['# Long ephemeris sample results','',
    'Sampled every '+manifest.cadenceDays+' days from '+manifest.first+' to '+manifest.last+
    ' at 00:00 UT. Each series contains '+manifest.epochs+' Horizons positions. Angular separation is in arcseconds and absolute relative range difference in percent. Median and 95th percentile use linear interpolation at rank (n − 1)p.',''];
  for(const view of ['orbit','sight'] as const){
    const series=rows.filter(r=>r.view===view);
    out.push(view==='orbit'?'## Geometric from the Sun':'## Light-time and aberration corrected from Earth','',
      '| Planet | Angle median | Angle P95 | Angle max | Date of max angle | Range median | Range P95 | Range max | Date of max range | Local wrap checked |',
      '|---|---:|---:|---:|---|---:|---:|---:|---|---|');
    for(const row of series)out.push('| '+row.planet+' | '+summary(row.angle,3)+' | '+summary(row.distance,6)+' | '+row.seam+' |');
    out.push('| All sampled vectors | '+summary(series.flatMap(r=>r.angle),3)+' | '+summary(series.flatMap(r=>r.distance),6)+' | — |','');
  }
  return out.join('\n')+'\n';
}
