// The engine: the whole studio as messages in and samples out (EngineCore, architecture section 4).
// It holds the compiled song, one Strip per track, the transport, the pump and the effects rack,
// and renders in fixed blocks of MAX_BLOCK frames that it splits at every note event and section
// boundary, so each note starts on its exact sample.
//
// Before changing: three invariants carry the correctness bar.
// 1. Time is an integer count of samples since an origin (a section start, a play, or a timing
//    change), plus `phase`, the fraction of a sample by which the true origin lies before that
//    count's zero. An event at swung tick e falls on sample
//    ceil((e - originTick) * samplesPerTick - phase - EPS). Never accumulate ticks per block:
//    rounding would then depend on the block size. The phase carries a section's fractional end
//    into the next section, so loops stay on the tempo grid however long they run.
// 2. The engine always renders whole internal blocks and stages them, whatever buffer size
//    `process` is called with, so the output is bit-identical for 128-frame and 4096-frame calls.
// 3. `process` and everything it calls must not allocate: buffers are made when a song arrives,
//    and numbers that change per block travel in fields, not arguments (V8 boxes a float argument
//    to a call it does not inline).

import {
  BPM_MAX,
  BPM_MIN,
  type DspRegistry,
  ENGINE_FX_PARAMS,
  type EngineCore,
  type FromEngine,
  type FxRack,
  type InstrumentDef,
  LANE_KICK,
  MAX_BLOCK,
  MAX_TRACKS,
  MIX_PARAMS,
  type ParamSpec,
  type Song,
  TICKS_PER_BEAT,
  type ToEngine,
  type TrackMix,
  clampParam,
  paramValue,
  swingTick,
} from '../../contracts';
import { type CompiledSection, type CompiledTrack, CompileCache, sameEvents, songSwing } from './compile';
import { type FrameData, FrameQueue } from './frames';
import { hash3, hashString } from './hash';
import { Pump } from './pump';
import { MixBus, Strip } from './strip';

/** Guard against an event landing one sample late because of floating-point rounding. */
const EPS = 1e-7;
/** A frame is posted at least this often while anything plays or sounds. */
export const FRAME_SAMPLES = 1024;
/** -90 dB: below this a stopped engine counts as silent and stops posting frames. */
const SILENCE = Math.pow(10, -90 / 20);
const MAX_KICKS = 256;

const MIX_FIELDS: readonly { spec: ParamSpec; field: keyof TrackMix }[] = MIX_PARAMS.map((spec) => ({
  spec,
  field: spec.id.slice(4) as keyof TrackMix,
}));
const MIX_SPEC = new Map<string, ParamSpec>(MIX_PARAMS.map((s) => [s.id, s]));
const ENGINE_FX = new Map<string, ParamSpec>(ENGINE_FX_PARAMS.map((s) => [s.id, s]));
const RELEASE_SPEC = ENGINE_FX.get('duck.release')!;
const DEPTH_SPEC = ENGINE_FX.get('duck.depth')!;

/** Straight tick from a swung one: the inverse of swingTick. */
export function unswingTick(y: number, swing: number): number {
  if (swing <= 0) return y;
  const pair = 12;
  const base = Math.floor(y / pair) * pair;
  const x = y - base;
  const mid = 6 * (1 + swing);
  return base + (x < mid ? (x * 6) / mid : 6 + ((x - mid) * 6) / (pair - mid));
}

function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

export class Engine implements EngineCore {
  readonly sampleRate: number;
  private readonly registry: DspRegistry;
  private readonly rack: FxRack;
  private readonly rackSpecs = new Map<string, ParamSpec>();
  private readonly rackApplied = new Map<string, number>();
  private readonly cache = new CompileCache();

  private song: Song | null = null;
  private sections: CompiledSection[] = [];
  private sectionStart: number[] = [];
  private strips: Strip[] = [];
  private fading: Strip[] = [];
  private anySolo = false;

