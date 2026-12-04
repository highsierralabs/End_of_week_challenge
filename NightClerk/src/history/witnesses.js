const papers=[
  {id:'observation',label:'Carrington’s observing log',origin:'Carrington',
    detail:'He saw two bright patches on a projected solar image. He placed the onset within 15 seconds of 11:18 Greenwich mean time and the disappearance at 11:23.'},
  {id:'engraving',label:'Carrington’s published diagram',origin:'Carrington',
    detail:'Carrington used his recorded timings to prepare the drawing. The engraving preserves his observation on paper.'},
  {id:'sketch',label:'Hodgson’s eye sketch',origin:'Hodgson',
    detail:'At Highgate, Hodgson saw the brightening through a six-inch refractor. He sketched it by eye and estimated about five minutes, ending around 11:25 a.m.'},
  {id:'photograph',label:'Kew’s sunspot photograph',origin:null,
    detail:'Hodgson used the photograph to estimate the size of the spot group. Kew took it the day before the flash.'},
  {id:'magnet',label:'Kew’s magnetic record',origin:null,
    detail:'The meeting report mentions a disturbance near 11:20 a.m. The instruments at Kew measured changes in the magnetic field.'}
];

export function opticalWitnesses(selected) {
  return [...new Set(papers.filter(paper=>selected.includes(paper.id) && paper.origin).map(paper=>paper.origin))];
}

export function mountWitnessHistory(panel) {
  const sheet=document.createElement('details');
  sheet.className='fg-sources solar-papers';
  sheet.innerHTML=`<summary>September 1859 · Two observers and a flash on the Sun</summary>
    <fieldset><legend>Which papers independently witnessed the flash?</legend>
    ${papers.map(paper=>'<label><input type="checkbox" value="'+paper.id+'"><span><strong>'+paper.label+'</strong><small>'+paper.detail+'</small></span></label>').join('')}</fieldset>
    <p class="solar-count" role="status"></p>
    <p>Carrington wrote that he and Hodgson had kept their descriptions separate. Their accounts give each observer’s own timing.</p>
    <p><a href="https://doi.org/10.1093/mnras/20.1.13" target="_blank" rel="noopener noreferrer">Carrington’s report, pp. 13–15</a> · <a href="https://doi.org/10.1093/mnras/20.1.15a" target="_blank" rel="noopener noreferrer">Hodgson’s report, pp. 15–16</a></p>`;
  const count=sheet.querySelector('.solar-count');
  function update() {
    const chosen=Array.from(sheet.querySelectorAll('input:checked'),input=>/** @type {HTMLInputElement} */ (input).value);
    const witnesses=opticalWitnesses(chosen);
    const names=witnesses.length?' · '+witnesses.join(' and '):'';
    count.textContent=witnesses.length+' independent optical '+(witnesses.length===1?'observation':'observations')+names;
  }
  sheet.addEventListener('change',update);
  update();
  panel.append(sheet);
}
