import { playObservation } from './foley.js';

// Low Water, an original chamber score in six. Notes are [eighth-note offset,
// MIDI pitch, length in eighth notes]. The first three pitches form the call
// the walker hears again across the bay.
const CALL = [[0, 62, 1.4], [1.5, 69, 0.8], [3, 67, 2.4]];
const shore = [
  CALL, [[1, 64, 2], [4, 62, 1.8]], [[0.5, 59, 2.2], [3, 64, 1], [4.5, 66, 1]],
  [[0, 64, 3.2]], [[1, 62, 2], [3.5, 69, 1.6]], [[0, 67, 2], [3, 64, 2]],
  [[1.5, 59, 1.4], [3.5, 62, 1.6]], []
];
const orchard = [
  [[0, 66, 1.5], [2, 69, 1], [4, 71, 1]], [[0.5, 69, 2], [4, 66, 1.6]],
  [[0, 64, 2], [3, 67, 2]], [[1, 66, 3]], CALL, [[1, 66, 2], [4.5, 64, 1]],
  [[0, 62, 2], [3, 66, 2]], []
];
const slipway = [
  [[0, 55, 2], [3, 62, 2]], [[1, 65, 1], [3, 64, 2]], [[0, 62, 2.4], [4, 57, 1]],
  [[0.5, 60, 3.5]], [[0, 62, 1.4], [1.5, 69, 1], [3, 67, 2]], [[0, 65, 2], [3, 62, 2]],
  [[0, 57, 3], [4, 55, 1.4]], []
];
const school = [
  [[0, 62, 2.7]], [[1.5, 69, 2], [4, 67, 1.5]], [[0, 64, 2.8], [4, 62, 1.5]], [],
  [[0, 59, 2]], [[0, 64, 1], [2, 66, 1.2], [4, 67, 1.7]], [[0, 64, 3.3]], []
];
// The two codas borrow the same bar and settle somewhere different. When
// each one ends, the visitor has silence to read the last field note.
const returnOrchard = [CALL, [[0, 66, 1.8], [2.5, 69, 1], [4, 73, 1.5]],
  [[0, 74, 2], [3, 69, 2]], [[0, 66, 3.8]], [[0, 62, 4.8]]];
const returnSlipway = [CALL, [[0, 65, 2.4], [3, 62, 2]],
  [[0, 60, 1.4], [2, 57, 2.7]], [[0, 55, 3.8]], [[0, 50, 4.8]]];

const MUSIC = {
  quay: { melody: shore, roots: [50,47,43,45,50,48,43,45], pulse: 0.53 },
  orchard: { melody: orchard, roots: [50,47,43,45,50,47,43,45], pulse: 0.48 },
  slipway: { melody: slipway, roots: [43,46,50,48,43,46,45,43], pulse: 0.56 },
  school: { melody: school, roots: [47,43,50,45,47,43,45,50], pulse: 0.58 },
  'return-orchard': { melody: returnOrchard, roots: [50,45,47,43,50], pulse: 0.57, coda: true },
  'return-slipway': { melody: returnSlipway, roots: [43,46,48,43,38], pulse: 0.62, coda: true }
};

const frequency = midi => 440 * 2 ** ((midi - 69) / 12);
const FLOOR = 0.00008;

function wave(ctx, partials) {
  return ctx.createPeriodicWave(new Float32Array(partials.length), Float32Array.from(partials));
}

function noise(ctx) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.65), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  let bits = 40977;
  for (let i = 0; i < samples.length; i++) {
    bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0;
    samples[i] = bits / 2147483648 - 1;
  }
  return buffer;
}

