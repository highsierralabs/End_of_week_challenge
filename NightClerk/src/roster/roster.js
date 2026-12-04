import {dailyPosting} from './identity.js';
import {icon} from '../desk/icons.js';
export function rosterMarkup() {
  const daily=dailyPosting();
  return `<section class="roster" aria-label="Duty roster"><h3>Take a shift</h3>
  <button type="button" data-posting="daily"><span>${icon('clock')}<strong>Daily duty</strong></span><small>Everyone gets the same five slips on ${daily.day} UTC.</small></button>
  <button type="button" data-posting="comparison"><span>${icon('signal')}<strong>Comparison desk</strong></span><small>Work five new measurement problems with timing marks, gate records and bench returns.</small></button>
  <button type="button" data-posting="duty"><span>${icon('list')}<strong>Fresh duty night</strong></span><small>Draw another five incidents from the night ledger.</small></button>
  <button type="button" data-posting="changeover"><span>${icon('list')}<strong>Juniper changeover</strong></span><small>Follow one crew through five events as they change the recorder feed.</small></button></section>`;
}