  // Transport.
  private playing = false;
  private once = false;
  /** Playing one section a counted number of times (the section export), not the song. */
  private counted = false;
  private loopSection: number | null = null;
  private loopsLeft = 0;
  private section = 0;
  private originTick = 0;
  private sinceOrigin = 0;
  /** Fraction of a sample by which the true origin precedes sample 0 of `sinceOrigin` (see top). */
  private phase = 0;
  /** The phase the next section starts with, handed from a boundary to `advance`. */
  private carry = 0;
  private bpm = 120;
  private spt: number;
  private swing = 0;

  // Engine effects.
  private duckRelease = RELEASE_SPEC.def;
  private duckDepth = DEPTH_SPEC.def;
  private readonly pump: Pump;
  private readonly kicks = new Int32Array(MAX_KICKS);
  private kickCount = 0;
  /** A kick to start the pump on the first sample of the next block (live, or on a block's last edge). */
  private kickNext = false;

  // Block buffers: the bus every strip mixes into; the master doubles as the staging buffer.
  private readonly bus: MixBus;
  private stagePos = MAX_BLOCK;

  /** Scratch for finding which pitches sound at a seek: the event index of each, or -1. */
  private readonly sounding = new Int32Array(128);

  // Frames.
  private readonly queue = new FrameQueue();
  private readonly frame: FrameData = {
    playing: false,
    section: 0,
    tick: 0,
    songTick: 0,
    trackCount: 0,
    peaks: new Float32Array(MAX_TRACKS),
    masterL: 0,
    masterR: 0,
    reduction: 0,
    duck: 1,
  };
  private sinceFrame = 0;
  private frameDue = false;
  private masterPeakL = 0;
  private masterPeakR = 0;

  constructor(sampleRate: number, registry: DspRegistry) {
    this.sampleRate = sampleRate;
    this.registry = registry;
    this.rack = registry.fx.create(sampleRate, hash3(0, 0x5ac4, 0));
    for (const spec of registry.fx.params) this.rackSpecs.set(spec.id, spec);
    for (const spec of this.rack.params) this.rackSpecs.set(spec.id, spec);
    this.spt = this.samplesPerTick(this.bpm);
    this.bus = new MixBus(sampleRate);
    this.pump = new Pump(sampleRate);
    this.rack.setTempo(this.bpm);
    for (const spec of this.rackSpecs.values()) this.setRackParam(spec.id, spec.def);
  }

  // ---------------------------------------------------------------- messages

  handle(msg: ToEngine): void {
    switch (msg.type) {
      case 'song':
        this.setSong(msg.song);
        break;
      case 'param':
        this.setParam(msg.target, msg.id, msg.value);
        break;
      case 'play':
        this.play(msg.section ?? 0, msg.tick ?? 0, msg.once === true, 0);
        break;
      case 'stop':
        this.stopTransport();
        break;
      case 'loop':
        this.loopSection = this.validSection(msg.section);
        break;
      case 'noteOn': {
        const index = this.stripIndex(msg.trackId);
        const strip = this.strips[index];
        if (!strip) break;
        const pitch = Math.round(finiteOr(msg.pitch, -1));
        if (pitch < 0 || pitch > 127) break;
        const velocity = Math.min(1, Math.max(0, finiteOr(msg.velocity, 0)));
        strip.inst.noteOn(pitch, velocity);
        strip.live[pitch] = 1;
        if (strip.def.kind === 'drums' && pitch === LANE_KICK) this.kickNext = true;
        this.queue.addNote(index, pitch, velocity);
        break;
      }
      case 'noteOff': {
        const strip = this.strips[this.stripIndex(msg.trackId)];
        const pitch = Math.round(finiteOr(msg.pitch, -1));
        if (!strip || pitch < 0 || pitch > 127) break;
        strip.live[pitch] = 0;
        // The sequencer still holds this pitch: its own note-off will release it.
        if (!strip.held[pitch]) strip.inst.noteOff(pitch);
        break;
      }
      case 'panic':
        this.panic();
        break;
    }
  }

