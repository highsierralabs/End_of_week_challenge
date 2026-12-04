import { ORDERS } from '../core.js';
import { html, number } from './format.js';
import { icon } from './icons.js';
const checkIcons = ['signal', 'clock', 'list', 'watch'];
const checkPurpose = {
  outpost: 'Second station',
  clock: 'Time and source',
  service: 'Work at the station',
  health: 'Instrument response',
};

export function deskJumps() {
  return (
    '<nav class="desk-jumps" aria-label="On this slip">' +
    '<a href="#work-title">' + icon('signal', 15) + 'Trace</a>' +
    '<a href="#checks-title">' + icon('list', 15) + 'Checks</a>' +
    '<a href="#decision-title">' + icon('file', 15) + 'Decision</a></nav>'
  );
}

export function evidence(slip, opened, archived = false) {
  return (
    '<section class="follow" aria-label="Follow-up checks"><div class="section-line"><h3' +
    (archived ? '' : ' id="checks-title" tabindex="-1"') +
    '>Follow-up checks</h3><span class="count" ' +
    (archived ? '' : 'id="read-count"') +
    '>' +
    opened.length +
    ' / ' +
    slip.checks.length +
    (archived ? ' read before signing' : ' read') +
    '</span></div><p class="section-deck">' +
    (archived
      ? 'Inspect the original readings. The slip keeps the record of what you read on duty.'
      : 'Request any readings you need before signing.') +
    '</p><div class="checks">' +
    slip.checks
      .map((r, i) => {
        const seen = opened.includes(r.id);
        return (
          '<details class="reading" data-id="' +
          html(r.id) +
          '" ' +
          (seen ? 'data-seen="true"' : '') +
          '><summary><span class="check-icon">' +
          icon(checkIcons[i % 4], 17) +
          '</span><span class="check-name"><strong>' +
          html(r.label) +
          '</strong><small class="check-purpose">' +
          html(slip.comparison || slip.changeover ? r.instrument : (checkPurpose[r.id] ?? r.instrument)) +
          '</small></span><span class="reading-state">' +
          (seen ? 'Read' : archived ? 'Unopened' : 'Request') +
          '</span>' +
          icon('expand', 14) +
          '</summary><div class="reading-body"><span class="reading-value">' +
          html(r.value) +
          '</span><p>' +
          html(r.result) +
          '</p></div></details>'
        );
      })
      .join('') +
    '</div></section>'
  );
}
export function choices() {
  return (
    '<section class="call-card"><div class="rule-heading"><span class="topline">Standing orders</span>' +
    icon('list', 21) +
    '</div><h3 id="decision-title" tabindex="-1">Make the call</h3><p class="section-deck">Sign one disposition for this event.</p><fieldset><legend class="sr">Event disposition</legend>' +
    ORDERS.map(
      (o) =>
        '<label class="order"><input type="radio" name="call" aria-labelledby="call-name-' +
        o.id + '" aria-describedby="call-rule-' + o.id + '" value="' + o.id +
        '"><span class="order-icon">' +
        icon(o.id, 19) +
        '</span><span><strong id="call-name-' + o.id + '">' +
        o.label +
        '</strong><small id="call-rule-' + o.id + '">' +
        html(o.rule) +
        '</small></span><span class="radio-mark"></span></label>',
    ).join('') +
    '</fieldset><button class="sign" id="sign" disabled>Sign &amp; continue ' +
    icon('arrow') +
    '</button><p class="sealed">Calls are reviewed together at dawn.</p></section>'
  );
}
export function docket(slips, state) {
  return (
    '<section class="docket"><div class="section-line"><h3>Shift docket</h3><span class="count">' +
    state.calls.length +
    ' / 5 signed</span></div><ol>' +
    slips
      .map((s, i) => {
        const signed = i < state.calls.length,
          current = i === state.calls.length;
        const label = signed
          ? ORDERS.find((o) => o.id === state.calls[i]).short
          : current
            ? 'On desk'
            : 'Pending';
        return (
          '<li class="' +
          (current ? 'current' : signed ? 'signed' : 'pending') +
          '">' +
          (signed
            ? '<button class="docket-line" data-review="' +
              i +
              '" aria-label="Review event ' +
              number(i) + ' ' + html(s.time) + ' ' + html(label) +
              '">'
            : '<div class="docket-line">') +
          '<span class="ticket-n">' +
          number(i) +
          '</span> <span class="docket-time">' +
          html(s.time) +
          '</span> <span class="docket-state">' +
          (signed ? icon('check', 12) : '') +
          label +
          '</span>' +
          (signed ? '</button>' : '</div>') +
          '</li>'
        );
      })
      .join('') +
    '</ol></section>'
  );
}
export function slipHead(slip, i) {
  return (
    '<div class="event-kicker"><span class="tab">Event ' +
    number(i) +
    '</span><span class="event-time">' +
    icon('clock', 14) +
    html(slip.time) +
    ' local</span></div><h2 tabindex="-1" id="work-title">' +
    html(slip.title) +
    '</h2><p class="log-entry">' +
    html(slip.entry) +
    '</p>'
  );
}
export function decisionSummary(slip, call) {
  const own = ORDERS.find((o) => o.id === call),
    expected = ORDERS.find((o) => o.id === slip.expected);
  return (
    '<div class="compare"><span>Your call <strong>' +
    own.label +
    '</strong></span><span>Day crew <strong>' +
    expected.label +
    '</strong></span></div><h3 class="finding-head">What the crew found</h3><p>' +
    html(slip.finding) +
    '</p><h3 class="finding-head">Deciding evidence</h3><p>' +
    html(slip.decisive) +
    '</p>'
  );
}
