import type {Track,Show} from '../contracts.ts'

type Song={
  // Bass root followed by a close upper voicing. A line holds 4 bars.
  chords:number[][], lead:number[][], bass:number[], arp:number[], kicks:number[], swing:number
}
const songs:Record<Track,Song>={
  'Night Drive':{
    chords:[[38,57,60,64,65],[34,53,57,60,62],[29,53,57,60,64],[36,55,58,60,64]],
    lead:[[0,74,3,77,6,81,11,79,14,77],[2,74,5,72,8,69,14,72],
          [0,76,4,77,7,81,10,84,13,81],[0,79,4,76,7,74,10,72,14,76]],
    bass:[0,0,12,0,0,12,0,7],arp:[1,3,4,2,1,3,2,4],kicks:[0,4,8,12],swing:0
  },
  'Mirage':{
    chords:[[33,55,59,60,64],[28,55,59,62,66],[31,55,59,62,64],[38,54,57,59,64]],
    lead:[[2,76,8,83,11,81],[0,79,6,78,10,76],[3,74,7,76,10,79,13,83],
          [2,81,6,78,9,76,14,71]],
    bass:[0,-1,7,12,-1,0,12,7],arp:[4,2,3,1,4,3,2,1],kicks:[0,7,10],swing:0.12
  },
  'Overpass':{
    chords:[[36,55,60,62,63],[32,55,56,60,63],[34,53,58,60,62],[31,53,55,58,62]],
    lead:[[0,79,3,75,6,74,8,72,11,79,13,82],[0,80,3,79,6,75,9,72,12,68],
          [0,70,3,74,6,77,9,82,12,77,14,74],[0,79,3,77,6,74,8,70,12,67,14,70]],
    bass:[0,12,0,7,0,12,7,12],arp:[1,2,3,4,2,3,1,4],kicks:[0,4,7,10,12],swing:0.04
  }
}
// A contrasting answer for the second four bars. The final passage of
// a sixteen-bar show returns to the opening refrain with an octave double.
const answers:Record<Track,Pick<Song,'chords'|'lead'>>={
  'Night Drive':{
    chords:[[34,53,57,60,62],[36,52,55,60,67],[38,53,57,60,64],[33,52,55,57,61]],
    lead:[[0,77,3,81,6,82,10,81,13,77],[0,76,4,79,7,84,10,83,13,79],
          [0,81,4,77,6,76,10,74,12,72],[0,73,3,76,6,79,10,76,13,73]]
  },
  'Mirage':{
    chords:[[29,53,57,60,64],[31,55,59,62,69],[33,55,59,60,64],[28,52,56,59,62]],
    lead:[[0,81,4,79,7,76,12,72],[2,74,6,79,11,83],[0,84,5,83,7,81,12,79],
          [1,80,6,76,11,74,13,71]]
  },
  'Overpass':{
    chords:[[32,55,56,60,63],[34,53,58,60,62],[36,55,60,62,63],[38,53,57,60,62]],
    lead:[[0,80,3,79,6,75,10,72,13,75],[0,77,3,82,6,84,9,82,13,77],
          [0,79,4,75,7,74,10,72,13,67],[0,69,3,72,6,74,8,77,11,74,14,72]]
  }
}
const rate=32000
const tau=Math.PI*2
const size=2048, mask=size-1
function table(parts:number[]){
  const t=new Float32Array(size)
  for(let i=0;i<size;i++){
    for(let k=0;k<parts.length;k++)t[i]+=parts[k]*Math.sin(tau*(k+1)*i/size)
  }
  return t
}
const round=table([0.76,0.16,0.09,0.05,0.03])
const bright=table([0.62,0.29,0.19,0.14,0.1,0.08,0.06,0.05,0.04,0.03])
const hollow=table([0.7,0,0.23,0,0.11,0,0.06,0,0.03])
const bell=table([0.77,0.08,0.16,0,0.04,0.08])
const sine=table([1])

function drums(){
  // All textures come from a seeded noise stream and pitched oscillators.
  const kick=new Float32Array(rate*0.46)
  const snare=new Float32Array(rate*0.34)
  const hat=new Float32Array(rate*0.24)
  let seed=71, phase=0, prev=0, low=0, band=0
  for(let i=0;i<kick.length;i++){
    const t=i/rate
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    const noise=seed/2147483648-1
    phase+=tau*(47+132*Math.exp(-t*42))/rate
    kick[i]=(Math.sin(phase)*Math.exp(-t*10)+noise*0.25*Math.exp(-t*250))*Math.min(1,t*2800)
    const high=(noise-prev)*0.55
    prev=noise
    if(i<hat.length)hat[i]=high*Math.exp(-t*18)*Math.min(1,i/16)
    low+=0.27*(noise-low)
    band+=0.04*(low-band)
    if(i<snare.length){
      const wash=(low-band+high*0.42)
      const gate=Math.min(1,(0.34-t)*40)
      snare[i]=gate*Math.min(1,i/22)*(0.52*Math.sin(tau*(172*t+0.55*(1-Math.exp(-52*t))))*Math.exp(-t*20)
        +wash*(Math.exp(-t*13)*0.8+0.24*Math.exp(-t*2)))
    }
  }
  return {kick,snare,hat}
}
const kit=drums()

/** Deterministic stereo PCM. The engine holds just the most recent render.
 * Envelopes, releases and echo taps wrap, so a seek and a replay agree. */