  /** Play one section `loops` times and then end, as `once` does for the song (offline render). */
  playLoops(section: number, loops: number): void {
    this.play(section, 0, true, Math.max(1, Math.floor(loops)));
  }

  /** Samples one section lasts at the current tempo, counted from a play at its top. */
  sectionSamples(index: number): number {
    const sec = this.sections[index];
    if (!sec || sec.lengthTicks <= 0) return 0;
    return Math.ceil(sec.lengthTicks * this.spt - EPS);
  }

  /**
   * Samples from a play at the top until the transport ends: the whole song played once (section
   * null), or one section played `loops` times. It follows the transport's own sum, the fractional
   * end of each section carried into the next, so 'ended' falls on the last of these samples.
   */
  playLength(section: number | null, loops = 1): number {
    let phase = 0;
    let total = 0;
    const step = (ticks: number): void => {
      if (ticks <= 0) return;
      const exact = ticks * this.spt - phase;
      const bnd = Math.ceil(exact - EPS);
      total += bnd;
      phase = bnd - exact;
    };
    if (section === null) {
      for (const sec of this.sections) step(sec.lengthTicks);
    } else {
      const sec = this.sections[section];
      for (let i = 0; sec && i < loops; i++) step(sec.lengthTicks);
    }
    return total;
  }

  /** The compiled form of a section, as the transport plays it (for tests and the validation page). */
  compiled(index: number): CompiledSection | undefined {
    return this.sections[index];
  }

  /** How many tracks-in-sections the last song message had to compile rather than reuse. */
  get lastCompileCount(): number {
    return this.cache.lastCompiled;
  }

  drain(): FromEngine[] {
    return this.queue.drain();
  }

  // ---------------------------------------------------------------- audio

  process(outL: Float32Array, outR: Float32Array): void {
    const n = Math.min(outL.length, outR.length);
    const mL = this.bus.masterL;
    const mR = this.bus.masterR;
    let w = 0;
    while (w < n) {
      if (this.stagePos >= MAX_BLOCK) {
        this.renderBlock();
        this.stagePos = 0;
      }
      const take = Math.min(n - w, MAX_BLOCK - this.stagePos);
      const s = this.stagePos;
      for (let i = 0; i < take; i++) {
        outL[w + i] = mL[s + i]!;
        outR[w + i] = mR[s + i]!;
      }
      w += take;
      this.stagePos += take;
    }
  }

