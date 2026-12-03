// Four original, synthesized stems. The clock schedules short notes ahead of the paint loop.
export class Sound {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.playing = false;
    this.step = 0;
    this.next = 0;
    this.sector = -1;
  }
  async unlock() {
    if (!this.enabled) return;
    try {
      if (!this.ctx) {
        if (navigator.audioSession) navigator.audioSession.type = 'playback';
        const Audio = window.AudioContext || window.webkitAudioContext;
        this.ctx = new Audio();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.42;
        const limiter = this.ctx.createDynamicsCompressor();
        limiter.threshold.value = -14;
        this.master.connect(limiter);
        limiter.connect(this.ctx.destination);
        this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.2, this.ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state !== 'running') await this.ctx.resume();
    } catch {
      /* Flight remains available on a device with no audio output. */
    }
  }
  setEnabled(value) {
    this.enabled = value;
    if (this.ctx && this.master)
      this.master.gain.setTargetAtTime(value ? 0.42 : 0, this.ctx.currentTime, 0.012);
    if (value) void this.unlock();
  }
  tone(freq, start, duration, type = 'triangle', gain = 0.18, endFreq = 0) {
    const c = this.ctx,
      osc = c.createOscillator(),
      amp = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + duration);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.009);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.onended = () => {
      osc.disconnect();
      amp.disconnect();
    };
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }
  hat(at, bright = false) {
    const c = this.ctx,
      src = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      amp = c.createGain();
    src.buffer = this.noise;
    filter.type = 'highpass';
    filter.frequency.value = bright ? 1800 : 6800;
    amp.gain.setValueAtTime(bright ? 0.21 : 0.09, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + (bright ? 0.14 : 0.05));
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      amp.disconnect();
    };
    src.start(at);
  }
  run(active, sector, layers, bpm) {
    if (!active || !this.enabled || this.ctx?.state !== 'running') {
      this.playing = false;
      return;
    }
    const now = this.ctx.currentTime;
    if (!this.playing || this.sector !== sector) {
      this.playing = true;
      this.next = now + 0.035;
      this.step = 0;
      this.sector = sector;
    }
    const eighth = 30 / bpm;
    if (this.next < now - 0.1) this.next = now + 0.02;
    while (this.next < now + 0.12) {
      const s = this.step,
        pos = s % 8,
        root = [41, 44, 39, 46][Math.floor(s / 16) % 4] + [0, 2, 5][sector];
      const hz = (m) => 440 * 2 ** ((m - 69) / 12),
        at = this.next;
      if ([0, 2, 3, 4, 6].includes(pos))
        this.tone(hz(root + (pos === 3 ? 12 : 0)), at, eighth * 0.85, 'triangle', 0.35);
      if (layers >= 2) {
        if (pos % 2 === 0) this.tone(130, at, 0.15, 'sine', 0.56, 39);
        if (pos === 2 || pos === 6) this.hat(at, true);
        if (pos % 2 === 1) this.hat(at);
      }
      if (layers >= 3 && s % 8 === 0)
        for (const iv of [12, 15, 19]) this.tone(hz(root + iv), at, eighth * 6, 'sawtooth', 0.041);
      if (layers >= 4 && ![3, 7].includes(pos)) {
        const n = [24, 31, 27, 0, 22, 27, 31, 0][pos];
        this.tone(hz(root + n), at, eighth * 1.3, 'square', 0.065);
        this.tone(hz(root + n), at + eighth * 0.76, eighth, 'triangle', 0.045);
      }
      this.step++;
      this.next += eighth;
    }
  }
  fx(type) {
    if (!this.enabled || this.ctx?.state !== 'running') return;
    const t = this.ctx.currentTime + 0.004;
    if (type === 'fire') this.tone(840, t, 0.07, 'sawtooth', 0.085, 160);
    if (type === 'link') this.tone(670, t, 0.14, 'sine', 0.23, 1240);
    if (['snap', 'hit', 'shatter', 'panel'].includes(type))
      this.tone(type === 'hit' ? 155 : 270, t, 0.23, 'sawtooth', 0.21, 36);
    if (['bank', 'clear', 'win'].includes(type))
      for (const [i, f] of [392, 494, 587, 784].entries())
        this.tone(f, t + i * 0.075, 0.21, 'triangle', 0.22);
  }
}
