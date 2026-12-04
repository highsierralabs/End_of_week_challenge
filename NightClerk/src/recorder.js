import {sampleLink} from './samples/csv.js';
import {displayLevel,peakLevel} from './samples/levels.js';
import {mountAlignment} from './alignment/alignment.js';
import {mountThreshold} from './threshold/threshold.js';
import {identify} from './roster/identity.js';
/** @typedef {import('./types.js').Slip} Slip */
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Linear interpolation matches the straight path between adjacent recorded samples. */
export function amplitudeAt(samples, fraction) {
  if (samples.length === 0) return 0;
  const position = clamp(fraction, 0, 1) * (samples.length - 1);
  // Division by the native interval count can round back just beside an integer.
  const nearest = Math.round(position);
  if (samples.length>1 && fraction===nearest/(samples.length-1)) return samples[nearest];
  const left = Math.floor(position);
  const right = Math.min(left + 1, samples.length - 1);
  return samples[left] + (samples[right] - samples[left]) * (position - left);
}

export function timeWindow(zoom, center) {
  const width = 1 / Math.max(1, zoom);
  const start = clamp(center - width / 2, 0, 1 - width);
  return {start, end: start + width};
}

export function peakOf(samples) {
  let peak = 0;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i] > samples[peak]) peak = i;
  }
  return {value: samples[peak] ?? 0, fraction: peak / Math.max(1, samples.length - 1)};
}

/** Return only visible samples, plus both interpolated edges of the viewport. */
export function tracePath(samples, view) {
  if (!samples.length || view.end <= view.start) return '';
  const n = samples.length - 1;
  const xy = (fraction, value) => {
    const x = (fraction - view.start) / (view.end - view.start) * 1000;
    return x.toFixed(3) + ',' + ((1 - value) * 100).toFixed(3);
  };
  const points = ['M' + xy(view.start, amplitudeAt(samples, view.start))];
  for (let i = Math.floor(view.start * n) + 1; i < view.end * n; i++) {
    points.push('L' + xy(i / n, samples[i]));
  }
  points.push('L' + xy(view.end, amplitudeAt(samples, view.end)));
  return points.join(' ');
}

function formatTime(ms, resolution) {
  const decimals = clamp(Math.ceil(-Math.log10(Math.max(resolution, 0.00001))) + 1, 0, 5);
  return Number(ms.toFixed(decimals)).toString();
}

/** A pin stays attached to its sample when zoom changes or the cursor pans to a different window. */
export function referenceInterval(pin, cursor, maximum, durationMs, view) {
  const fraction = pin / maximum;
  return {
    timeMs: fraction * durationMs,
    deltaMs: (cursor - pin) * durationMs / maximum,
    location: fraction < view.start ? 'before window' : fraction > view.end ? 'after window' : 'in window',
    across: (fraction - view.start) / (view.end - view.start)
  };
}

/** Use native steps before rounding either printed millisecond label. */
export function measuredInterval(pin,cursor,maximum,durationMs) {
  if(pin===null || pin===cursor || durationMs<=0) return null;
  return {startMs:Math.min(pin,cursor)/maximum*durationMs,endMs:Math.max(pin,cursor)/maximum*durationMs};
}

const channelMarkup = index => `
  <div class="nc-rec-channel nc-rec-ch${index}">
    <div class="nc-rec-lanehead">
      <span class="nc-rec-channel-id">CH ${index ? 'B' : 'A'}</span>
      <span class="nc-rec-channel-name"></span>
    </div>
    <div class="nc-rec-lane">
      <div class="nc-rec-scale" aria-hidden="true"><span>1.0</span><span>.5</span><span>0</span></div>
      <div class="nc-rec-tracebox">
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path class="nc-rec-ink"></path>
        </svg>
        <div class="nc-rec-pinmark" aria-hidden="true" hidden></div>
        <div class="nc-rec-crosshair" aria-hidden="true"><i></i></div>
      </div>
    </div>
  </div>`;

/** Only the fields printed on the figure cross the download boundary. */
export function figureSnapshot(slip,nightCode,view,cursor,maximum,pin,overlaid,threshold,paper) {
  const fraction=cursor/maximum;
  return {
    title:slip.title,stationTime:slip.time,nightCode,edition:identify(nightCode)?.edition,
    durationMs:slip.durationMs,view:{...view},cursor:fraction,overlaid,threshold,
    pin:pin===null?null:referenceInterval(pin,cursor,maximum,slip.durationMs,view),
    channels:slip.channels.map(({label,samples})=>({label,path:tracePath(samples,view),reading:amplitudeAt(samples,fraction)})),
    paper:paper?{name:paper.name,note:paper.note,marks:paper.marks.map(({kind,lo,hi,label})=>({kind,lo,hi,label}))}:null
  };
}