  private renderBlock(): void {
    const N = MAX_BLOCK;
    const bus = this.bus;
    bus.clear();
    this.kickCount = 0;
    if (this.kickNext) {
      this.kicks[this.kickCount++] = 0;
      this.kickNext = false;
    }
    const noteMark = this.queue.noteMark();
    const strips = this.strips;
    for (let i = 0; i < strips.length; i++) strips[i]!.rendered = 0;
    for (let i = 0; i < this.fading.length; i++) this.fading[i]!.rendered = 0;

    // Sequence: split the block at every section boundary, and each track at its events.
    let cur = 0;
    let guard = 0;
    while (cur < N && this.playing) {
      const sec = this.sections[this.section];
      if (!sec || ++guard > 4 * (this.sections.length + 2)) {
        this.stopTransport();
        break;
      }
      const exact = (sec.lengthTicks - this.originTick) * this.spt - this.phase;
      const bnd = Math.ceil(exact - EPS) | 0;
      const off = cur + Math.max(0, bnd - this.sinceOrigin);
      // A boundary on the block's last edge is this block's: a song played once ends, and says
      // so, in the block that holds its last sample (review finding 27).
      const boundary = off <= N;
      const end = boundary ? off : N;
      const limit = this.sinceOrigin + (end - cur);
      for (let t = 0; t < strips.length; t++) {
        const ct = sec.tracks[t];
        if (ct) this.runTrack(t, strips[t]!, ct, cur, limit);
      }
      if (boundary) {
        // Everything left in the section (the note-offs at its end) happens on the boundary sample.
        for (let t = 0; t < strips.length; t++) {
          const ct = sec.tracks[t];
          const strip = strips[t]!;
          if (!ct) continue;
          strip.renderTo(end);
          while (strip.cursor < ct.count) this.fire(t, strip, ct, strip.cursor++, end);
        }
        // The next section starts where this one truly ended; if the playhead had already passed
        // the end (the section was shortened under it), it starts now.
        this.carry = bnd >= this.sinceOrigin ? bnd - exact : 0;
        this.sinceOrigin += end - cur;
        this.advance();
      } else {
        this.sinceOrigin += end - cur;
      }
      cur = end;
    }

    for (let i = 0; i < strips.length; i++) strips[i]!.renderTo(N);
    for (let i = 0; i < this.fading.length; i++) {
      const f = this.fading[i]!;
      if (!f.dead) f.renderTo(N);
    }

    // Pump, strips, sends, rack.
    this.pump.riseSamples = (this.duckRelease * 60 * this.sampleRate) / this.bpm;
    this.pump.fill(bus.pump, N, this.kicks, this.kickCount);
    bus.depth = this.duckDepth;
    for (let i = 0; i < strips.length; i++) {
      const s = strips[i]!;
      s.mix(bus, !s.mute && (!this.anySolo || s.solo));
    }
    for (let i = 0; i < this.fading.length; i++) {
      const f = this.fading[i]!;
      if (f.dead) continue;
      f.mix(bus, false);
      if (f.silent()) f.dead = true;
    }
    this.rack.processSends(bus.chL, bus.chR, bus.dlL, bus.dlR, bus.rvL, bus.rvR, bus.masterL, bus.masterR, 0, N);
    this.rack.processMaster(bus.masterL, bus.masterR, 0, N);

    // Never let a NaN reach the speakers, and meter the master.
    let pl = this.masterPeakL;
    let pr = this.masterPeakR;
    const mL = bus.masterL;
    const mR = bus.masterR;
    for (let i = 0; i < N; i++) {
      let l = mL[i]!;
      let r = mR[i]!;
      if (!Number.isFinite(l)) mL[i] = l = 0;
      if (!Number.isFinite(r)) mR[i] = r = 0;
      if (l < 0) l = -l;
      if (r < 0) r = -r;
      if (l > pl) pl = l;
      if (r > pr) pr = r;
    }
    this.masterPeakL = pl;
    this.masterPeakR = pr;

    this.queue.sortNotesFrom(noteMark);
    this.sinceFrame += N;
    if (this.frameDue || this.sinceFrame >= FRAME_SAMPLES) {
      let loud = pl > SILENCE || pr > SILENCE;
      for (let i = 0; i < strips.length; i++) if (strips[i]!.peak > SILENCE) loud = true;
      if (this.frameDue || this.playing || loud) this.postFrame();
      else this.resetMeters();
    }
  }

  /** Sample (since the origin) on which an event at swung tick `tick` falls. */
  private eventSample(tick: number): number {
    return Math.ceil((tick - this.originTick) * this.spt - this.phase - EPS);
  }

  /** Fire the track's events that fall before `limit` (samples since the origin), rendering between them. */
  private runTrack(t: number, strip: Strip, ct: CompiledTrack, cur: number, limit: number): void {
    const origin = this.originTick;
    const spt = this.spt;
    const phase = this.phase;
    const since = this.sinceOrigin;
    while (strip.cursor < ct.count) {
      const idx = strip.cursor;
      const s = Math.ceil((ct.tick[idx]! - origin) * spt - phase - EPS) | 0;
      if (s >= limit) break;
      let frame = cur + (s - since);
      if (frame < cur) frame = cur;
      strip.renderTo(frame);
      this.fire(t, strip, ct, idx, frame);
      strip.cursor = idx + 1;
    }
  }

