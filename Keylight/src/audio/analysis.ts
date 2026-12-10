import {minBpm, maxBpm, type Analysis} from '../contracts.ts'

const hz = 200
const weights = [0,0.35,0.22,0.09,0.25,0,0,0,0.09]
const maxSeconds = 48
const clamp = (x:number)=>Math.min(1,Math.max(0,x))

/** Positive changes in two energy bands. Sum channel powers so inverted stereo
 * does not cancel. Never allocate per input sample, even for a long song. */
function onsets(channels:readonly Float32Array[], rate:number){
  const count = Math.floor(Math.min(channels[0].length/rate,maxSeconds)*hz)
  const flux = new Float32Array(count)
  const alpha = 1-Math.exp(-2*Math.PI*150/rate)
  for(const samples of channels.slice(0,2)){
    let pole=0, lastBass=0, lastTreble=0, i=0
    for(let j=0;j<count;j++){
      let bass=0, treble=0
      const end=Math.round((j+1)*rate/hz), size=end-i
      for(;i<end;i++){
        const x=samples[i]
        pole+=alpha*(x-pole)
        bass+=pole*pole
        treble+=(x-pole)*(x-pole)
      }
      bass=Math.sqrt(bass/size)
      treble=Math.sqrt(treble/size)
      flux[j]+=1.6*Math.max(0,bass-lastBass)+Math.max(0,treble-lastTreble)
      lastBass=bass
      lastTreble=treble
    }
  }
  // Local maxima retain the attack, without interpreting the body of one
  // drum as a second beat. The floor adapts to changes in the arrangement.
  const peaks:number[]=[]
  let avg=0, maximum=0
  for(let j=0;j<count;j++){
    const limit=Math.max(0.0002,avg*2.5)
    avg+=0.025*(flux[j]-avg)
    if(flux[j]<limit)continue
    const last=peaks.at(-1)
    if(last!==undefined && j-last<10){
      if(flux[j]<=flux[last])continue
      peaks.pop()
    }
    peaks.push(j)
    maximum=Math.max(maximum,flux[j])
  }
  const envelope=new Float32Array(count+1)
  for(const p of peaks){
    if(flux[p]<maximum*0.035)continue
    const weight=Math.sqrt(flux[p]/maximum)
    for(let k=Math.max(0,p-6);k<=Math.min(count,p+6);k++){
      envelope[k]=Math.max(envelope[k],weight*(1-Math.abs(k-p)/7))
    }
  }
  return {peaks:peaks.filter(p=>envelope[p]>0),envelope,count}
}

export function analyse(channels:readonly Float32Array[], rate:number):Analysis{
  const duration=channels[0].length/rate
  const fallback={bpm:112,offset:0,confidence:0,duration}
  if(duration<1.5)return fallback
  const {peaks,envelope,count}=onsets(channels,rate)
  if(peaks.length<4)return fallback
  let best=0,bpm=112
  // Compare several future attacks, with fractional-bin interpolation. A
  // regular every-other-beat match should lose to the denser correct match.
  for(let candidate=minBpm;candidate<=maxBpm;candidate++){
    const period=60*hz/candidate
    let score=0,total=0
    for(const p of peaks){
      const weight=envelope[p]
      total+=weight*weight
      for(const m of [1,2,3,4,8]){
        const at=p+m*period
        if(at>=count)break
        const a=Math.floor(at), f=at-a
        score+=weight*(envelope[a]*(1-f)+envelope[a+1]*f)*weights[m]
      }
    }
    // Favor a pulse that explains more of the actual attacks. This
    // discriminates between half time and a syncopated 4/4 pattern.
    let top=0
    const bins=new Float32Array(Math.ceil(period))
    for(const p of peaks){
      const phase=p%period
      const value=envelope[p]**2
      for(let k=-7;k<=7;k++){
        const slot=Math.round((phase+k+period)%period)%bins.length
        bins[slot]+=value*(1-Math.abs(k)/8)
        top=Math.max(top,bins[slot])
      }
    }
    score=score/total*(0.76+0.49*top/total)*(1-0.06*Math.abs(115-candidate)/65)
    if(score>best){best=score;bpm=candidate}
  }
  if(best<0.08)return fallback
  const period=60*hz/bpm
  let strength=0,start=0
  const early=peaks.filter(p=>p<Math.min(12*hz,count))
  for(const p of early.length ? early : peaks.slice(0,32)){
    let votes=0
    for(const q of peaks){
      const delta=Math.abs((q-p)/period-Math.round((q-p)/period))*period
      votes+=envelope[q]**2*Math.max(0,1-delta/9)
    }
    if(votes>strength){strength=votes;start=p}
  }
  // Select the first supported attack. Preserve an intro or silence by
  // exposing its offset instead of silently moving a later phrase to zero.
  for(const p of peaks){
    const phase=(start-p)/period
    if(Math.abs(phase-Math.round(phase))*period<=4){start=p;break}
  }
  return {bpm,offset:start/hz,confidence:clamp((best-0.08)/0.72)*clamp(strength/7),duration}
}

/** Make a short per-frame envelope out of the signal the user will hear.
 * A forward peak hold and trailing decay keep brief attacks visible. */
export function meter(samples:Float32Array,rate:number){
  const step=Math.max(1,Math.round(rate/100))
  const out=new Float32Array(Math.ceil(samples.length/step))
  let peak=0
  for(let i=0;i<samples.length;i+=step){
    let power=0
    const end=Math.min(i+step,samples.length)
    for(let j=i;j<end;j++)power+=samples[j]*samples[j]
    const value=Math.sqrt(power/(end-i))
    peak=Math.max(peak,value)
    out[Math.floor(i/step)]=value
  }
  const gain=1/Math.max(0.02,peak*0.9)
  let prev=0
  for(let j=0;j<out.length*2;j++){
    const i=j%out.length
    const x=j<out.length ? Math.min(1,out[i]*gain) : out[i]
    prev=Math.max(x,prev*0.924)
    out[i]=prev
  }
  return out
}
