import { ROUTES } from './contracts.js';
import { restore } from './model.js';
import { routeNames, plates } from './story.js';
import { keepsakeRecord, renderKeepsake, saveKeepsake } from './keepsake.js';
import { paintInk } from './rubbing.js';

const prefix = 'low-water.crossings.v1.';

// A separate key per route lets two tabs finish different crossings without
// replacing one another's memories. Only these two known keys are ever read.
export function createCrossings(current, storage = undefined) {
  if (storage === undefined) {
    try { storage = window.localStorage; } catch { storage = null; }
  }
  const completed = new Set();
  function read(route) {
    try { return storage?.getItem(prefix + route) === route; } catch { return false; }
  }
  function remember(walk) {
    const valid = restore(walk);
    if (valid.phase !== 'ending') return;
    const route = valid.route;
    completed.add(route);
    if (!read(route)) {
      try { storage?.setItem(prefix + route, route); } catch { /* The current session keeps the sheet. */ }
    }
  }
  function list() {
    for (const route of ROUTES) if (read(route)) completed.add(route);
    return ROUTES.filter(route => completed.has(route));
  }
  remember(current);
  return { remember, list };
}

function preview(host, route) {
  const info = keepsakeRecord(route);
  const description = document.createElement('p');
  description.textContent = info.closing;
  try {
    const print = renderKeepsake(route);
    // Keep the full-resolution print temporary. A 660-pixel preview is enough
    // for the 330 CSS-pixel panel at 2x; Save always makes the original size.
    const thumb = document.createElement('canvas');
    thumb.width = 660;
    thumb.height = 924;
    thumb.getContext('2d').drawImage(print, 0, 0, thumb.width, thumb.height);
    thumb.setAttribute('role','img');
    thumb.setAttribute('aria-label', plates[info.scene].caption + '. Engravings of the joining mark, ' +
      plates[route].object.toLowerCase().replace(/^the /,'') + ' and the school marks.');
    host.append(thumb);
  } catch {
    // A visitor can still read the closing line and independently retry Save.
  }
  const save = document.createElement('button');
  save.className = 'primary';
  save.type = 'button';
  save.textContent = 'Save ' + info.path.toLowerCase() + ' sheet';
  const status = document.createElement('p');
  status.className = 'save-status';
  status.setAttribute('role','status');
  save.addEventListener('click',async () => {
    save.disabled = true;
    status.textContent = 'Preparing your illustrated sheet…';
    try {
      await saveKeepsake(route);
      status.textContent = 'Your illustrated fieldbook is ready to save as a PNG.';
    } catch {
      status.textContent = 'The image could not be prepared. You can try again.';
    } finally {
      save.disabled = false;
    }
  });
  host.append(description,save,status);
}

export function appendEarlierSheets(host, completed, currentRoute = null) {
  const routes = ROUTES.filter(route => route !== currentRoute && completed.includes(route));
  if (!routes.length) return;
  const group = document.createElement('section');
  group.className = 'earlier-sheets';
  const heading = document.createElement('h3');
  heading.textContent = 'Earlier field sheets';
  group.setAttribute('aria-label',heading.textContent);
  group.append(heading);
  for (const route of routes) {
    const detail = document.createElement('details');
    const summary = document.createElement('summary');
    const stamp = document.createElement('canvas');
    stamp.width = 84;
    stamp.height = 60;
    stamp.className = 'crossing-stamp';
    stamp.setAttribute('aria-hidden','true');
    paintInk(stamp.getContext('2d'),stamp.width,stamp.height,route);
    summary.append(stamp,document.createTextNode(routeNames[route]));
    const pane = document.createElement('div');
    pane.className = 'crossing-print';
    detail.addEventListener('toggle',() => {
      pane.replaceChildren();
      if (detail.open) preview(pane,route);
    });
    detail.append(summary,pane);
    group.append(detail);
  }
  host.append(group);
}