  private fire(t: number, strip: Strip, ct: CompiledTrack, idx: number, frame: number): void {
    const p = ct.pitch[idx]!;
    const inst = strip.inst;
    if (ct.on[idx] === 1) {
      const v = ct.velocity[idx]!;
      if (ct.drums) {
        inst.noteOn(p, v);
        if (p === LANE_KICK) this.addKick(frame);
      } else {
        if (strip.held[p]) inst.noteOff(p);
        inst.noteOn(p, v);
        strip.held[p] = 1;
      }
      this.queue.addNoteFrom(t, p, ct.velocity, idx, frame);
    } else if (!ct.drums && strip.held[p]) {
      strip.releaseSeq(p);
    }
  }

  private addKick(frame: number): void {
    if (frame >= MAX_BLOCK) {
      // A kick on the block's last edge (a section boundary there) starts the next block.
      this.kickNext = true;
      return;
    }
    if (this.kickCount >= MAX_KICKS) return;
    let i = this.kickCount++;
    while (i > 0 && this.kicks[i - 1]! > frame) {
      this.kicks[i] = this.kicks[i - 1]!;
      i--;
    }
    this.kicks[i] = frame;
  }

  // ---------------------------------------------------------------- transport

  private samplesPerTick(bpm: number): number {
    return (this.sampleRate * 60) / (bpm * TICKS_PER_BEAT);
  }

  /** Swung tick under the playhead (the next sample to be rendered). */
  private currentTick(): number {
    return this.originTick + (this.sinceOrigin + this.phase) / this.spt;
  }

  private validSection(section: number | null | undefined): number | null {
    if (section === null || section === undefined || !Number.isFinite(section)) return null;
    const s = Math.floor(section);
    return s >= 0 && s < this.sections.length ? s : null;
  }

  private play(section: number, tick: number, once: boolean, loops: number): void {
    if (!this.song || this.sections.length === 0) return;
    for (let i = 0; i < this.strips.length; i++) this.strips[i]!.releaseHeld();
    const s = Math.min(this.sections.length - 1, Math.max(0, Math.floor(finiteOr(section, 0))));
    const length = this.sections[s]!.lengthTicks;
    const t = Math.min(length, Math.max(0, finiteOr(tick, 0)));
    this.section = s;
    this.originTick = swingTick(t, this.swing);
    this.sinceOrigin = 0;
    this.phase = 0;
    this.once = once;
    this.loopsLeft = loops;
    this.counted = loops > 0;
    this.playing = true;
    this.seekAll();
    this.chaseAll();
    this.frameDue = true;
  }

  private stopTransport(): void {
    const wasPlaying = this.playing;
    this.playing = false;
    this.loopsLeft = 0;
    this.counted = false;
    for (let i = 0; i < this.strips.length; i++) {
      const s = this.strips[i]!;
      s.forgetHolds();
      s.inst.allNotesOff();
    }
    if (wasPlaying) this.frameDue = true;
  }

  /**
   * At a section boundary: move to the next section, loop, wrap or end. A song played once goes
   * through to its end whatever section loop is selected (review finding 10); the loop applies to
   * ordinary playing, and a counted section export repeats its own section.
   */
  private advance(): void {
    const count = this.sections.length;
    if (this.counted) {
      this.loopsLeft--;
      if (this.loopsLeft <= 0) {
        this.endSong();
        return;
      }
    }
    const songOnce = this.once && !this.counted;
    let next = this.counted ? this.section : songOnce ? this.section + 1 : (this.loopSection ?? this.section + 1);
    for (let tries = 0; tries <= count; tries++) {
      if (next >= count) {
        if (songOnce) {
          this.endSong();
          return;
        }
        next = 0;
      }
      if (this.sections[next]!.lengthTicks > 0) {
        this.section = next;
        this.originTick = 0;
        this.sinceOrigin = 0;
        this.phase = this.carry;
        for (let i = 0; i < this.strips.length; i++) this.strips[i]!.cursor = 0;
        return;
      }
      next++;
    }
    this.stopTransport();
  }

