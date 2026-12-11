import { DAY } from '../contracts.ts';
import type { AtlasActions } from '../contracts.ts';
import { fullDate } from './engrave.ts';
import type { FieldWindow } from './model.ts';

export const rulerHTML = (id: string) => `
  <div class="sky-ruler">
    <button class="sky-trace" type="button" aria-pressed="false"><span aria-hidden="true">▶</span> <b>Trace passage</b></button>
    <div class="sky-scale">
      <label class="sky-announcement" for="${id}-day">Date along this fixed star field</label>
      <input id="${id}-day" class="sky-range" type="range" min="0" step="1">
      <div class="sky-limits"><span></span><span></span></div>
    </div>
  </div>`;

/** The shared clock consumes the date. Only this open chart owns the short passage replay. */
export function mountRuler(sheet: HTMLElement, actions: AtlasActions, signal: AbortSignal) {
  const range = sheet.querySelector<HTMLInputElement>('.sky-range')!;
  const trace = sheet.querySelector<HTMLButtonElement>('.sky-trace')!;
  const word = trace.querySelector('b')!,
    sign = trace.querySelector('span')!;
  const limits = sheet.querySelector<HTMLElement>('.sky-limits')!;
  let field: FieldWindow | undefined;
  let now = 0,
    active = false,
    started = false,
    frame = 0,
    previous = 0;
  const duration = 16000;

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    active = false;
    frame = 0;
    previous = 0;
    word.textContent = started && field && now < field.end ? 'Resume trace' : 'Trace passage';
    sign.textContent = '▶';
    trace.setAttribute('aria-pressed', 'false');
  }
  function tick(stamp: number) {
    if (!active || !field) return;
    if (document.hidden || !sheet.isConnected) {
      stop();
      return;
    }
    if (previous && stamp - previous < 40) {
      frame = requestAnimationFrame(tick);
      return;
    }
    if (previous) {
      const t = Math.min(
        field.end,
        now + (Math.min(160, stamp - previous) * (field.end - field.start)) / duration,
      );
      actions.setTime(t);
      if (t >= field.end) {
        stop();
        return;
      }
    }
    previous = stamp;
    frame = requestAnimationFrame(tick);
  }
  trace.addEventListener(
    'click',
    () => {
      if (!field) return;
      if (active) {
        stop();
        return;
      }
      actions.pause();
      if (!started || now >= field.end) actions.setTime(field.start);
      started = true;
      active = true;
      previous = 0;
      trace.setAttribute('aria-pressed', 'true');
      word.textContent = 'Pause trace';
      sign.textContent = 'Ⅱ';
      frame = requestAnimationFrame(tick);
    },
    { signal },
  );
  range.addEventListener(
    'input',
    () => {
      if (!field) return;
      stop();
      started = true;
      actions.pause();
      actions.setTime(field.start + Number(range.value) * DAY);
      stop();
    },
    { signal },
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) stop();
    },
    { signal },
  );
  signal.addEventListener('abort', stop, { once: true });
  return {
    stop,
    update(next: FieldWindow, time: number, accessibleReading: string) {
      now = time;
      if (next !== field) {
        field = next;
        started = false;
        stop();
        range.max = String((field.end - field.start) / DAY);
        limits.firstElementChild!.textContent = fullDate.format(field.start);
        limits.lastElementChild!.textContent = fullDate.format(field.end);
        trace.title = 'Trace the full printed passage in sixteen seconds';
      }
      // On this calendar ruler each keyboard tick is a UTC calendar day.
      range.value = String(Math.floor((now - next.start) / DAY));
      range.setAttribute('aria-valuetext', accessibleReading);
    },
  };
}
