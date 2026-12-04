import {WWV} from '../timing.js';

const asset = './field-guide/archive/wwv-wheel.webp';
const imageSource = 'https://www.nist.gov/image/wwv-broadcast-format';
const rights = 'https://www.nist.gov/copyrights-disclaimers';
const pad = n => String(n).padStart(2,'0');

// Transmitter markers only, for a normal 60-second minute with DUT1 = 0.
export function markAt(minute, second) {
  if (!Number.isInteger(second) || second<0 || second>59 ||
      !Number.isInteger(minute) || minute<0 || minute>59) throw new RangeError('Minute and second must be integers from 0 through 59.');
  if (second===29 || second===59) return {kind:'gap',ms:0,hz:null};
  if (second===0) return minute===0 ? {kind:'hour',ms:800,hz:1500} : {kind:'minute',ms:800,hz:1000};
  return {kind:'tick',ms:WWV.toneMs,hz:WWV.frequencyHz};
}

function explain(mark, second) {
  if (mark.kind==='gap') return 'WWV omits the tick just before the '+(second===29?'half-minute.':'next minute.')+' The second still counts. Other parts of the broadcast can continue.';
  if (mark.kind==='hour') return 'The first tone of the hour lasts 800 ms. Its higher pitch distinguishes the hour from the other minute openings.';
  if (mark.kind==='minute') return 'A long tone opens this minute. It has the same pitch as an ordinary tick and lasts 160 times as long.';
  return 'Five cycles of tone mark this second. The start of the first cycle is the timing edge used in the clock exercise.';
}

function register(start) {
  const ticks = Array.from({length:30},(_,i)=>{
    const sec=start+i;
    return '<i data-second="'+sec+'" class="fg-mark-'+markAt(12,sec).kind+'"></i>';
  }).join('');
  return '<div class="fg-mark-row"><span>'+pad(start)+'–'+pad(start+29)+'</span><div>'+ticks+'</div></div>';
}

function render(root) {
  root.innerHTML = `<section class="fg-archive">
    <h4>Read one WWV minute</h4>
    <p>Follow the seconds pulses through a 60-second minute. DUT1, the broadcast correction from UTC to Earth-rotation time, is zero in this example. All its short ticks are single.</p>
    <label class="fg-minute-choice">Example minute
      <select><option value="12">12 minutes past the hour</option><option value="0">Start of the hour</option></select>
    </label>
    <div class="fg-mark-register" aria-hidden="true">${register(0)}${register(30)}</div>
    <div class="fg-archive-scrub">
      <label>Second in the minute <input type="range" min="0" max="59" step="1" value="0"></label>
      <div class="fg-mark-jumps" role="group" aria-label="Jump to a marker">
        <button type="button" data-jump="0">00 s</button><button type="button" data-jump="1">01 s</button>
        <button type="button" data-jump="29">29 s</button><button type="button" data-jump="59">59 s</button>
      </div>
    </div>
    <div class="fg-mark-answer" role="status" aria-atomic="true"><strong></strong><span></span></div>
    <figure class="fg-nist-plate">
      <a href="${asset}" target="_blank" rel="noopener" aria-label="Open the full-size WWV broadcast wheel in a new tab">
        <img src="${asset}" width="656" height="498" alt="WWV broadcast format wheel. Minutes run clockwise around the hour; an inset expands one minute into seconds.">
      </a>
      <figcaption><strong>The broadcast wheel</strong>
        Each wedge represents one minute of an hour. The inset separates background tones, voice and ticks within a minute.
        A blank background-tone slot can still carry time marks. The notes below the inset identify the long tones and the two omitted ticks.
        <span>Illustration by the U.S. National Institute of Standards and Technology. NIST’s image record lists a 2019 upload. The graphic is shown as an archival reference.</span>
        <a href="${asset}" target="_blank" rel="noopener">Open full-size plate</a> · <a href="${imageSource}" target="_blank" rel="noopener">NIST image record</a> · <a href="${rights}" target="_blank" rel="noopener">Reuse terms</a>
      </figcaption>
    </figure>
  </section>`;
  const select = /** @type {HTMLSelectElement} */ (root.querySelector('select'));
  const range = /** @type {HTMLInputElement} */ (root.querySelector('input'));
  const cells = root.querySelectorAll('.fg-mark-row i');
  const answer = root.querySelector('.fg-mark-answer');
  let previous = 0;
  function draw() {
    const second = range.valueAsNumber;
    const minute = Number(select.value);
    const mark = markAt(minute,second);
    cells[previous].removeAttribute('data-selected');
    cells[0].className = 'fg-mark-'+markAt(minute,0).kind;
    cells[second].setAttribute('data-selected','');
    previous = second;
    const reading = mark.hz===null ? 'No seconds pulse' : mark.ms+' ms · '+mark.hz.toLocaleString('en-US')+' Hz';
    range.setAttribute('aria-valuetext',second+' seconds · '+reading);
    answer.querySelector('strong').textContent = pad(minute)+' min '+pad(second)+' s · '+reading;
    answer.querySelector('span').textContent = explain(mark,second);
  }
  select.addEventListener('change',()=>{range.value='0';draw();});
  range.addEventListener('input',draw);
  root.querySelectorAll('[data-jump]').forEach(button=>button.addEventListener('click',()=>{
    range.value=button.getAttribute('data-jump');
    draw();
  }));
  draw();
}

/** Mount inside the clock-source disclosure. Its image only loads on inspection.
 * @param {HTMLElement} root
 */
export function mountArchive(root) {
  const details = root.closest('details');
  if (!details || details.open) { render(root); return; }
  function open() {
    if (!details.open) return;
    details.removeEventListener('toggle',open);
    render(root);
  }
  details.addEventListener('toggle',open);
}