  private endSong(): void {
    const sec = this.sections[this.section];
    this.originTick = sec ? sec.lengthTicks : 0;
    this.sinceOrigin = 0;
    this.phase = 0;
    this.stopTransport();
    this.queue.pushEnded();
  }

  /** Put every track's cursor on its first event not yet due. */
  private seekAll(): void {
    for (let i = 0; i < this.strips.length; i++) this.seek(this.strips[i]!, this.sections[this.section]?.tracks[i]);
  }

  private seek(strip: Strip, ct: CompiledTrack | undefined): void {
    strip.cursor = 0;
    if (!ct) return;
    while (strip.cursor < ct.count && this.eventSample(ct.tick[strip.cursor]!) < this.sinceOrigin) strip.cursor++;
  }

  /**
   * Fill `sounding` with the pitches a melodic track's events hold at the playhead: for each
   * pitch, the index of the note-on that started it, or -1. The strip's cursor must be seeked.
   * A note whose off falls on the playhead's own sample does not count: it has ended.
   */
  private findSounding(strip: Strip, ct: CompiledTrack): void {
    const sounding = this.sounding;
    sounding.fill(-1);
    for (let i = 0; i < strip.cursor; i++) sounding[ct.pitch[i]!] = ct.on[i] === 1 ? i : -1;
    for (let i = strip.cursor; i < ct.count && this.eventSample(ct.tick[i]!) <= this.sinceOrigin; i++) {
      if (ct.on[i] === 0) sounding[ct.pitch[i]!] = -1;
    }
  }

  /**
   * After a play from inside a section: start the melodic notes whose span contains the playhead,
   * so a seek into a held chord sounds its remainder; their offs come at their own times (review
   * finding 11). Drum hits are instants and are not chased.
   */
  private chaseAll(): void {
    const sec = this.sections[this.section];
    if (!sec) return;
    for (let t = 0; t < this.strips.length; t++) {
      const ct = sec.tracks[t];
      const strip = this.strips[t]!;
      if (!ct || ct.drums || strip.cursor === 0) continue;
      this.findSounding(strip, ct);
      for (let p = 0; p < 128; p++) {
        const idx = this.sounding[p]!;
        if (idx < 0) continue;
        strip.inst.noteOn(p, ct.velocity[idx]!);
        strip.held[p] = 1;
        this.queue.addNoteFrom(t, p, ct.velocity, idx, 0);
      }
    }
  }

  /**
   * A track's events changed under the playhead: keep every pitch the sequencer holds that the new
   * events still hold here, and release the others. An edit elsewhere on the track then leaves a
   * sounding note alone, and its new note-off ends it (review finding 8). Notes the new events
   * hold that are not sounding are not started: an edit never retriggers.
   */
  private reconcile(strip: Strip, ct: CompiledTrack | undefined): void {
    if (!ct || ct.drums) {
      strip.releaseHeld();
      return;
    }
    this.findSounding(strip, ct);
    for (let p = 0; p < 128; p++) if (strip.held[p] && this.sounding[p]! < 0) strip.releaseSeq(p);
  }

  private panic(): void {
    this.playing = false;
    this.loopsLeft = 0;
    this.counted = false;
    for (const s of this.strips) {
      s.inst.reset();
      s.forgetHolds();
      s.clearState();
    }
    this.fading = [];
    this.rack.reset();
    this.pump.reset();
    this.kickNext = false;
    this.frameDue = true;
    // Samples of the current block not yet handed out were made before the panic: a caller
    // reading in pieces smaller than a block must hear silence from here (review finding 24).
    this.bus.masterL.fill(0, this.stagePos);
    this.bus.masterR.fill(0, this.stagePos);
  }

  // ---------------------------------------------------------------- song and parameters

