/** @typedef {import('../types.js').Call} Call */
/** @typedef {import('../types.js').Slip} Slip */
const desk = 'Ari · Day operator';
const bench = 'Len · Instrument technician';
const duty = 'Ren · Duty scientist';

// A routine file reaches the day crew in the archive. Watchlist slips reach the
// morning work queue. Only a wake reaches the duty scientist during the night.
const messages = {
  'brass-key': {
    author: bench,
    file: 'I filed the brass key ticket with your strip. Its three punched holes fit the three test pulses, so the morning bench was free for the next job.',
    watch: 'Your watch slip was on my bench at dawn. I pulled the technician’s key envelope, lined up the three holes and closed the job as a calibration.',
    wake: 'I took your call and asked for the key ticket. Its three punch times settled the question over the phone, and I logged the test before going back to bed.'
  },
  'carbon-copy': {
    author: desk,
    file: 'I came across the Juniper screen copy during morning filing. I labelled it as a replay and opened a watch slip for the three local peaks.',
    watch: 'Your watch slip sent me straight to Juniper’s empty spool. I kept one original under the three knocks and labelled the screen capture as a copy.',
    wake: 'Your call got me to the Juniper console during the shift. I followed its feed back to the hut, then left the original three peaks for daylight review.'
  },
  'saddle-triple': {
    author: desk,
    file: 'The courier’s reel reached me at first light. I found your strip in routine filing, matched the two gaps and called Ren with the two originals on my desk.',
    watch: 'I set the hut strip beside the courier’s reel as soon as the day desk opened. Ren got the three-peak match on the morning call.',
    wake: 'I answered while the outpost operator still had the reel mounted. We marked both clock brackets for the courier and kept the hut strip with my overnight call sheet.'
  },
  'reference-hold': {
    author: bench,
    file: 'I put your shelf strip behind the reference-bus ticket. The operator’s release time lands on the falling edge. One envelope now holds the whole bench test.',
    watch: 'I took the shelf off the morning watchlist and checked both switch times. The hold and release accounted for the block, so I returned it to the bench log.',
    wake: 'You reached me during the night. I asked the operator to read back the hold and release times, then signed the shelf off as the reference test.'
  },
  'shut-shutters': {
    author: desk,
    file: 'During morning filing I noticed the selector flag on Juniper’s strip. I relabelled that interval as a reference run and sent the unexplained hut shelf to the watch desk.',
    watch: 'I put your shelf in the follow-up tray at dawn. Juniper’s operator marked where the selector was on reference, leaving us one field strip to work from.',
    wake: 'I called the outpost on your page and checked its selector entry. The quiet ink belonged to its reference input. I handed the hut shelf to the day crew.'
  },
  'stalled-spool': {
    author: bench,
    file: 'The repeated frame surfaced in routine filing at dawn. I marked the affected drawer’s interval for review and pulled its source counter into the bench test.',
    watch: 'I took your watch slip to the bench at first light. The old drawer returned the same frame under a fresh time stamp, so I flagged its recorded interval.',
    wake: 'Your page got me to the drawer while it was still copying the old frame. I marked the last advancing counter and called the bench about the failing module.'
  },
  'roof-drive': {
    author: bench,
    file: 'I entered your strip with the roof counter sheet. The caretaker’s morning jog added one detent and one tooth to our reference example.',
    watch: 'Your watch slip made the roof my first morning stop. The caretaker jogged one detent on test loads, and I closed the slip with the extra tooth attached.',
    wake: 'I answered your page and compared peak times with the caretaker’s closures. I recorded the roof run that night and left one repeat jog for the morning bench.'
  },
  'unpaired-teeth': {
    author: desk,
    file: 'When I joined the outpost rolls at dawn, the hut’s teeth fell in the paper change. I reopened your filed strip and pencilled in the missing interval.',
    watch: 'I clipped your watch slip between Juniper’s old and new roll labels. The still roof counter narrowed the morning inquiry, and the source entry stays open.',
    wake: 'I took the night call and checked both outpost roll numbers. They leave a gap over the train. I passed the strip and the idle roof count to the day desk.'
  },
  'two-combs': {
    author: desk,
    file: 'I pulled the tooth train from the routine file when Juniper’s reel arrived at dawn. The matching first and last teeth went to Ren with my morning call.',
    watch: 'Your watch entry reserved the first turn at the light table. Once the two trains lined up, I called Ren from the day desk with both reel numbers.',
    wake: 'I got your page and asked each hut to mark its own first and last tooth. That overnight pair of bookmarks took the day crew straight to the two trains.'
  },
  'gate-cycle': {
    author: bench,
    file: 'I stapled your strip to the two gate-test entries during morning filing. Both blank intervals are now indexed alongside their contact times.',
    watch: 'Your slip brought the gate contacts onto my bench at dawn. I matched the opening and closing edges of both blanks, then closed the watch entry as a test.',
    wake: 'I picked up and asked for the gate contact record. It accounted for both blank intervals. I logged the test and released the night desk from the call.'
  },
  'unlogged-gap': {
    author: bench,
    file: 'The two blanks caught my eye in the morning file. The position logger was out for replacement, so I reopened the slip for a check of the local gate.',
    watch: 'I started the morning gate check from your watch entry. Fresh pulses passed, and I left the old dips open with a note about the missing position record.',
    wake: 'I answered and checked the replacement ticket for the position logger. The live path had recovered. I booked a daylight gate check and kept both original dips.'
  },
  'blind-gaps': {
    author: bench,
    file: 'I found the dropped pulse groups in the routine stack at dawn. I flagged the affected interval and compared the drawer’s readback with the spare on the bench.',
    watch: 'Your watch entry reached me at daybreak. I put the check train through both paths and marked the groups missing from the suspect drawer for the repair log.',
    wake: 'Your page got the missing groups onto my overnight log. I had the bench save the live jack trace beside the incomplete readback so the technician could test that drawer.'
  },
  'brush-noise': {
    author: bench,
    file: 'Your strip went into the winder’s service folder. I used its rough band as the reference for our morning test, then moved the winder out to the shed.',
    watch: 'Your watch entry was waiting beside the coil winder. I ran it on test loads at dawn, matched the rough band and closed the job after the move to the shed.',
    wake: 'You woke me with the rough strip. I checked the on-off repeat on test loads over the phone and wrote the work-shed move onto the morning bench sheet.'
  },
  'blind-saddle': {
    author: desk,
    file: 'I pulled your strip back out during morning filing. The Juniper mark spans a whole minute. I labelled that width on the paper and opened a watch entry.',
    watch: 'I followed your watch slip to the slow chart at dawn. I pencilled in both ends of its minute-wide mark and left the short rough patch open for follow-up.',
    wake: 'I took your call and asked Juniper for its fastest record. All we had was one minute-wide mark. I set both papers aside for the morning crew.'
  },
  'live-ground': {
    author: bench,
    file: 'The buried test marks turned up at dawn in the routine file. I flagged the affected drawer’s readings and traced the noise on the withdrawn module.',
    watch: 'I started with your noisy module at daybreak. I put its stored check beside the clean input-meter mark and labelled the interval that needs a recording-quality review.',
    wake: 'I answered your page and had the technician tag the unreliable stream on the spot. The clean meter check stayed with the module when it went to the bench.'
  },
  'delay-line': {
    author: bench,
    file: 'I filed the two arrivals under the bench’s single test pulse. Its return setting and the one-mark bypass check now sit on the same ticket.',
    watch: 'Your watch slip sent me to the return unit at dawn. I matched its delay to the gap and attached the single-mark bypass strip before closing the test entry.',
    wake: 'I picked up and asked for the first pulse’s ticket and the bypass result. Those accounted for the pair. I cleared the overnight call as a bench repeat.'
  },
  'offset-pair': {
    author: desk,
    file: 'I found the loose date block when I shelved Juniper’s roll at dawn. I took your pair out of routine filing and kept the possible matches together for review.',
    watch: 'Your note put both rolls on my morning table. I marked the ten-minute uncertainty across Juniper’s paper and left all the candidate pairs in the envelope.',
    wake: 'I took the night call and looked for a second clock bracket. The outpost timing still had a ten-minute window. I asked the day desk to keep every candidate pair.'
  },
  'paired-field': {
    author: desk,
    file: 'The morning envelope brought two original strips. I retrieved your routine entry, compared the clock brackets and rang Ren about the matching high and low arrivals.',
    watch: 'I opened your watch entry as soon as the envelope reached the day desk. I checked the two reel marks and brought the independently timed pair to Ren that morning.',
    wake: 'Your call reached me with both field inputs accounted for. I asked each operator to mark the high-low pair on the original reel for the handover envelope.'
  }
};

const general = {
  file: 'I entered your signed slip in the routine file when the day desk opened.',
  watch: 'Your slip was waiting in the morning follow-up tray. I put its recorded checks beside the station entry.',
  wake: 'I took the overnight call and logged your event for the day crew’s handover.'
};

/** @param {Slip} slip @param {Call} call @returns {{author: string, note: string}} */
export function crewReply(slip, call) {
  if (!Object.hasOwn(general, call)) throw new RangeError('Unknown signed disposition.');
  const incident = Object.hasOwn(messages, slip.storyKey) ? messages[slip.storyKey] : null;
  return {author: call === 'wake' ? duty : incident?.author ?? desk, note: incident?.[call] ?? general[call]};
}
