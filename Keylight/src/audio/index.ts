import {createWaveform,type Waveform} from './waveform.ts'
import {type Analysis, type Engine, type Show, wrap} from '../contracts.ts'
import {analyse, meter} from './analysis.ts'
import {renderSong} from './score.ts'

type Loop = {buffer:AudioBuffer, levels:Float32Array, key:string}

function localLoop(ctx:AudioContext, file:AudioBuffer, duration:number, offset:number){
  const rate=file.sampleRate
  const length=Math.round(duration*rate), start=Math.round(offset*rate)%file.length
  const result=ctx.createBuffer(Math.min(2,file.numberOfChannels),length,rate)
  const fade=Math.min(Math.ceil(rate*0.004),Math.floor(file.length/4))
  for(let channel=0;channel<result.numberOfChannels;channel++){
    const source=file.getChannelData(channel)
    const dest=result.getChannelData(channel)
    for(let i=0,j=start;i<length;i++,j++){
      if(j===source.length)j=0
      // Taper both the show seam and any source-file seams within it.
      const taper=fade ? Math.min(fade,i,length-i-1,j,source.length-j-1)/fade : 1
      dest[i]=Math.max(-1,Math.min(1,source[j]))*taper
    }
  }
  return result
}

function build(ctx:AudioContext,show:Show,file:AudioBuffer|undefined,offset:number,key:string):Loop{
  let buffer:AudioBuffer
  if(file){
    buffer=localLoop(ctx,file,show.bars*240/show.bpm,offset)
  }else{
    const song=renderSong(show)
    buffer=ctx.createBuffer(2,song.left.length,song.rate)
    buffer.copyToChannel(song.left,0)
    buffer.copyToChannel(song.right,1)
  }
  const levels=meter(buffer.getChannelData(0),buffer.sampleRate)
  if(buffer.numberOfChannels>1){
    const other=meter(buffer.getChannelData(1),buffer.sampleRate)
    for(let i=0;i<levels.length;i++)levels[i]=Math.max(levels[i],other[i])
  }
  return {buffer,levels,key}
}

/** A browser without Web Audio can still edit and play the lights. The
 * envelope comes from the same original score, with a monotonic clock. */
function silentEngine():Engine{
  let bars=4, bpm=112, started:number|undefined, position=0, key=''
  let levels:Float32Array|undefined
  function beat(){
    return started===undefined ? position : wrap(position+(performance.now()-started)*bpm/60000,bars)
  }
  function pause(){
    position=beat()
    started=undefined
  }
  function unavailable():never{
    throw Error('This browser has no Web Audio. Preview the lights without sound.')
  }
  return {
    async enable(){},
    play(show,from){
      const next=[show.track,show.bars,show.bpm].join('/')
      if(next!==key){
        const song=renderSong(show)
        levels=meter(song.left,song.rate)
        key=next
      }
      bars=show.bars;bpm=show.bpm
      position=wrap(from,bars)
      started=performance.now()
    },
    beat,pause,
    energy(){
      return levels?.[Math.floor(beat()/(bars*4)*levels.length)]??0
    },
    volume(){},async load(){return unavailable()},offset(){},original:pause,stream:unavailable,
    dispose(){pause();levels=undefined;key=''}
  }
}