  private setSong(song: Song): void {
    const prevSections = this.sections;
    const prevSection = this.section;
    const prevStrips = this.strips;
    this.song = song;

    // Timing. The straight tick under the playhead is where the music is; capture it under the
    // old tempo and swing and set a new origin there under the new ones, playing or stopped, so a
    // swing edit cannot replay a hit and a tempo edit cannot move a stopped playhead (review
    // finding 7). A tempo change alone keeps the swung tick as it is, bit for bit.
    const bpm = Math.min(BPM_MAX, Math.max(BPM_MIN, finiteOr(song.bpm, 120)));
    const swing = songSwing(song);
    const tempoChanged = bpm !== this.bpm;
    const swingChanged = swing !== this.swing;
    if (tempoChanged || swingChanged) {
      const now = this.currentTick();
      this.originTick = swingChanged ? swingTick(unswingTick(now, this.swing), swing) : now;
      this.sinceOrigin = 0;
      this.phase = 0;
      this.bpm = bpm;
      this.spt = this.samplesPerTick(bpm);
      this.swing = swing;
    }

    // Only tracks-in-sections whose musical inputs changed are compiled again (review finding 3).
    this.sections = this.cache.compileSong(song);
    this.sectionStart = [];
    let start = 0;
    for (const sec of this.sections) {
      this.sectionStart.push(start);
      start += sec.lengthTicks;
    }

    // Strips: kept by track id, recreated when the instrument kind or its seed changed (a new
    // song with the same track id must sound as its export does: review finding 5).
    const seed = Math.floor(finiteOr(song.seed, 0));
    const next: Strip[] = [];
    const created = new Set<Strip>();
    const tracks = song.tracks.slice(0, MAX_TRACKS);
    for (const track of tracks) {
      const def: InstrumentDef = this.registry.instruments[track.kind] ?? this.registry.instruments.sub;
      const instSeed = hash3(seed, hashString(track.id), 0);
      let strip = prevStrips.find((s) => s.id === track.id && !next.includes(s));
      if (strip && (strip.def !== def || strip.seed !== instSeed)) {
        this.retire(strip);
        strip = undefined;
      }
      if (!strip) {
        strip = new Strip(track.id, def, def.create(this.sampleRate, instSeed), instSeed);
        strip.inst.setTempo(bpm);
        created.add(strip);
      }
      def.params.forEach((spec, i) => {
        const v = paramValue(spec, track.params);
        if (v !== strip!.applied[i]) {
          strip!.inst.setParam(spec.id, v);
          strip!.applied[i] = v;
        }
      });
      for (const { spec, field } of MIX_FIELDS) {
        const raw = (track.mix as unknown as Record<string, number | boolean | undefined> | undefined)?.[field];
        const value = typeof raw === 'boolean' ? (raw ? 1 : 0) : typeof raw === 'number' ? raw : spec.def;
        strip.setMix(field, clampParam(spec, value));
      }
      next.push(strip);
    }
    for (const s of prevStrips) if (!next.includes(s) && !s.fading) this.retire(s);
    this.fading = this.fading.filter((s) => !s.dead);
    this.strips = next;
    if (tempoChanged) {
      for (const s of next) s.inst.setTempo(bpm);
      this.rack.setTempo(bpm);
    }

    // Effects: the engine's own, then the rack's.
    this.duckRelease = paramValue(RELEASE_SPEC, song.fx);
    this.duckDepth = paramValue(DEPTH_SPEC, song.fx);
    for (const spec of this.rackSpecs.values()) this.setRackParam(spec.id, paramValue(spec, song.fx));

    this.anySolo = next.some((s) => s.solo);
    for (const s of created) s.settle(!s.mute && (!this.anySolo || s.solo), this.duckDepth);
    this.loopSection = this.validSection(this.loopSection);

    // Transport: carry on from the playhead. A track whose events changed is re-seeked and its
    // held notes reconciled pitch by pitch; a new strip or a vanished section starts clean.
    if (this.playing) {
      if (this.sections.length === 0) {
        this.stopTransport();
      } else {
        if (this.section >= this.sections.length) {
          // The section under the playhead is gone: end it now and move on from there.
          this.section = this.sections.length - 1;
          this.originTick = this.sections[this.section]!.lengthTicks;
          this.sinceOrigin = 0;
          this.phase = 0;
        }
        const sec = this.sections[this.section]!;
        const prev = prevSections[prevSection];
        const sameSection = this.section === prevSection;
        next.forEach((strip, i) => {
          const ct = sec.tracks[i];
          if (created.has(strip) || !sameSection) {
            strip.releaseHeld();
            this.seek(strip, ct);
            return;
          }
          const old = prev?.tracks.find((t) => t.trackId === strip.id);
          if (!sameEvents(old, ct)) {
            this.seek(strip, ct);
            this.reconcile(strip, ct);
          }
        });
      }
    }
  }