function instrument(ctx) {
  const wood = wave(ctx, [0, 1, 0.36, 0.16, 0.08, 0.04, 0.022]);
  const string = wave(ctx, [0, 1, 0.23, 0.31, 0.08, 0.13, 0.04, 0.045, 0.022]);
  const grain = noise(ctx);
  function tone(bus, midi, when, duration, level, bowed = false) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.setPeriodicWave(bowed ? string : wood);
    const hz = frequency(midi);
    osc.frequency.setValueAtTime(hz * (bowed ? 0.996 : 1.002), when);
    osc.frequency.exponentialRampToValueAtTime(hz, when + (bowed ? 0.16 : 0.034));
    const attack = bowed ? Math.min(0.28, duration * 0.27) : 0.009;
    const end = when + duration;
    gain.gain.setValueAtTime(FLOOR, when);
    gain.gain.exponentialRampToValueAtTime(level, when + attack);
    if (bowed) gain.gain.exponentialRampToValueAtTime(level * 0.76, when + duration * 0.66);
    gain.gain.exponentialRampToValueAtTime(FLOOR, end);
    osc.connect(gain);
    gain.connect(bus);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    osc.start(when);
    osc.stop(end + 0.015);
  }

  function brush(bus, when, duration, pitch, level) {
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = grain;
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(pitch, when);
    filter.frequency.exponentialRampToValueAtTime(pitch * 0.58, when + duration);
    gain.gain.setValueAtTime(FLOOR, when);
    gain.gain.exponentialRampToValueAtTime(level, when + duration * 0.18);
    gain.gain.exponentialRampToValueAtTime(FLOOR, when + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    source.start(when, (when % 0.16));
    source.stop(when + duration + 0.01);
  }
  return { tone, brush, grain };
}

function part(view) {
  if (view.phase === 'ending') return 'return-' + (view.route === 'slipway' ? 'slipway' : 'orchard');
  return Object.hasOwn(MUSIC, view.stop) ? view.stop : 'quay';
}

function barEvents(piece, bar) {
  const index = bar % piece.melody.length;
  const notes = piece.melody[index].map(([beat, midi, length]) => ({
    beat, midi, duration: length * piece.pulse + 0.25, level: 0.25, bowed: false
  }));
  const root = piece.roots[index];
  notes.push({ beat: 0, midi: root, duration: 4.8 * piece.pulse, level: 0.115, bowed: true });
  // On alternate traversals, pass the inner voice up to the tenth.
  const interval = !piece.coda && Math.floor(bar / piece.melody.length) % 2 ? 12 : 7;
  notes.push({ beat: 2.5, midi: root + interval, duration: 2.7 * piece.pulse, level: 0.085, bowed: true });
  return notes.sort((a, b) => a.beat - b.beat);
}