/** @param {HTMLElement} container @param {Slip} slip @param {string} [nightCode] @param {Function} [saveFigure] */
export function mountRecorder(container, slip, nightCode='',saveFigure) {
  const root = document.createElement('section');
  root.className = 'nc-rec';
  root.setAttribute('aria-label', 'Strip recorder');
  root.innerHTML = `
    <div class="nc-rec-toolbar">
      <h3><svg viewBox="0 0 24 20" aria-hidden="true"><path d="M1 11h5l3-7 4 13 3-8 2 2h5"/></svg>Strip recorder</h3>
      <div class="nc-rec-zoom" role="group" aria-label="Time magnification">
        ${[1, 2, 4].map(factor => `<button type="button" data-factor="${factor}" aria-label="Zoom ${factor} times" aria-pressed="${factor === 1}">${factor}×</button>`).join('')}
      </div>
    </div>
    <div class="nc-rec-glass">
      <div class="nc-rec-plot" role="slider" tabindex="0" aria-label="Inspect recording time" aria-orientation="horizontal" aria-valuemin="0">
        ${channelMarkup(0)}${channelMarkup(1)}
        <div class="nc-rec-time-ticks" aria-hidden="true">${Array.from({length:5}, () => '<span></span>').join('')}</div>
      </div>
      <div class="nc-rec-readout">
        <span class="nc-rec-time"><span class="nc-rec-hair-icon" aria-hidden="true"></span><span class="nc-rec-clock"></span></span>
        <span class="nc-rec-reading nc-rec-ch0"><b>A</b> <span></span></span>
        <span class="nc-rec-reading nc-rec-ch1"><b>B</b> <span></span></span>
      </div>
      <div class="nc-rec-pin-readout" hidden><span class="nc-rec-ref-time"></span><span class="nc-rec-interval"></span></div>
    </div>
    <div class="nc-rec-transport"></div>
    <details class="nc-rec-compare"><summary>Compare traces</summary>
      <p>Overlay both channels on one scale. Pin a time, then move the cursor to measure the interval.</p>
      <div class="nc-rec-actions">
        <button type="button" class="nc-rec-overlay" aria-pressed="false">Overlay traces</button>
        <button type="button" class="nc-rec-set-pin">Pin cursor</button>
        <button type="button" class="nc-rec-to-pin" hidden>Go to pin</button>
        <button type="button" class="nc-rec-clear-pin" hidden>Clear pin</button>
        ${saveFigure?'<button type="button" class="nc-rec-save">Save figure (PNG)</button>':''}
      </div>
      <span class="nc-rec-save-status" role="status"></span>
    </details>
    <details class="nc-rec-description"><summary>Read traces as text</summary><p></p><ul></ul></details>`;
  container.replaceChildren(root);
  const plot = /** @type {HTMLElement} */ (root.querySelector('.nc-rec-plot'));
  const lanes = [...root.querySelectorAll('.nc-rec-channel')];
  const plots = [...root.querySelectorAll('.nc-rec-tracebox')];
  const ticks = [...root.querySelectorAll('.nc-rec-time-ticks span')];
  const outputs = [...root.querySelectorAll('.nc-rec-reading span')];
  const clock = root.querySelector('.nc-rec-clock');
  const factors = [...root.querySelector('.nc-rec-zoom').querySelectorAll('button')];
  const overlay = root.querySelector('.nc-rec-overlay');
  const setPin = root.querySelector('.nc-rec-set-pin');
  const goToPin = /** @type {HTMLButtonElement} */ (root.querySelector('.nc-rec-to-pin'));
  const clearPin = /** @type {HTMLButtonElement} */ (root.querySelector('.nc-rec-clear-pin'));
  const pinReadout = /** @type {HTMLElement} */ (root.querySelector('.nc-rec-pin-readout'));
  const pinTime = pinReadout.querySelector('.nc-rec-ref-time');
  const interval = pinReadout.querySelector('.nc-rec-interval');
  const pinMarks = [...root.querySelectorAll('.nc-rec-pinmark')].map(mark => /** @type {HTMLElement} */ (mark));
  const maximum = Math.max(1, ...slip.channels.map(channel => channel.samples.length - 1));
  const dt = slip.durationMs / maximum;
  const peaks = slip.channels.map(channel => peakOf(channel.samples));
  let alignment;
  let cursor = Math.round(peaks[peaks[0].value >= peaks[1].value ? 0 : 1].fraction * maximum);
  let zoom = 1;
  let view = timeWindow(zoom, cursor / maximum);
  let pin = null;
  let inspected = null;
  plot.setAttribute('aria-valuemax', String(maximum));
  root.querySelector('.nc-rec-description p').textContent = slip.traceNote;
  const list = root.querySelector('.nc-rec-description ul');
  const description=/** @type {HTMLDetailsElement} */ (root.querySelector('.nc-rec-description'));
  description.addEventListener('toggle',()=>{
    if(description.open && !description.querySelector('a[download]')) {
      description.insertAdjacentHTML('beforeend',sampleLink(slip,nightCode));
    }
  });
  slip.channels.forEach((channel, i) => {
    lanes[i].querySelector('.nc-rec-channel-name').textContent = channel.label;
    const item = document.createElement('li');
    item.textContent = channel.label + ' reached ' + peakLevel(peaks[i].value) + ' at ' +
      formatTime(peaks[i].fraction * slip.durationMs, dt) + ' ms (relative amplitude, 0–1).';
    list.append(item);
  });

  function drawWindow() {
    alignment?.setView(view);
    lanes.forEach((lane, i) => lane.querySelector('path').setAttribute('d', tracePath(slip.channels[i].samples, view)));
    ticks.forEach((tick, i) => {
      const fraction = view.start + (view.end - view.start) * i / 4;
      tick.textContent = formatTime(fraction * slip.durationMs, (view.end - view.start) * slip.durationMs / 4)
        + (i === 4 ? ' ms' : '');
    });
  }

  function drawPin() {
    if (pin === null) return '';
    const measure = referenceInterval(pin, cursor, maximum, slip.durationMs, view);
    const visible = measure.location === 'in window';
    for (const marker of pinMarks) {
      marker.hidden = !visible;
      if (visible) marker.style.left = (measure.across * 100) + '%';
    }
    const pinMs = formatTime(measure.timeMs, dt) + ' ms';
    const absolute = formatTime(Math.abs(measure.deltaMs), dt) + ' ms';
    const direction = measure.deltaMs < 0 ? 'before' : 'after';
    pinTime.textContent = 'Pin ' + pinMs + (visible ? '' : ' · ' + measure.location);
    interval.textContent = 'Interval ' + (measure.deltaMs < 0 ? '−' : measure.deltaMs > 0 ? '+' : '') + absolute;
    return measure.deltaMs === 0 ? ', at the pin' : ', ' + absolute + ' ' + direction + ' pin';
  }

  function drawCursor() {
    const fraction = cursor / maximum;
    plot.style.setProperty('--rec-across', ((fraction - view.start) / (view.end - view.start) * 100) + '%');
    const time = formatTime(fraction * slip.durationMs, dt) + ' ms';
    const readings = slip.channels.map((channel, i) => {
      const value = amplitudeAt(channel.samples, fraction);
      const rect = /** @type {HTMLElement} */ (plots[i].querySelector('.nc-rec-crosshair'));
      rect.style.left = ((fraction - view.start) / (view.end - view.start) * 100) + '%';
      rect.style.setProperty('--peak-y', ((1 - value) * 100) + '%');
      outputs[i].textContent = displayLevel(value);
      return channel.label + ' ' + displayLevel(value,'about ');
    });
    clock.textContent = time;
    plot.setAttribute('aria-valuenow', String(cursor));
    const measurement = time + ', ' + readings.join(', ') + drawPin();
    plot.setAttribute('aria-valuetext', measurement);
    // Some range accessibility trees expose only the numeric step as the value.
    plot.setAttribute('aria-description', measurement);
  }

  function moveCursor(next) {
    cursor = clamp(Math.round(next), 0, maximum);
    const fraction = cursor / maximum;
    if (fraction < view.start || fraction > view.end) {
      view = timeWindow(zoom, fraction);
      drawWindow();
    }
    drawCursor();
  }

  function manualCursor(next) {
    moveCursor(next);
    inspected?.(cursor / maximum * slip.durationMs);
  }

  const visibleLevel=mountThreshold(root.querySelector('.nc-rec-compare'),slip,plots,ms=>{
    manualCursor(slip.durationMs ? ms/slip.durationMs*maximum : 0);
    plot.focus();
  });
  const save=/** @type {HTMLButtonElement} */(root.querySelector('.nc-rec-save'));
  save?.addEventListener('click',async()=>{
    if(save.getAttribute('aria-disabled')==='true') return;
    const status=root.querySelector('.nc-rec-save-status');
    const current=()=>root.isConnected && (root.closest('dialog')?.open ?? true);
    save.setAttribute('aria-disabled','true');
    status.textContent='Preparing PNG…';
    try {
      const snapshot=figureSnapshot(slip,nightCode,view,cursor,maximum,pin,plot.classList.contains('nc-rec-overlaid'),
        visibleLevel(),alignment?.selectedPaper());
      await saveFigure(snapshot,current);
      if(current()) status.textContent='PNG download requested.';
    } catch {
      if(current()) status.textContent='Could not prepare the PNG. Try saving again.';
    } finally {save.removeAttribute('aria-disabled');}
  });

  for (const button of factors) {
    button.addEventListener('click', () => {
      zoom = Number(button.dataset.factor);
      factors.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
      view = timeWindow(zoom, cursor / maximum);
      drawWindow();
      drawCursor();
    });
  }
  overlay.addEventListener('click', () => {
    const enabled = plot.classList.toggle('nc-rec-overlaid');
    overlay.setAttribute('aria-pressed', String(enabled));
  });
  setPin.addEventListener('click', () => {
    pin = cursor;
    pinReadout.hidden = goToPin.hidden = clearPin.hidden = false;
    setPin.textContent = 'Move pin here';
    drawCursor();
    inspected?.(cursor/maximum*slip.durationMs,'pin');
    plot.focus();
  });
  goToPin.addEventListener('click', () => {
    if (pin !== null) manualCursor(pin);
    plot.focus();
  });
  clearPin.addEventListener('click', () => {
    pin = null;
    pinReadout.hidden = goToPin.hidden = clearPin.hidden = true;
    for (const marker of pinMarks) marker.hidden = true;
    setPin.textContent = 'Pin cursor';
    drawCursor();
    inspected?.(cursor/maximum*slip.durationMs,'pin');
    plot.focus();
  });
  plot.addEventListener('keydown', event => {
    const page = Math.max(1, Math.round(maximum * (view.end - view.start) / 10));
    const step = event.shiftKey ? page : 1;
    const keys = {ArrowLeft: cursor - step, ArrowDown: cursor - step, ArrowRight: cursor + step,
      ArrowUp: cursor + step, Home: 0, End: maximum, PageDown: cursor - page, PageUp: cursor + page};
    if (!Object.hasOwn(keys,event.key)) return;
    event.preventDefault();
    manualCursor(keys[event.key]);
  });

  function scrub(event) {
    const bounds = plots[0].getBoundingClientRect();
    const across = clamp((event.clientX - bounds.left) / Math.max(1, bounds.width), 0, 1);
    const position = (view.start + across * (view.end - view.start)) * maximum;
    // Keep a rounded boundary sample inside the current zoom when dragging the frame edge.
    manualCursor(clamp(Math.round(position), Math.ceil(view.start * maximum), Math.floor(view.end * maximum)));
  }
  plot.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    plot.focus({preventScroll:true});
    plot.setPointerCapture(event.pointerId);
    scrub(event);
  });
  plot.addEventListener('pointermove', event => {
    if (plot.hasPointerCapture(event.pointerId)) scrub(event);
  });
  drawWindow();
  drawCursor();
  return {
    transportSlot: /** @type {HTMLElement} */ (root.querySelector('.nc-rec-transport')),
    measuredInterval:()=>measuredInterval(pin,cursor,maximum,slip.durationMs),
    offerPaper(slot,paper) {
      if(!paper) return;
      if(!alignment) {
        alignment=mountAlignment(plot,plots,slip.durationMs);
        alignment.setView(view);
      }
      alignment.offerPaper(slot,paper);
    },
    readProbe() {
      const fields=['Probe '+clock.textContent,'A '+outputs[0].textContent,'B '+outputs[1].textContent];
      if(pin!==null) fields.push(pinTime.textContent,interval.textContent);
      return fields.join(' · ');
    },
    showTime(ms) {
      const next = clamp(Math.round(ms / slip.durationMs * maximum), 0, maximum);
      if (next !== cursor) moveCursor(next);
    },
    setPlaying(active) { plot.classList.toggle('nc-rec-playing',active); },
    onInspect(callback) {
      inspected = callback;
      return () => { if (inspected === callback) inspected = null; };
    }
  };
}
