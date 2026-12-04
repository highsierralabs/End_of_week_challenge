import {apparentRate, highExample, lowExample, maximumInput} from './counter.js';

const number = new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const x = rate => 53 + 421 * rate / maximumInput;
const y = rate => 130 - 105 * rate / 2400;
const curve = Array.from({length:251},(_,i)=>{
  const input=i*maximumInput/250;
  return (i?'L':'M')+x(input).toFixed(2)+' '+y(apparentRate(input)).toFixed(2);
}).join(' ');

export function mountHistory(panel) {
  const sheet = document.createElement('details');
  sheet.className = 'fg-sources history-counter';
  sheet.innerHTML = `<summary>Explorer I &amp; III · When a counter went quiet</summary>
    <p>In 1958, South American stations heard about two minutes of clear Explorer I telemetry on passes where the counting circuit reported no pulses. What could the team learn from a longer record?</p>
    <details><summary>Read the orbit tape and bench report</summary>
      <p>Explorer III carried a tape recorder. A March 28 orbit record included a 15-minute quiet interval between active stretches. Back on the bench, intense irradiation of a spare unit made the counter pulses too small for the counting circuit to register. This gave the team a way to explain the quiet intervals. <a href="https://space.physics.uiowa.edu/plasma-wave/ProfVanAllen/1958_VanAllen_ObservationOfHighIntensityRadiationBySatellites1958AlphaAndGamma_JPL_28_588-592.pdf#page=4" target="_blank" rel="noopener noreferrer">Van Allen and colleagues, 1958, pp. 590–592</a></p>
      <h4>Try the Explorer I response curve</h4>
      <p>George Ludwig later proposed this model for interpreting the flight counts. Try the two input rates from his worked example and compare the apparent readings.</p>
      <svg viewBox="0 0 500 162" width="100%" aria-hidden="true" focusable="false">
        <g fill="currentColor" font-size="13"><text x="5" y="14">Apparent counts/s</text><text x="4" y="${y(2000)+4}">2,000</text><text x="35" y="134">0</text><text x="51" y="152">0</text><text x="475" y="152" text-anchor="end">25,000 input counts/s</text></g>
        <path d="M53 25V130H474" fill="none" stroke="currentColor"/>
        <path d="${curve}" fill="none" stroke="currentColor" stroke-width="2"/>
        <path class="history-guides" fill="none" stroke="currentColor" stroke-dasharray="4 3"/>
        <circle class="history-point" r="5" fill="currentColor"/>
      </svg>
      <label for="history-rate"><strong>Input counts per second</strong></label>
      <input id="history-rate" type="range" min="0" max="${maximumInput}" step="10" value="${lowExample}" style="display:block;width:100%">
      <div class="fg-switches" role="group" aria-label="Published example inputs"><button type="button" value="${lowExample}">Try 2,130</button><button type="button" value="${highExample}">Try 13,300</button></div>
      <p><output for="history-rate" class="history-reading"></output></p>
      <p>Both examples give about 1,500 apparent counts/s. To decide which input was plausible, the team could compare nearby readings and orbital position.</p>
      <details><summary>Equation and source</summary>
        <p>The curve uses <i>r</i> = <i>R</i> exp(−<i>Rτ</i>), with input <i>R</i> in counts/s and <i>τ</i> = 164 microseconds. Ludwig suggested this value for the flight instrument. His spare payload fit a different value of 344 microseconds. <a href="https://ntrs.nasa.gov/api/citations/19620000986/downloads/19620000986.pdf#page=4" target="_blank" rel="noopener noreferrer">Ludwig, 1961, p. iv, equation 1</a></p>
      </details>
    </details>`;
  panel.append(sheet);
  const slider = sheet.querySelector('input');
  const marker = sheet.querySelector('circle');
  const guides = sheet.querySelector('.history-guides');
  const output = sheet.querySelector('output');
  function draw() {
    const input=slider.valueAsNumber, apparent=apparentRate(input);
    const px=x(input), py=y(apparent);
    marker.setAttribute('cx',String(px));
    marker.setAttribute('cy',String(py));
    guides.setAttribute('d',`M53 ${py}H${px}V130`);
    slider.setAttribute('aria-valuetext',number.format(input)+' input counts per second');
    output.textContent=number.format(input)+' input counts/s → '+number.format(apparent)+' apparent counts/s';
  }
  for(const button of sheet.querySelectorAll('button')) {
    button.addEventListener('click',()=>{slider.value=button.value;draw();});
  }
  slider.addEventListener('input',draw);
  draw();
}
