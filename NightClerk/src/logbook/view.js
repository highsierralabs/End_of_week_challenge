import {mountFiling} from '../filing/drawer.js';
import {mountOffline} from '../offline/prepare.js';
import { html } from '../desk/format.js';
import {codeOf,sameNight} from '../roster/identity.js';
import {rosterMarkup} from '../roster/roster.js';
import { linkForNight } from './shelf.js';

const counts = (n) => (n === 5 ? 'Dawn handover' : n + ' of 5 signed');

export function shelfMarkup(records, current) {
  const rows = records.map(({ shift }) => {
    const code = codeOf(shift);
    const description = counts(shift.calls.length);
    return `<li><span class="log-code">Night ${code}</span><span class="log-stage">${description}</span>
      ${
        sameNight(shift,current)
          ? '<span class="log-here">On desk</span>'
          : '<button class="log-link" data-night="' +
            code +
            '" aria-label="Open night ' +
            code +
            ', ' +
            description +
            '">Open</button>'
      }</li>`;
  });
  return `<span class="topline">Sable Ridge Observatory</span><h2 id="book-title">Station logbook</h2>
    <p>The twelve most recent nights stay on this device. Open a shift to resume duty or revisit its handover.</p>
    <ul class="shelf-list">${rows.join('')}</ul>
    ${records.some(record=>record.shift.calls.length)?'<details class="filing-drawer"><summary>Find a signed slip</summary></details>':''}
    <button id="share-night" class="log-button">Get a link to this night</button><div id="share-field"></div>${rosterMarkup()}<div class="transfer-slot"></div><div class="offline-slot"></div>`;
}
export function prepareShelf(root,records,drawSlips) {
  mountOffline(root.querySelector('.offline-slot'));
  mountFiling(root.querySelector('.filing-drawer'),records,drawSlips);
}
export function showShare(root, shift) {
  const url = linkForNight(location.href, shift.seed,shift.edition);
  root.innerHTML = `<div class="share-box"><label for="night-url">Share night ${codeOf(shift)}</label>
    <p>The link opens the same five events. Your calls stay in your logbook.</p>
    <input id="night-url" type="url" value="${html(url)}" readonly><button class="log-button" type="button">Copy link</button>
    <span role="status"></span></div>`;
  const input = /** @type {HTMLInputElement} */ (root.querySelector('input'));
  input.focus();
  input.select();
  root.querySelector('button').addEventListener('click', async () => {
    const status = root.querySelector('[role=status]');
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Link copied.';
    } catch {
      input.focus();
      input.select();
      status.textContent = 'Select and copy the link above.';
    }
  });
}
export function switchMarkup(target, current) {
  return `<span class="topline">Incoming night</span><h2 id="book-title">Open night ${codeOf(target)}?</h2>
    <p>Night ${codeOf(current)} is on your desk with ${current.calls.length} of five events signed. You can return to it from the station logbook.</p>
    <div class="log-actions"><button id="open-linked" class="sign">Open the linked night</button><button id="stay" class="log-button">Stay on this shift</button></div>`;
}
