import {channelWeights, renderVoices} from './signal.js';

let silenceOtherPanel = null;

/** @param {HTMLElement} container @param {import('../types.js').Slip} slip */
export function mountListening(container, slip) {
  const panel = document.createElement('details');
  panel.className = 'nc-listen';
  panel.innerHTML = `<summary>Listen to the traces</summary>
    <div class="nc-listen-body">
      <p>Synthesized tones map strip amplitude to loudness. Channel A plays the lower tone, B the higher. Both follow the recorded timing.</p>
      <div class="nc-listen-controls">
        <label>Channels <select><option value="both">Both channels</option><option value="a"></option><option value="b"></option></select></label>
        <button type="button">Play tones</button>
      </div>
      <div class="nc-listen-transport">
        <progress aria-label="Elapsed recording time" value="0"></progress>
        <span class="nc-listen-time" aria-hidden="true"></span>
      </div>
      <div class="nc-listen-status" role="status" aria-live="polite"></div>
    </div>`;
  container.replaceChildren(panel);
  const seconds = (time) => (time / 1000).toFixed(2) + ' s';
  const select = panel.querySelector('select');
  const play = panel.querySelector('button');
  const progress = panel.querySelector('progress');
  const time = panel.querySelector('.nc-listen-time');
  const status = panel.querySelector('.nc-listen-status');
  select.options[1].textContent = 'A · ' + slip.channels[0].label;
  select.options[2].textContent = 'B · ' + slip.channels[1].label;
  progress.max = slip.durationMs;
  const listeners = new AbortController();
  const options = {signal:listeners.signal};
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let session = null;

  function position(ms) {
    progress.value = ms;
    progress.setAttribute('aria-valuetext', seconds(ms) + ' of ' + seconds(slip.durationMs));
    time.textContent = seconds(ms) + ' / ' + seconds(slip.durationMs);
  }
  function stop(message = 'Stopped.', ms = 0) {
    const old = session;
    session = null;
    if (silenceOtherPanel === stop) silenceOtherPanel = null;
    if (old) {
      clearTimeout(old.deadline);
      cancelAnimationFrame(old.frame);
      if (old.source) {
        old.source.onended = null;
        old.source.stop();
        old.source.disconnect();
      }
      old.split?.disconnect();
      old.gains?.forEach(gain => gain.disconnect());
      if (old.context.state !== 'closed') old.context.close().catch(() => {});
    }
    play.textContent = 'Play tones';
    status.textContent = message;
    position(ms);
  }
  function setChannels() {
    if (!session?.gains) return;
    const weights = channelWeights(select.value);
    const now = session.context.currentTime;
    session.gains.forEach((gain, i) => {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(weights[i], now, .004);
    });
  }
  async function start() {
    if (session) { stop(); return; }
    silenceOtherPanel?.();
    let context;
    try {
      context = new AudioContext();
    } catch {
      stop('Audio is unavailable here. The same samples are in the strip recorder.');
      return;
    }
    const current = {context, source:null, split:null, gains:null, frame:0, deadline:0};
    session = current;
    silenceOtherPanel = stop;
    status.textContent = 'Starting playback…';
    play.textContent = 'Stop playback';
    position(0);
    const blocked = 'Playback could not start. Try Play tones again or inspect the strip recorder.';
    current.deadline = window.setTimeout(() => { if (session === current) stop(blocked); }, 2500);
    try {
      if (context.state !== 'running') await context.resume();
      if (session !== current) return;
      if (context.state !== 'running') { stop(blocked); return; }
      clearTimeout(current.deadline);
      const voices = renderVoices(slip, context.sampleRate);
      const buffer = context.createBuffer(2, voices[0].length, context.sampleRate);
      voices.forEach((voice,i) => buffer.copyToChannel(voice,i));
      const source = context.createBufferSource();
      source.buffer = buffer;
      const split = context.createChannelSplitter(2);
      source.connect(split);
      const weights = channelWeights(select.value);
      const gains = weights.map((weight, i) => {
        const gain = context.createGain();
        gain.gain.value = weight;
        split.connect(gain, i);
        gain.connect(context.destination);
        return gain;
      });
      current.split = split;
      current.gains = gains;
      source.onended = () => { if (session === current) stop('Playback complete.', slip.durationMs); };
      const startedAt = context.currentTime;
      source.start(startedAt);
      current.source = source;
      status.textContent = 'Playing the strip.';
      function tick() {
        if (session !== current) return;
        if (context.state !== 'running') { stop('The browser paused playback. Select Play tones to start again.'); return; }
        if (!reduced.matches) position(Math.min(slip.durationMs,(context.currentTime - startedAt) * 1000));
        current.frame = requestAnimationFrame(tick);
      }
      tick();
    } catch {
      if (session === current) stop(blocked);
    }
  }
  play.addEventListener('click', start, options);
  select.addEventListener('change', setChannels, options);
  const conceal = () => {
    if (!session) return;
    const modal = document.querySelector('dialog:modal');
    const ownDialog = panel.closest('dialog');
    if (document.hidden || !panel.open || (ownDialog && !ownDialog.open) || (modal && !modal.contains(panel))) stop();
  };
  document.addEventListener('visibilitychange', conceal, options);
  document.addEventListener('toggle', conceal, {...options,capture:true});
  window.addEventListener('pagehide', () => { if (session) stop(); }, options);
  position(0);
  if (typeof AudioContext !== 'function') {
    play.disabled = true;
    select.disabled = true;
    status.textContent = 'Audio is unavailable here. The same samples are in the strip recorder.';
  }
  return () => {
    listeners.abort();
    if (session) stop();
  };
}
