/** The only format stored, passed to the stage or shared with other visitors. */
export const patterns = ['Wave','Ripple','Chase','Pulse','Rain','Spark','Solid','Spectrum'] as const
export const zones = ['All','Letters','Edges','Numbers','Left','Right','Space'] as const
export const layouts = ['Compact','Tenkeyless','Full'] as const
export const caps = ['Midnight','Ivory','Candy','Glass'] as const
export const finishes = ['Graphite','Chrome','Violet','Rose'] as const
export const switches = ['Linear','Tactile','Clicky'] as const
export const tracks = ['Night Drive','Mirage','Overpass'] as const
export const laneNames = ['Base','Motion','Accent'] as const
export const speeds = [0.25,0.5,1,2,4] as const
export const barsOptions = [4,8,16] as const
export const minBpm = 60, maxBpm = 180
export type Motion = {fadeIn:number,fadeOut:number,react:number,reverse:boolean}
export type Clip = {
  /** A nonempty bitset in full-layout order, overriding zone. */
  mask?:string, motion?:Motion,
  id:number, lane:0|1|2, start:number, length:number, pattern:typeof patterns[number],
  zone:typeof zones[number], color:string, endColor:string, speed:typeof speeds[number],
  intensity:number
}
export type Hardware = {
  layout:typeof layouts[number], caps:typeof caps[number], finish:typeof finishes[number],
  switches:typeof switches[number], glow:number
}
export type Track = typeof tracks[number]
export type Show = {
  version:1, title:string, bpm:number, bars:typeof barsOptions[number], track:Track,
  hardware:Hardware, clips:Clip[]
}
// Integers for bpm, start, length, id (positive, <= 1e9) and bars.
// Colors are #rrggbb. Intensity and glow are 0..1. Title is 1..48 characters.
// At most 3 clips per beat, one per lane, half-open ranges with no overlap.
export function atBeat(show:Show, beat:number){
  return show.clips.filter(c=>c.start<=beat && beat<c.start+c.length).sort((a,b)=>a.lane-b.lane)
}
export function wrap(beat:number,bars:number){
  const n=4*bars
  return ((beat%n)+n)%n
}
export type Stage = {
  /** Handle resize from CSS bounds. Energy 0..1 derived from the soundtrack.
   * Canvas is the full scene, including background. Animate only on draw. */
  draw(show:Show, beat:number, energy:number):void
  frameOutput(size:readonly [number,number]|null,glide:boolean):void
  view(mode:'Hero'|'Top'|'Detail'):void
  dispose():void
  backend:'webgl'|'flat'
}
// src/stage/index.ts exports createStage(canvas:HTMLCanvasElement):Stage
export type Analysis = {bpm:number, offset:number, confidence:number, duration:number}
// offset in seconds of first beat. confidence 0..1 heuristic, duration seconds.
export type Engine = {
  // Start or resume the AudioContext from a gesture. No autoplay.
  enable():Promise<void>
  // Play at beat position, looping for show.bars. Local audio repeats if shorter.
  play(show:Show,beat:number):void
  pause():void
  beat():number
  energy():number
  volume(level:number):void
  // Decode and select a file, return beat estimate. On failure keep prior source.
  load(file:File):Promise<Analysis>
  offset(seconds:number):void
  original():void
  // Master output after volume. Audio track owned by engine.
  stream(fresh?:boolean):MediaStream
  dispose():void
}
// src/audio/index.ts exports createEngine():Engine
export type Recording = {stop():Promise<Blob>,cancel():void}
// src/io/index.ts exports:
// encode(show:Show):string (URL-safe token with no #), decode(token:string):Show
// parse(json:string):Show (strict projection and validation), save(show:Show):boolean
// restore():Show|null, download(blob:Blob,name:string):void
// record(canvas:HTMLCanvasElement,audio:MediaStream,muted?:boolean):Recording (throws if unsupported)
// canRecord(canvas:HTMLCanvasElement):boolean