export function createScore() {
  const page = globalThis.document;
  let ctx, master, voices, musicBus, timer;
  let view = { phase: 'cover', route: null, stop: null };
  let requested = false;
  let disposed = false;
  let active = false;
  let generation = 0;
  let bar = 0, cursor = 0, start = 0;
  let events = [];
  let lastWax = -1;
  let closeObservation;

  function endObservation() {
    closeObservation?.();
    closeObservation = undefined;
  }

  // Disconnect the old track synchronously so hidden pages and muted scores
  // cannot emit even already-scheduled notes.
  function stopPlayback() {
    active = false;
    endObservation();
    clearInterval(timer);
    timer = undefined;
    musicBus?.disconnect();
    musicBus = undefined;
    master?.disconnect();
    lastWax = -1;
  }

  function schedule() {
    if (!active || ctx.state !== 'running') return;
    const piece = MUSIC[part(view)];
    const now = ctx.currentTime;
    // A long main-thread stall must not replay a backlog of missed notes.
    if (start + 6 * piece.pulse < now - 0.3) {
      const missed = Math.floor((now - start) / (6 * piece.pulse));
      bar += missed;
      start += missed * 6 * piece.pulse;
      events = [];
      cursor = 0;
    }
    while (true) {
      if (piece.coda && bar >= piece.melody.length) {
        clearInterval(timer);
        timer = undefined;
        return;
      }
      if (!events.length) events = barEvents(piece, bar);
      const note = events[cursor];
      const when = start + note.beat * piece.pulse;
      if (when > now + 0.28) return;
      if (when >= now - 0.07) {
        const level = view.phase === 'rubbing' ? 0.64 : 1;
        voices.tone(musicBus, note.midi, Math.max(now + 0.003, when), note.duration, note.level * level, note.bowed);
      }
      if (++cursor === events.length) {
        cursor = 0;
        events = [];
        bar++;
        start += 6 * piece.pulse;
      }
    }
  }

  function beginPiece() {
    if (musicBus) {
      // Let the previous bow release without allowing a scheduled phrase
      // to spill into the next location. The silent bus is then collected.
      musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    }
    clearInterval(timer);
    musicBus = ctx.createGain();
    musicBus.connect(master);
    bar = 0; cursor = 0; events = [];
    start = ctx.currentTime + 0.045;
    timer = setInterval(schedule, 100);
    schedule();
  }

  async function startAudio() {
    if (!requested || disposed || page?.hidden) return false;
    if (active && ctx?.state === 'running') return true;
    const token = ++generation;
    try {
      if (!ctx) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Audio) return false;
        try { if (globalThis.navigator?.audioSession) navigator.audioSession.type = 'playback'; } catch { /* Optional on Safari. */ }
        ctx = new Audio();
        voices = instrument(ctx);
      }
      // Always queue resume. A just-issued suspend may still be pending even
      // when state reads "running" during a quick off/on gesture.
      await ctx.resume();
      if (token !== generation || !requested || disposed || page?.hidden || ctx.state !== 'running') return false;
      stopPlayback();
      // The former graph may contain future cues when context time froze.
      // Give this activation a fresh output bus so none can return on unmute.
      master = ctx.createGain();
      master.gain.value = 0.58;
      master.connect(ctx.destination);
      active = true;
      beginPiece();
      return true;
    } catch {
      if (token === generation) stopPlayback();
      return false;
    }
  }

  function hush() {
    generation++;
    stopPlayback();
    if (ctx && ctx.state !== 'closed') void ctx.suspend().catch(() => {});
  }
  function visibility() {
    if (page.hidden) hush();
    else if (requested) void startAudio();
  }
  page?.addEventListener('visibilitychange', visibility);

  return {
    enable() { requested = true; return startAudio(); },
    disable() { requested = false; hush(); },
    setScene(next) {
      const previous = part(view);
      if (next.phase !== view.phase || next.stop !== view.stop || next.route !== view.route) endObservation();
      view = { phase: next.phase, stop: next.stop, route: next.route };
      if (active && previous !== part(view)) beginPiece();
    },
    observe(stop, index) {
      endObservation();
      if (active && !page?.hidden && ctx.state === 'running') {
        closeObservation = playObservation(ctx, master, voices.grain, stop, index);
      }
    },
    endObservation,
    cue(name) {
      if (!active || page?.hidden || ctx.state !== 'running') return;
      const t = ctx.currentTime + 0.008;
      switch (name) {
        case 'page': voices.brush(master, t, 0.26, 2550, 0.21); break;
        case 'wax':
          if (t - lastWax < 0.105) break;
          lastWax = t;
          voices.brush(master, t, 0.11, 1260 + 130 * Math.sin(t * 7), 0.31);
          break;
        case 'impression':
          voices.brush(master, t, 0.17, 810, 0.31);
          voices.tone(master, 74, t + 0.10, 0.68, 0.14);
          break;
        case 'fork':
          voices.tone(master, 62, t, 0.5, 0.16);
          voices.tone(master, 69, t + 0.18, 0.72, 0.13);
          break;
        case 'home':
          voices.brush(master, t, 0.35, 1170, 0.14);
          break;
      }
    },
    destroy() {
      requested = false;
      disposed = true;
      generation++;
      stopPlayback();
      page?.removeEventListener('visibilitychange', visibility);
      if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
    }
  };
}