export function renderSong(show:Pick<Show,'track'|'bpm'|'bars'>){
  const {bars,bpm,track}=show
  const song=songs[track]
  const beat=rate*60/bpm
  const n=Math.round(bars*4*beat)
  const left=new Float32Array(n), right=new Float32Array(n)
  const dry=new Float32Array(n)
  const drums=new Float32Array(n)
  const duck=new Float32Array(n).fill(1)
  const time=(bar:number,sixteenth:number)=>Math.round((bar*4+(sixteenth+(sixteenth%2)*song.swing)*0.25)*beat)
  function hit(sample:Float32Array, at:number, level:number, length=sample.length){
    for(let j=0,i=at;j<Math.min(sample.length,length);j++,i++){
      if(i>=n)i-=n
      drums[i]+=sample[j]*level*Math.min(1,(length-j)/80)
    }
  }
  function note(at:number,midi:number,beats:number,voice:'pad'|'bass'|'arp'|'lead',level:number,pan:number){
    const bass=voice==='bass', pad=voice==='pad', arp=voice==='arp'
    const length=Math.floor(beats*beat)
    const attack=1/Math.min(length*0.3,rate*(pad ? 0.17 : bass ? 0.004 : 0.009))
    const release=1/Math.min(length*0.6,rate*(pad ? 0.35 : bass ? 0.045 : arp ? 0.15 : 0.19))
    const fall=Math.exp(-(arp ? 7 : bass ? 3.1 : pad ? 0.18 : 1.1)/rate)
    const step=size*440*2**((midi-69)/12)/rate
    const wide=step*(pad ? 1.006 : bass ? 2.003 : 1.0025)
    const wave=bass ? round : pad ? bright : arp ? bell : track==='Overpass' ? bright : hollow
    const second=bass ? sine : pad ? round : arp ? sine : bright
    const mix=bass ? 0.24 : pad ? 0.78 : 0.35
    let phase=0, phaseB=pad ? 503 : 0, amp=level
    for(let j=0,i=at;j<length;j++,i++){
      if(i>=n)i-=n
      const env=amp*Math.min(1,j*attack,(length-j)*release)
      const a=wave[phase&mask]*env, b=second[phaseB&mask]*env*mix
      if(bass)dry[i]+=a+b
      else{
        left[i]+=(a+b*0.55)*(1-pan)
        right[i]+=(a*0.58+b)*(1+pan)
      }
      phase+=step;phaseB+=wide;amp*=fall
    }
  }
  for(let bar=0;bar<bars;bar++){
    const section=Math.floor(bar/4), index=bar%4
    const phrase=section===1 ? answers[track] : song
    const chord=phrase.chords[index]
    const final=bar===bars-1
    const breakBar=bars===16 && section===2
    for(let k=1;k<chord.length;k++){
      note(time(bar,0),chord[k],4.23,'pad',0.068,(k%2===0 ? -1 : 1)*0.32)
    }
    for(let pos=0;pos<8;pos++){
      const pitch=song.bass[pos]
      if(pitch>=0 && (!breakBar || pos%2===0)){
        note(time(bar,pos*2),chord[0]+pitch,breakBar ? 0.87 : 0.43,'bass',pos%2===0 ? 0.28 : 0.22,0)
      }
      if(!breakBar && (section%2 || pos%2===1 || track==='Overpass')){
        note(time(bar,pos*2+1),chord[song.arp[pos]]+12,0.44,'arp',0.093,(pos%2 ? 0.35 : -0.35))
      }
      const open=pos%4===3
      if(!breakBar || pos%2===1)hit(kit.hat,time(bar,pos*2),pos%2 ? 0.135 : 0.072,rate*(open ? 0.21 : 0.067))
    }
    const line=phrase.lead[index]
    for(let k=0;k<line.length;k+=2){
      const pos=line[k], duration=((line[k+2]??16)-pos)/4
      if((breakBar || bars===16 && section===0) && k%4!==0)continue
      const pitch=line[k+1]-(breakBar ? 12 : 0)
      note(time(bar,pos),pitch,duration*0.92+0.07,'lead',0.186,-0.04)
      if((section===3 || final) && k%4===0)note(time(bar,pos),pitch-12,duration,'lead',0.076,0.18)
    }
    for(const k of song.kicks){
      if(breakBar && k!==0 && index<3)continue
      const at=time(bar,k)
      hit(kit.kick,at,0.62)
      // Anticipate the downbeat by 5 ms so sustained voices do not
      // jump when the kick opens a pocket in the mix.
      for(let j=1;j<=160;j++){
        const i=(at-j+n)%n
        duck[i]=Math.min(duck[i],0.38+0.62*j/160)
      }
      for(let j=0;j<0.65*beat;j++){
        const i=(at+j)%n
        duck[i]=Math.min(duck[i],0.38+0.62*j/(beat*0.65))
      }
    }
    if(!breakBar || index===3){
      hit(kit.snare,time(bar,4),0.44)
      hit(kit.snare,time(bar,12),0.48)
      if(index===3){
        hit(kit.snare,time(bar,14),0.23)
        hit(kit.snare,time(bar,15),final ? 0.36 : 0.16)
      }
    }
  }
  // Cross-feed two rhythmic taps from the unprocessed melodic bus.
  const tap1=Math.round(beat*0.75), tap2=Math.round(beat*1.5)
  const l=new Float32Array(n), r=new Float32Array(n)
  for(let i=0;i<n;i++){
    const t1=i<tap1 ? n+i-tap1 : i-tap1, t2=i<tap2 ? n+i-tap2 : i-tap2
    const center=drums[i]+dry[i]*duck[i]
    const a=center+duck[i]*(left[i]+right[t1]*0.28+left[t2]*0.15)
    const b=center+duck[i]*(right[i]+left[t1]*0.28+right[t2]*0.15)
    // A soft knee controls stacked attacks and keeps headroom for capture.
    l[i]=a/Math.sqrt(1+1.24*a*a)
    r[i]=b/Math.sqrt(1+1.24*b*b)
  }
  return {left:l,right:r,rate}
}