  private retire(strip: Strip): void {
    strip.fading = true;
    strip.releaseHeld();
    strip.inst.allNotesOff();
    strip.forgetHolds();
    this.fading.push(strip);
  }

  private setRackParam(id: string, value: number): void {
    if (this.rackApplied.get(id) === value) return;
    this.rack.setParam(id, value);
    this.rackApplied.set(id, value);
  }

  private stripIndex(trackId: string): number {
    for (let i = 0; i < this.strips.length; i++) if (this.strips[i]!.id === trackId) return i;
    return -1;
  }

  private setParam(target: string, id: string, value: number): void {
    if (target === 'fx') {
      const own = ENGINE_FX.get(id);
      if (own) {
        const v = clampParam(own, value);
        if (own === RELEASE_SPEC) this.duckRelease = v;
        else this.duckDepth = v;
        return;
      }
      const spec = this.rackSpecs.get(id);
      if (spec) {
        this.setRackParam(id, clampParam(spec, value));
        return;
      }
      // Not an effects id. A track may be called "fx" (review finding 14): its mixer and
      // instrument ids go to it; with no such track the rack gets the id and ignores it if unknown.
      if (this.stripIndex(target) < 0) {
        if (Number.isFinite(value)) this.rack.setParam(id, value);
        return;
      }
    }
    const strip = this.strips[this.stripIndex(target)];
    if (!strip) return;
    const mix = MIX_SPEC.get(id);
    if (mix) {
      strip.setMix(id.slice(4) as keyof TrackMix, clampParam(mix, value));
      this.anySolo = this.strips.some((s) => s.solo);
      return;
    }
    const index = strip.paramIndex.get(id);
    if (index === undefined) return;
    const v = clampParam(strip.def.params[index]!, value);
    strip.inst.setParam(id, v);
    strip.applied[index] = v;
  }

  // ---------------------------------------------------------------- frames

  private postFrame(): void {
    const f = this.frame;
    const sec = this.sections[this.section];
    const length = sec ? sec.lengthTicks : 0;
    let tick = unswingTick(this.currentTick(), this.swing);
    if (tick > length) tick = length;
    if (tick < 0) tick = 0;
    f.playing = this.playing;
    f.section = this.section;
    f.tick = tick;
    f.songTick = (this.sectionStart[this.section] ?? 0) + tick;
    f.trackCount = this.strips.length;
    for (let i = 0; i < this.strips.length; i++) f.peaks[i] = this.strips[i]!.peak;
    f.masterL = this.masterPeakL;
    f.masterR = this.masterPeakR;
    f.reduction = this.rack.gainReduction();
    f.duck = this.pump.env;
    this.queue.pushFrame(f);
    this.resetMeters();
  }

  private resetMeters(): void {
    for (let i = 0; i < this.strips.length; i++) this.strips[i]!.peak = 0;
    this.masterPeakL = 0;
    this.masterPeakR = 0;
    this.sinceFrame = 0;
    this.frameDue = false;
  }
}

/** A new engine at a sample rate, making sound with the instruments and rack of a registry. */
export function createEngine(sampleRate: number, registry: DspRegistry): EngineCore {
  return new Engine(sampleRate, registry);
}
