// Brief, imagined sounds for each field note. Each layer has a time in
// seconds, duration, starting and ending frequency in Hz, peak gain and
// attack. Ring layers excite one mode. Scrapes move a band of noise.
const ring = (at, seconds, from, to, level, attack = .004) =>
  ({material:'ring', at, seconds, from, to, level, attack});
const scrape = (at, seconds, from, to, level, attack = .012) =>
  ({material:'scrape', at, seconds, from, to, level, attack});

export const fieldSounds = {
  quay: [
    {subject:'Mooring ring', layers:[
      scrape(0,.12,1420,420,.26), ring(.012,.36,371,365,.19),
      ring(.012,.24,982,980,.13), ring(.012,.16,1790,1788,.06)
    ]},
    {subject:'Stone joint', layers:[
      scrape(0,.19,2110,770,.38,.025), ring(.015,.11,168,143,.10),
      scrape(.23,.16,780,1700,.32,.018), ring(.247,.09,177,150,.08)
    ]}
  ],
  orchard: [
    {subject:'Garden wall', layers:[
      ring(0,.43,1127,1127,.19), ring(0,.21,2631,2631,.075),
      scrape(.007,.055,3100,1410,.13), ring(.19,.20,1127,1127,.052)
    ]},
    {subject:'Last step', layers:[
      ring(0,.14,112,72,.24,.009), scrape(.015,.13,920,390,.28),
      ring(.32,.17,128,79,.19,.011), scrape(.336,.16,1060,400,.23)
    ]}
  ],
  slipway: [
    {subject:'Launch rails', layers:[
      scrape(0,.52,430,1900,.65,.13), scrape(.22,.32,1020,2750,.34,.08),
      ring(.47,.74,287,285,.19), ring(.47,.55,741,739,.10),
      ring(.47,.35,1330,1326,.052)
    ]},
    {subject:'Hull rib', layers:[
      ring(0,.42,179,226,.17,.09), ring(.035,.36,345,421,.08,.07),
      scrape(.04,.26,660,1170,.28,.05),
      scrape(.42,.10,2100,1440,.20), scrape(.57,.085,2020,1420,.17),
      scrape(.70,.07,2220,1520,.13)
    ]}
  ],
  school: [
    {subject:'Height marks', layers:[
      scrape(0,.11,1170,1630,.29), ring(.085,.07,480,436,.07),
      scrape(.19,.105,1380,1830,.24), ring(.273,.08,530,487,.06),
      scrape(.41,.16,1490,2110,.22,.027), ring(.544,.085,598,544,.05)
    ]},
    {subject:'Empty sill', layers:[
      ring(0,.115,516,1230,.20,.006), ring(.012,.19,259,223,.11),
      scrape(.005,.045,2180,1100,.12), ring(.36,.091,678,1410,.12),
      ring(.369,.15,289,251,.07)
    ]}
  ]
};

const silence = .00006;

export function playObservation(ctx, output, grain, stop, index) {
  const entry = Object.hasOwn(fieldSounds, stop) && Number.isInteger(index) && fieldSounds[stop][index];
  if (!entry) return null;
  const bus = ctx.createGain();
  bus.connect(output);
  const sources = new Set();
  const onset = ctx.currentTime + .012;
  for (const layer of entry.layers) {
    const at = onset + layer.at, end = at + layer.seconds;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(silence, at);
    gain.gain.exponentialRampToValueAtTime(layer.level, at + layer.attack);
    gain.gain.exponentialRampToValueAtTime(silence, end);
    gain.connect(bus);
    let source, filter;
    if (layer.material === 'scrape') {
      source = ctx.createBufferSource();
      source.buffer = grain;
      source.loop = true;
      filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = .75;
      filter.frequency.setValueAtTime(layer.from, at);
      filter.frequency.exponentialRampToValueAtTime(layer.to, end);
      source.connect(filter); filter.connect(gain);
    } else {
      source = ctx.createOscillator();
      source.frequency.setValueAtTime(layer.from, at);
      source.frequency.exponentialRampToValueAtTime(layer.to, end);
      source.connect(gain);
    }
    sources.add(source);
    source.onended = () => {
      source.disconnect(); filter?.disconnect(); gain.disconnect();
      sources.delete(source);
      if (!sources.size) bus.disconnect();
    };
    source.start(at);
    source.stop(end + .006);
  }
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    const now = ctx.currentTime;
    bus.gain.setTargetAtTime(0, now, .003);
    for (const source of sources) source.stop(now + .018);
  };
}
