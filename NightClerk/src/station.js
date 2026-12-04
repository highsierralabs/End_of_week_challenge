const exposures = {
  night: {
    source: new URL('./art/station-night.webp', import.meta.url).href,
    small: new URL('./art/station-night-small.webp', import.meta.url).href,
    description: 'Amber windows glow in a field station beneath a star-filled sky. A radio mast and two detector huts stand against blue mountain ridges.'
  },
  dawn: {
    source: new URL('./art/station-dawn.webp', import.meta.url).href,
    small: new URL('./art/station-dawn-small.webp', import.meta.url).href,
    description: 'Dawn at the field station. Peach light reaches the mountain ridges above the radio mast, detector huts and still-lit station windows.'
  }
};

/**
 * The containing masthead sets the size and supplies the foreground title.
 * The same field station appears on every shift.
 * @param {HTMLElement} container
 * @param {{dawn:boolean, time:string, seed:number}} options
 */
export function mountStation(container, {dawn}) {
  const phase = dawn ? 'dawn' : 'night';
  const exposure = exposures[phase];
  const scene = document.createElement('div');
  scene.className = 'nc-station nc-station--' + phase;
  const photograph = document.createElement('img');
  photograph.className = 'nc-station__panorama';
  photograph.width = 1536;
  photograph.height = 512;
  photograph.alt = exposure.description;
  photograph.draggable = false;
  photograph.fetchPriority = 'high';
  // At phone widths the 3:1 image covers a banner at least 165 px tall,
  // so even a 320 px viewport displays a crop of a 495 px-wide image plane.
  // Outside the existing phone framing retain the full panorama.
  photograph.sizes = '(max-width: 495px) 495px, (max-width: 640px) 100vw, 1536px';
  photograph.srcset = exposure.small+' 1080w, '+exposure.source+' 1536w';
  photograph.src = exposure.source;
  scene.append(photograph);
  container.replaceChildren(scene);
}
