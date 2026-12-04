import {records} from './records.js';

const paperNames = {
  clock: 'Timing rack',
  service: 'Service book',
  health: 'Bench return'
};

function handoffOf(result) {
  if (typeof result!=='string') return null;
  // Return the precise suffix for callers that move the earlier receipt out of
  // the live reading. Anchor captions only to the context supplied by that receipt.
  const opening=/(?:^| )(Before event (\d{2}), drawer ([AB]) opened the shift\. .+)$/.exec(result);
  if(opening) return {body:opening[1],label:'Drawer '+opening[3]+' sign-on · before event '+opening[2]};
  const change=/(?:^| )(Between events (\d{2}) and (\d{2}), standby covered the change from drawer ([AB]) to drawer ([AB])\. .+)$/.exec(result);
  if(change) return {body:change[1],label:'Drawer '+change[5]+' acceptance · before event '+change[3]};
  const legacy=/(?:^| )((?:At start of duty, drawer|Before this slip the standby covered the scheduled changeover\. Drawer) ([AB]) .+)$/.exec(result);
  if(!legacy) return null;
  return {
    body:legacy[1], label:'Earlier drawer '+legacy[2]+' acceptance',
    scope:'This receipt covers the earlier path test. The intervening condition is unrecorded here.'
  };
}

/**
 * Retrieve only material from the requested reading. Older or future slips whose
 * wiring is unfamiliar still have their original text reading in the duty desk.
 * @param {import('../types.js').Slip} slip
 * @param {string} readingId
 */
export function getExhibit(slip, readingId) {
  if (!slip?.storyKey || !Object.hasOwn(records, slip.storyKey) || !Object.hasOwn(paperNames,readingId)) return null;
  const reading = slip.checks?.find(check => check.id === readingId);
  const record = records[slip.storyKey][readingId];
  if (!record || !reading) return null;
  const rows = record.rows.map(([label,value]) => [label, value]);
  if (slip.storyKey === 'delay-line' && readingId === 'clock') {
    // The published reading carries the bench setting matched to this seed's trace.
    // It is a relative interval; the archive supplies no independent absolute times.
    const setting = /^(\d+) ms return$/.exec(reading.value);
    if (!setting) return null;
    rows[1][1] = setting[1] + ' ms';
  }
  const earlier=readingId==='health' ? handoffOf(reading.result) : null;
  return {
    title:paperNames[readingId], kind:readingId, period:record.period,
    rows, diagram:record.diagram,
    handoff:earlier?.body ?? null, handoffLabel:earlier?.label ?? null, handoffScope:earlier?.scope ?? null
  };
}

function element(tag,className,content) {
  const node = document.createElement(tag);
  node.className=className;
  if(content) node.textContent=content;
  return node;
}

function bracketStrip() {
  const strip = element('div','nc-ex-brackets');
  for(const name of ['Before','Event','After']) {
    strip.append(element('span','',name));
  }
  return strip;
}

function replayStrip() {
  const route = element('div','nc-ex-replay');
  const screens = element('div','nc-ex-screens');
  screens.append(element('span','','Hut screen'),element('span','','Juniper screen'));
  route.append(element('span','nc-ex-feed','Hut feed'),screens);
  return route;
}

/** @param {HTMLElement} container @param {import('../types.js').Slip} slip @param {string} readingId */
export function mountExhibit(container,slip,readingId) {
  const record = getExhibit(slip,readingId);
  if (!record) {
    container.replaceChildren();
    return;
  }

  const card = element('figure','nc-exhibit nc-ex-'+record.kind);
  const caption = element('figcaption','nc-ex-heading');
  caption.append(element('strong','',record.title),element('span','nc-ex-period',record.period));
  card.append(caption);
  if (record.diagram) {
    const strip = record.diagram==='relay' ? replayStrip() : bracketStrip();
    // The following rows name the sources, marks and missing coverage in text.
    strip.setAttribute('aria-hidden','true');
    card.append(strip);
  }
  const details = element('dl','nc-ex-rows');
  for (const [label,value] of record.rows) {
    const row=element('div','nc-ex-row');
    row.append(element('dt','',label),element('dd','',value));
    details.append(row);
  }
  card.append(details);

  if (record.handoff) {
    const earlier=element('details','nc-ex-earlier');
    const body=record.handoffScope ? record.handoff+' '+record.handoffScope : record.handoff;
    earlier.append(element('summary','',record.handoffLabel),element('p','',body));
    card.append(earlier);
  }
  container.replaceChildren(card);
}
