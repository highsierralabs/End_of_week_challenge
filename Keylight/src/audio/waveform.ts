/** Display-only representation of the first stereo pair. Four milliseconds
 * per bin for ordinary uploads, never more than 300,000 bytes of levels. */
export type Waveform = {
  readonly duration:number
  readonly peaks:Uint8Array
  readonly body:Uint8Array
}
const maxBins=150_000

export function createWaveform(buffer:AudioBuffer):Waveform{
  const {length,duration}=buffer
  const count=Math.min(length,maxBins,Math.max(1,Math.ceil(duration*250)))
  const peaks=new Uint8Array(count),body=new Uint8Array(count)
  const channels=Math.min(buffer.numberOfChannels,2)
  for(let ch=0;ch<channels;ch++){
    const pcm=buffer.getChannelData(ch)
    let start=0
    for(let bin=0;bin<count;bin++){
      const end=Math.floor((bin+1)*length/count)
      let peak=0,energy=0
      for(let i=start;i<end;i++){
        const v=pcm[i]
        peak=Math.max(peak,Math.abs(v))
        energy+=v*v
      }
      // A square root scale keeps quiet pickups and tails in view.
      peaks[bin]=Math.max(peaks[bin],Math.round(255*Math.sqrt(Math.min(1,peak))))
      body[bin]=Math.max(body[bin],Math.round(255*Math.sqrt(Math.min(1,Math.sqrt(energy/(end-start))))))
      start=end
    }
  }
  return {duration,peaks,body}
}

export function lastStart(duration:number){
  return Math.max(0,Math.floor((duration-0.001)*1000+1e-7)/1000)
}
export function clampStart(t:number,duration:number){
  return Number.isFinite(t)?Math.max(0,Math.min(lastStart(duration),Math.round(t*1000)/1000)):0
}

/** The overview and detail panes use the same seconds-based coordinate
 * system. Bias the anchor left to expose the following beats. */
export function detailWindow(duration:number,offset:number,span:number){
  const width=Math.min(duration,Math.max(0.25,span))
  const left=Math.max(0,Math.min(duration-width,offset-width*0.2))
  return {left,width}
}

/** Nearest strong rising edge, weighted by distance. The choice is always
 * local, never skipping to a distant hit when the cursor sits in silence. */
export function nearbyHit(wave:Waveform,offset:number){
  const {duration,body,peaks}=wave
  const scale=body.length/duration
  const first=Math.max(0,Math.floor((offset-0.14)*scale))
  const last=Math.min(body.length-1,Math.ceil((offset+0.14)*scale))
  let best=0,hit:number|null=null
  for(let i=first;i<=last;i++){
    const t=i/scale
    if(Math.abs(offset-t)>0.14)continue
    let prior=0
    for(let k=1;k<=5;k++)prior+=body[i-k]??0
    const rise=body[i]-prior/5
    const edge=peaks[i]-(peaks[i-1]??0)
    if(rise<18 || edge<6)continue
    const score=(rise+edge)*(1-0.68*Math.abs(offset-t)/0.14)
    if(score>best){best=score;hit=clampStart(t,duration)}
  }
  return hit
}