export function createEngine():Engine & {waveform:()=>Waveform|undefined}{
  if(typeof AudioContext==='undefined')return {...silentEngine(),waveform:()=>undefined}
  let wave:Waveform|undefined
  let ctx:AudioContext|undefined, master:GainNode|undefined, capture:MediaStreamAudioDestinationNode|undefined
  let loop:Loop|undefined, source:AudioBufferSourceNode|undefined, file:AudioBuffer|undefined
  let envelope:GainNode|undefined, captureInput:GainNode|undefined
  let position=0, started=0, bars=4, bpm=112, offset=0, volume=0.75, revision=0
  let disposed=false
  function context(){
    if(disposed)throw Error('This audio session has ended.')
    if(!ctx){
      if(typeof AudioContext==='undefined')throw Error('Web Audio is unavailable in this browser.')
      ctx=new AudioContext()
      master=ctx.createGain()
      master.gain.value=volume
      master.connect(ctx.destination)
    }
    return ctx
  }
  function beat(){
    return source && ctx ? wrap(position+(ctx.currentTime-started)*bpm/60,bars) : position
  }
  function pause(){
    if(!source)return
    position=beat()
    const now=ctx!.currentTime
    const gain=envelope!.gain
    const level=Math.max(0,Math.min(1,(now-started)/0.004))
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(level,now)
    gain.linearRampToValueAtTime(0,now+0.004)
    source.stop(now+0.004)
    source=undefined
    envelope=undefined
  }
  return {
    waveform:()=>wave,
    async enable(){
      const audio=context()
      if(audio.state!=='running')await audio.resume()
    },
    play(show,from){
      const audio=context()
      const key=[show.bars,show.bpm,file?'file':show.track].join('/')
      if(loop?.key!==key)loop=build(audio,show,file,offset,key)
      pause()
      bars=show.bars;bpm=show.bpm
      position=wrap(from,bars)
      const node=audio.createBufferSource()
      node.buffer=loop.buffer
      node.loop=true
      // Compensate the rounding to a whole number of samples. The audio
      // clock and the playhead now share exactly the same nominal period.
      node.playbackRate.value=loop.buffer.duration/(bars*240/bpm)
      // Four milliseconds of crossfade keep seeks out of the waveform.
      const attack=audio.createGain()
      node.connect(attack).connect(master!)
      node.onended=()=>{node.disconnect();attack.disconnect()}
      envelope=attack
      started=audio.currentTime
      attack.gain.setValueAtTime(0,started)
      attack.gain.linearRampToValueAtTime(1,started+0.004)
      node.start(started,position/(bars*4)*loop.buffer.duration)
      source=node
    },
    pause,beat,
    energy(){
      if(!loop)return 0
      const i=Math.floor(beat()/(bars*4)*loop.levels.length)
      return loop.levels[i]??0
    },
    volume(value){
      if(!Number.isFinite(value))return
      volume=Math.min(1,Math.max(0,value))
      if(master && ctx){
        if(source)master.gain.setTargetAtTime(volume,ctx.currentTime,0.009)
        else{
          master.gain.cancelScheduledValues(0)
          master.gain.setValueAtTime(volume,ctx.currentTime)
        }
      }
    },
    async load(input:File):Promise<Analysis>{
      if(input.size>48*1024*1024)throw Error('Choose an audio file smaller than 48 MB.')
      if(input.size===0)throw Error('This audio file is empty.')
      const ticket=++revision
      const audio=context()
      let decoded:AudioBuffer
      try{
        decoded=await audio.decodeAudioData(await input.arrayBuffer())
      }catch{
        throw Error('Could not read this track. Try a WAV or MP3 file.')
      }
      if(disposed || ticket!==revision)throw Error('Audio selection changed.')
      if(decoded.duration<0.25 || decoded.duration>600)throw Error('Choose a track between 0.25 seconds and 10 minutes.')
      const channels=[decoded.getChannelData(0)]
      if(decoded.numberOfChannels>1)channels.push(decoded.getChannelData(1))
      const analysis=analyse(channels,decoded.sampleRate)
      pause()
      loop=undefined
      wave=createWaveform(decoded)
      file=decoded
      offset=analysis.offset
      return analysis
    },
    offset(seconds){
      if(!file || !Number.isFinite(seconds))return
      pause()
      offset=Math.max(0,Math.min((file.length-1)/file.sampleRate,seconds))
      loop=undefined
    },
    original(){
      revision++
      pause()
      loop=undefined
      wave=undefined
      file=undefined
      offset=0
    },
    stream(fresh=false){
      const audio=context()
      // A reused recording destination can hold the tail of the previous song.
      // Listen only to the new take, never the preview's crossfade.
      if(fresh && capture){
        captureInput?.disconnect(capture)
        capture.stream.getTracks().forEach(t=>t.stop())
        capture=undefined
      }
      if(!capture){
        if(typeof audio.createMediaStreamDestination!=='function')throw Error('Audio recording is unavailable in this browser.')
        capture=audio.createMediaStreamDestination()
        if(fresh && envelope){
          captureInput=audio.createGain()
          captureInput.gain.value=volume
          envelope.connect(captureInput)
        }else captureInput=master
        captureInput!.connect(capture)
      }
      return capture.stream
    },
    dispose(){
      if(disposed)return
      revision++
      disposed=true
      pause()
      master?.disconnect()
      capture?.stream.getTracks().forEach(t=>t.stop())
      void ctx?.close()
      wave=undefined;ctx=undefined;master=undefined;capture=undefined;loop=undefined;file=undefined
    }
  }
}
