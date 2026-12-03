// Loom sounds, synthesized: the thud of a treadle, the hiss of the shuttle through the shed and
// its knock as it lands, the clack of the beater. Off until asked for.

/**
 * Ask Safari for the `playback` audio session. Its default for Web Audio is ambient, which the
 * iPhone's Ring/Silent switch mutes, so with the switch on silent the loom made no sound.
 * Playback plays through the switch, as a video does, and pauses other apps' audio while it
 * plays. Only Safari 16.4 and later have `navigator.audioSession`; elsewhere this does nothing.
 * Never throws.
 */
export function preferPlayback(nav: unknown): void {
  try {
    const session = (nav as { audioSession?: { type: string } } | null | undefined)?.audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
  } catch {
    // A browser that refuses the setting keeps its default; the sound still starts.
  }
}

export class Sound {
  ctx: AudioContext | null = null;
  on = false;
  private noise: AudioBuffer | null = null;
  private out: GainNode | null = null;

  toggle(on = !this.on) {
    this.on = on;
    if (on) this.wake();
  }

  /** Browsers only start audio from a gesture: call this from one. */
  wake() {
    if (!this.on) return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      // Before the context exists, so it starts in that session.
      preferPlayback((globalThis as { navigator?: unknown }).navigator);
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.7;
      const comp = this.ctx.createDynamicsCompressor();
      this.out.connect(comp).connect(this.ctx.destination);
      const n = Math.floor(this.ctx.sampleRate * 0.6);
      this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const ch = this.noise.getChannelData(0);
      let s = 12345;
      for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) >>> 0; ch[i] = (s / 4294967296) * 2 - 1; }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private burst(freq: number, q: number, dur: number, gain: number, type: BiquadFilterType = 'bandpass', sweep = 0) {
    const ctx = this.ctx, out = this.out;
    if (!ctx || !out || !this.noise || !this.on) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.3, dur + 0.05);
  }

  private knock(freq: number, dur: number, gain: number) {
    const ctx = this.ctx, out = this.out;
    if (!ctx || !out || !this.on) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.6, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.02);
  }

  cue(c: 'press' | 'throw' | 'catch' | 'beat' | 'release', strength = 1) {
    if (!this.on || !this.ctx) return;
    switch (c) {
      case 'press': this.knock(70, 0.18, 0.35 * Math.min(1.5, strength)); this.burst(300, 1.2, 0.08, 0.12); break;
      case 'throw': this.burst(2600, 0.8, 0.32, 0.06, 'bandpass', 0.5); break;
      case 'catch': this.knock(420, 0.05, 0.18); this.burst(1500, 3, 0.05, 0.12); break;
      case 'beat': this.knock(180, 0.09, 0.5); this.burst(900, 4, 0.07, 0.35); break;
      case 'release': this.knock(95, 0.12, 0.15); break;
    }
  }
}
