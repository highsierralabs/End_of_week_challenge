import {captureTime} from './signal.js';
import {startVoices} from './voice-output.js';

let pauseOther = null;
const icons = {
  play:'<path d="m8 5 10 7-10 7z" fill="currentColor"/>',
  pause:'<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/>',
  restart:'<path d="M5 5v14m2-7 11-7v14z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">'+icons[name]+'</svg>';

/** @param {HTMLElement} container @param {import('../types.js').Slip} slip
 * @param {ReturnType<typeof import('../recorder.js').mountRecorder>} recorder */
export function mountListening(container, slip, recorder) {
  const root = document.createElement('div');
  root.className = 'nc-replay';
  root.innerHTML = `<div class="nc-replay-controls" role="group" aria-label="Capture replay">
    <button class="nc-replay-play" type="button"></button>
    <button class="nc-replay-restart" type="button" title="Restart capture" aria-label="Restart capture">${icon('restart')}</button>
    <button class="nc-replay-interval" type="button" title="Play the measured interval from its earlier endpoint" hidden>Replay interval</button>
    <label><span>Speed</span><select class="nc-replay-speed" aria-label="Replay speed"><option value="1">1×</option><option value=".25">¼×</option></select></label>
    <label><span>Sound</span><select class="nc-replay-sound" aria-label="Replay sound"><option value="silent">Silent</option><option value="both">A + B</option><option value="a">A only</option><option value="b">B only</option></select></label>
  </div>
  <p class="nc-replay-mapping" hidden>Strip amplitude controls tone loudness. A plays the lower pitch, B the higher.</p>
  <div class="nc-replay-status" role="status"></div>`;
  container.replaceChildren(root);
  const play = root.querySelector('.nc-replay-play');
  const restart = root.querySelector('.nc-replay-restart');
  const interval=/** @type {HTMLButtonElement} */(root.querySelector('.nc-replay-interval'));
  const speed = /** @type {HTMLSelectElement} */ (root.querySelector('.nc-replay-speed'));
  const sound = /** @type {HTMLSelectElement} */ (root.querySelector('.nc-replay-sound'));
  const mapping = /** @type {HTMLElement} */ (root.querySelector('.nc-replay-mapping'));
  const status = root.querySelector('.nc-replay-status');
  const listeners = new AbortController();
  const options = {signal:listeners.signal};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let playing = false, played = false, frame = 0;
  let rate = 1, offset = 0, epoch = 0, lastDraw = 0;
  let audio = null;
  // A backwards measurement finishes on its pin. Retain the explicitly
  // requested pair for repeat until the clerk edits it or starts a full run.
  let frozen=null,intervalRun=false;

  function endTime() {return intervalRun?frozen.endMs:slip.durationMs;}
  function drawInterval() {
    const hide=!frozen && !recorder.measuredInterval();
    if(interval.hidden!==hide) interval.hidden=hide;
  }
  function rangeText() {
    return Number(frozen.startMs.toFixed(3))+'–'+Number(frozen.endMs.toFixed(3))+' ms';
  }
  function show(at) {recorder.showTime(at);drawInterval();}

  function timeMs() {
    if (!playing) return offset;
    if (audio?.output) return audio.output.timeMs();
    if (audio?.hold) return offset;
    return captureTime(offset,epoch,performance.now(),rate,endTime());
  }
  function closeAudio() {
    const old = audio;
    audio = null;
    if (!old) return;
    clearTimeout(old.deadline);
    old.output?.disconnect();
    if (old.context.state !== 'closed') old.context.close().catch(()=>{});
  }
  function visualClock(at) {
    offset = at;
    epoch = performance.now();
    closeAudio();
  }
  function drawButton() {
    const word = playing ? 'Pause' : intervalRun ? 'Resume' : offset >= slip.durationMs ? 'Replay' : played && offset > 0 ? 'Resume' : 'Play';
    play.innerHTML = icon(playing?'pause':'play')+'<span>'+word+'</span>';
    play.setAttribute('aria-label', word+(intervalRun?' interval':' capture'));
    recorder.setPlaying(playing);
  }
  function pause(at=timeMs(), message='') {
    playing=false;
    cancelAnimationFrame(frame);
    visualClock(at);
    if(pauseOther===pause) pauseOther=null;
    show(offset);
    drawButton();
    status.textContent=message || (intervalRun?'Interval paused · '+rangeText()+'.':'');
  }
  function fallback(request) {
    if (audio !== request) return;
    visualClock(timeMs());
    sound.value='silent';
    mapping.hidden=true;
    status.textContent='Sound is unavailable. The strip continues silently.';
  }
  async function useSound(heldStart=null) {
    visualClock(heldStart??timeMs());
    if (!playing || sound.value==='silent' || offset>=endTime()) return;
    let request;
    try {
      const context = new AudioContext();
      // A short interval can finish while the device wakes. Keep its first
      // sample until the graph starts or the bounded silent fallback takes over.
      request={context,output:null,deadline:0,hold:intervalRun};
      audio=request;
      request.deadline=window.setTimeout(()=>fallback(request),1200);
      if(context.state!=='running') await context.resume();
      if(audio!==request) return;
      if(context.state!=='running') {fallback(request);return;}
      clearTimeout(request.deadline);
      const segment=intervalRun?{startMs:offset,endMs:endTime()}:null;
      request.output=startVoices(context,slip,rate,sound.value,timeMs,segment);
    } catch {
      if(request) fallback(request);
      else {
        sound.value='silent';
        mapping.hidden=true;
        status.textContent='Sound is unavailable. The strip continues silently.';
      }
    }
  }
  function tick() {
    if (!playing) return;
    if(audio?.output && audio.context.state!=='running') fallback(audio);
    const now=performance.now(), at=timeMs();
    if(at>=endTime()) {
      const pending=audio&&!audio.output;
      if(pending) {sound.value='silent';mapping.hidden=true;}
      const end=endTime();
      const message=intervalRun?'Interval complete · '+rangeText()+'.':'Capture complete.';
      intervalRun=false;
      pause(end,message+(pending?' Sound could not start.':''));
      return;
    }
    if(!reduced.matches || now-lastDraw>=250) {
      show(at);
      lastDraw=now;
    }
    frame=requestAnimationFrame(tick);
  }
  function start(at,segment=null) {
    if (playing) pause(at);
    pauseOther?.();
    frozen=segment;
    intervalRun=Boolean(segment);
    playing=played=true;
    pauseOther=pause;
    visualClock(at);
    show(at);
    drawButton();
    status.textContent=intervalRun?'Playing interval · '+rangeText()+'.':'';
    lastDraw=0;
    useSound(intervalRun?at:null);
    tick();
  }
  play.addEventListener('click',()=>{
    if(playing) pause();
    else if(intervalRun) start(offset>=frozen.endMs?frozen.startMs:offset,frozen);
    else start(offset>=slip.durationMs?0:offset);
  },options);
  interval.addEventListener('click',()=>{
    const segment=frozen??recorder.measuredInterval();
    if(segment) start(segment.startMs,segment);
  },options);
  restart.addEventListener('click',()=>start(0),options);
  speed.addEventListener('change',()=>{
    const here=timeMs();
    visualClock(here);
    rate=Number(speed.value);
    if(playing) useSound(intervalRun?here:null);
  },options);
  sound.addEventListener('change',()=>{
    mapping.hidden=sound.value==='silent';
    status.textContent='';
    if(!playing) return;
    if(sound.value!=='silent' && audio?.output) audio.output.mix(sound.value);
    else useSound();
  },options);
  const unsubscribe=recorder.onInspect((at,kind)=>{
    const wasInterval=intervalRun;
    if(frozen) status.textContent='';
    frozen=null;
    intervalRun=false;
    if(kind==='pin' && !wasInterval) {drawInterval();return;}
    played=true;
    pause(at);
  });
  const conceal=()=>{
    if(!playing) return;
    const modal=document.querySelector('dialog:modal'), owner=root.closest('dialog');
    if(document.hidden || (owner && !owner.open) || (modal && !modal.contains(root))) pause();
  };
  document.addEventListener('visibilitychange',conceal,options);
  document.addEventListener('toggle',conceal,{...options,capture:true});
  window.addEventListener('pagehide',()=>{if(playing) pause();},options);
  drawButton();
  return ()=>{
    listeners.abort();
    unsubscribe();
    if(playing) pause();
  };
}
