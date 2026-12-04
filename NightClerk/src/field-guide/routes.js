// These four examples describe wiring possibilities, independent of the active slip.
export const routes = Object.freeze([
  {id:'heads',label:'Hut heads',from:'North and south heads',to:'Main hut recorder',
    note:'The two heads make separate traces in one hut. A disturbance in the shared recorder can mark both. Check the outpost’s own paper for another view.'},
  {id:'juniper',label:'Juniper reel',from:'Juniper pickup',to:'Local paper reel',
    note:'Across the saddle, Juniper’s pickup can write its own paper. Check that the reel ran, the pickup was exposed and the clock marks bracket the same window.'},
  {id:'replay',label:'Desk replay',from:'Main hut recorder',to:'Juniper screen',
    note:'The radio link can put the main hut’s strip on the Juniper screen. Two displays may carry a single observation. The source ledger identifies the feed.'},
  {id:'test',label:'Test jack',from:'Local pulse source',to:'Main hut recorder',
    note:'A known pulse injected at the test jack should reach the recorder. Compare the pulse at the jack with the stored return to see which part of the path responds.'}
]);

// Ink diagrams in station coordinates. Each begins at a physical input and ends at a record.
const wires = {
  heads:'M58 66v14h23v24H171 M104 66v14H81',
  juniper:'M370 68v36h73',
  replay:'M172 104h42v49h286v-48',
  test:'M58 144h58v-40h55'
};

function sparks(x,y) {
  return '<path d="M'+(x-12)+' '+y+'h5l3-5 3 10 3-7 3 2h6"/>';
}

export function routeDiagram(id) {
  const active = routes.find(r => r.id === id) || routes[0];
  return `<figure class="fg-route-plate">
    <svg viewBox="0 0 540 172" aria-hidden="true" class="fg-map">
      <g class="fg-map-grid"><path d="M8 38H532M8 83H532M8 127H532M135 7v158m135-158v158M405 7v158"/></g>
      <path class="fg-map-ridge" d="M268 4l-9 10 6 9-10 15 6 7-12 21 8 18-13 18 5 13-12 17 8 14-7 21"/>
      <g class="fg-map-place"><text x="20" y="25">MAIN HUT</text><text x="334" y="25">JUNIPER</text></g>
      <g class="fg-map-ink">
        <path d="M45 65h26v-9l-7-8H52l-7 8zM90 65h26v-9l-7-8H97l-7 8zM51 56h13m32 0h13"/>
        <rect x="155" y="91" width="35" height="22" rx="2"/><path d="M160 115h27"/>
        ${sparks(172,102)}
        <path d="M357 67h26v-9l-7-8h-12l-7 8zM363 58h14"/>
        <path d="M428 110V92l27 1v17l3 5h-34l4-5zM433 100h16m-17 5h12"/>
        <rect x="483" y="89" width="34" height="22" rx="2"/><path d="M500 111v5m-8 0h16"/>${sparks(500,100)}
        <circle cx="52" cy="144" r="6"/><circle cx="52" cy="144" r="2"/>
      </g>
      <g class="fg-map-wires">${Object.entries(wires).filter(([k])=>k!==active.id).map(([,d])=>'<path d="'+d+'"/>').join('')}</g>
      <path class="fg-route-hot" d="${wires[active.id]}"/>
    </svg>
    <figcaption><span>${active.from}</span><span aria-hidden="true"> → </span><span class="sr"> feeds </span><strong>${active.to}</strong></figcaption>
  </figure>`;
}
