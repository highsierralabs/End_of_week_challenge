// Extracts from the fictional records. The two columns identify the instrument and
// its recorded state. A missing log stays missing; no clock times are reconstructed.
function clock(period, rows, diagram = null) {
  return {period, rows, diagram};
}
function service(period, rows) {
  return {period, rows};
}
function bench(rows) {
  return {period: 'Follow-up test', rows};
}

export const records = {
  'brass-key': {
    clock: clock('Event window', [
      ['Hut reference', 'Comparison marks before and after'],
      ['Juniper clock', 'Portable clock agrees at both marks']
    ], 'bracket'),
    service: service('Event window', [
      ['Work item', 'Three keyed test pulses'],
      ['Connection', 'Shared test socket'],
      ['Attachment', 'Three ticket holes match the drawer marks']
    ]),
    health: bench([
      ['Connection', 'Shared socket switched out'],
      ['North head', 'Own calibration mark drawn'],
      ['South head', 'Own calibration mark drawn']
    ])
  },
  'carbon-copy': {
    clock: clock('Event source ledger', [
      ['Main hut screen', 'Main hut feed'],
      ['Juniper screen', 'Main hut feed after paper drive stopped']
    ], 'relay'),
    service: service('Event window', [
      ['Calibration key', 'Seal intact'],
      ['Scheduled tests', 'All accounted for in duty book']
    ]),
    health: bench([
      ['Hut heads', 'Separate response checks pass'],
      ['Juniper drive', 'Restarted after the event'],
      ['Local event paper', 'Missing from Juniper']
    ])
  },
  'saddle-triple': {
    clock: clock('Event window', [
      ['Juniper reel', 'Stamped by its own clock'],
      ['Hut comparison', 'Window agrees at both ends']
    ], 'bracket'),
    service: service('Event window', [
      ['Test socket', 'Seal intact throughout'],
      ['Hut service', 'No work recorded'],
      ['Juniper service', 'No work recorded']
    ]),
    health: bench([
      ['Test at Juniper', 'Only Juniper paper marks'],
      ['Test at main hut', 'Only hut recorder marks'],
      ['Radio link', 'Open during checks']
    ])
  },
  'reference-hold': {
    clock: clock('Event window', [
      ['Rising edge', 'Within switch-on bracket'],
      ['Falling edge', 'Within release bracket']
    ]),
    service: service('Event window', [
      ['Bench action', 'Reference bus held high'],
      ['Record begins', 'Hold entered at shelf rise'],
      ['Record ends', 'Release entered at shelf fall']
    ]),
    health: bench([
      ['Reference bus', 'Returned to running setting'],
      ['Separate check pulses', 'Normal response on both heads']
    ])
  },
  'shut-shutters': {
    clock: clock('Event window', [
      ['Clock comparison', 'Hut and outpost stayed in step'],
      ['Selector flag', 'Reference selected for entire interval']
    ]),
    service: service('Event window', [
      ['Main hut book', 'No hold or service entered'],
      ['Juniper selector', 'Changes the outpost input only']
    ]),
    health: bench([
      ['Head response', 'Both local heads respond'],
      ['Since the shelf', 'Ordinary local baseline']
    ])
  },
  'stalled-spool': {
    clock: clock('Readback comparison', [
      ['Wall clock', 'Advances'],
      ['Display stamp', 'New times on successive readbacks'],
      ['Source counter', 'Same frame each time']
    ]),
    service: service('Book and switch check', [
      ['Bench book', 'No repeat or hold ordered'],
      ['Reference switch', 'Released']
    ]),
    health: bench([
      ['Independent jack', 'Fresh check pulses arrive'],
      ['Main store', 'Three readbacks return the old frame']
    ])
  },
  'roof-drive': {
    clock: clock('Event window', [
      ['Drive counter', 'One contact for each tooth'],
      ['Recorder', 'Teeth stop with the contacts']
    ]),
    service: service('Event window', [
      ['Work item', 'Index the metal roof'],
      ['Contact strip', 'One closure per recorder peak']
    ]),
    health: bench([
      ['Setup', 'Heads on test loads'],
      ['One roof jog', 'One tooth reproduced'],
      ['Motor stopped', 'Lines settle']
    ])
  },
  'unpaired-teeth': {
    clock: clock('Event window', [
      ['Hut clock', 'Comparison marks retained'],
      ['Juniper paper', 'No record between the rolls']
    ]),
    service: service('Event window', [
      ['Roof counter', 'Unchanged during event'],
      ['Last drive run', 'Earlier than the strip'],
      ['Pulser command', 'None logged']
    ]),
    health: bench([
      ['Fresh checks', 'Return through both heads'],
      ['New roll', 'Train has not repeated']
    ])
  },
  'two-combs': {
    clock: clock('Event window', [
      ['Juniper roll', 'Local clock brackets the train'],
      ['Hut comparison', 'Same time window'],
      ['Recorder routing', 'Both on local records']
    ], 'bracket'),
    service: service('Event window', [
      ['Drive counters', 'Both stationary'],
      ['Hut books', 'No injection, common test or switch']
    ]),
    health: bench([
      ['Hut test switch', 'Only hut recorder marks'],
      ['Juniper test switch', 'Only outpost recorder marks']
    ])
  },
  'gate-cycle': {
    clock: clock('Event window', [
      ['First gap', 'Within gate-contact brackets'],
      ['Second gap', 'Within gate-contact brackets']
    ]),
    service: service('Event window', [
      ['Bench order', 'Blank the common reference twice'],
      ['Gate contacts', 'Closures match both gaps']
    ]),
    health: bench([
      ['Position indicator', 'Gate open'],
      ['Fresh pulses', 'Pass through both heads']
    ])
  },
  'unlogged-gap': {
    clock: clock('Event window', [
      ['Clock marks', 'Uninterrupted'],
      ['Outpost strip', 'Full window recorded']
    ]),
    service: service('Event window', [
      ['Gate instruction', 'Stay open'],
      ['Position logger', 'Removed for replacement'],
      ['Gate movement', 'No movement record available']
    ]),
    health: bench([
      ['Test pulses', 'Pass through both channels'],
      ['Reference', 'Present after the gaps']
    ])
  },
  'blind-gaps': {
    clock: clock('Event window', [
      ['Reference lane', 'Two gaps'],
      ['Separate clock lane', 'All ticks present through both gaps']
    ]),
    service: service('Order and position check', [
      ['Reference order', 'Run throughout the night'],
      ['Blanking order', 'None issued'],
      ['Gate indicator', 'Currently open']
    ]),
    health: bench([
      ['Independent jack', 'Every input beat in two fresh checks'],
      ['Stored return', 'Whole groups still missing']
    ])
  },
  'brush-noise': {
    clock: clock('Event window', [
      ['Motor-on contact', 'Brackets the start of the rough band'],
      ['Motor-off contact', 'Brackets its end']
    ]),
    service: service('Event window', [
      ['Equipment used', 'Coil winder beside recorder'],
      ['Power contact', 'Logged on a separate circuit']
    ]),
    health: bench([
      ['Setup', 'Heads on test loads'],
      ['Winder running', 'Rough band returns'],
      ['Winder stopped', 'Line smooths out']
    ])
  },
  'blind-saddle': {
    clock: clock('Event window', [
      ['Hut clock', 'Short strip timed'],
      ['Juniper clock', 'One mark covers a full minute'],
      ['Outpost rise', 'Position within minute unknown']
    ]),
    service: service('Event window', [
      ['Winder', 'Off'],
      ['Common pulser', 'Off'],
      ['Service book', 'No work accounts for the band']
    ]),
    health: bench([
      ['Test pulses', 'Clean returns'],
      ['Hut baseline', 'Steady since patch ended']
    ])
  },
  'live-ground': {
    clock: clock('Readback comparison', [
      ['Source counter', 'Advances'],
      ['Successive tests', 'New rough frames with distinct times']
    ]),
    service: service('Night service order', [
      ['Winder', 'Locked out before dusk'],
      ['Reference order', 'Stay steady until morning']
    ]),
    health: bench([
      ['Separate input meter', 'Test marks visible'],
      ['Main recorder', 'Noise obscures each fresh mark']
    ])
  },
  'delay-line': {
    clock: clock('Bench comparison', [
      ['Time base', 'Hut and return unit compared together'],
      ['Return setting', '']
    ]),
    service: service('Event window', [
      ['Ticketed input', 'One test pulse on first peak'],
      ['Return unit', 'Enabled'],
      ['Return output', 'Delayed, attenuated copy']
    ]),
    health: bench([
      ['Return enabled', 'One input makes a pair'],
      ['Unit bypassed', 'Same input makes one mark']
    ])
  },
  'offset-pair': {
    clock: clock('Event record', [
      ['Juniper roll', 'Several candidate pairs'],
      ['Possible span', 'Ten minutes'],
      ['Specific pair', 'Unresolved within the hut window']
    ]),
    service: service('Event window', [
      ['Return unit', 'Bypassed'],
      ['Echo order', 'No activation recorded']
    ]),
    health: bench([
      ['Hut and outpost', 'Both draw single fresh checks'],
      ['Original roll', 'Time bracket still missing']
    ])
  },
  'paired-field': {
    clock: clock('Event window', [
      ['Comparison marks', 'Before and after the pair'],
      ['Juniper clock', 'Bounded to the hut window'],
      ['Reel identity', 'Distinct drive serial marks']
    ], 'bracket'),
    service: service('Event window', [
      ['Radio link', 'Time comparison only'],
      ['Test sockets', 'Both sealed'],
      ['Common feed', 'None to the heads']
    ]),
    health: bench([
      ['Hut check', 'Single local mark'],
      ['Juniper check', 'Single local mark'],
      ['Cross-feed or echo', 'Neither appears in these tests']
    ])
  }
};
