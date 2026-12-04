// Each row is a sealed incident reconstruction from the fictional Sable Ridge day crew.
// Within each shape, very similar visible strips can support different dispositions.
const remote = (value, result) => ({id:'outpost', label:'Outpost strip', instrument:'Juniper hut', value, result});
const clock = (value, result) => ({id:'clock', label:'Clock ledger', instrument:'Timing rack', value, result});
const work = (value, result) => ({id:'service', label:'Service log', instrument:'Service book', value, result});
const health = (value, result) => ({id:'health', label:'Health check', instrument:'Test bench', value, result});

export const ledger = {
  knocks: [
    {
      key:'brass-key', expected:'file',
      checks:[
        remote('Quiet strip','Juniper’s battery recorder ran through the whole window. Its paper carries only the usual reference marks.'),
        clock('Clocks aligned','The hut clock and Juniper’s portable clock agreed on the comparison marks bracketing the event.'),
        work('Key strip attached','A technician keyed three pulses into the shared test socket. Her punched ticket records all three at the same times as the drawer strip.'),
        health('Live response','Both heads drew their own calibration marks when the bench switched the shared socket out of circuit.')
      ],
      finding:'The technician returned the brass test key with a three-hole ticket tucked into its envelope. The holes line up with the three marks on the strip.',
      decisive:'The service ticket supplies the time, spacing and path into both heads. The quiet outpost is a cross-check.'
    },
    {
      key:'carbon-copy', expected:'watch',
      checks:[
        remote('Three on screen','The Juniper console shows three matching peaks. The paper spool beside it is empty. Its last local mark came before this window.'),
        clock('Hut replay','The source ledger says the Juniper screen fell back to the main hut feed when its paper drive stopped. Both displayed records came from this desk.'),
        work('No injection','The calibration key remained in its seal for this window. The duty book accounts for every scheduled test.'),
        health('Heads responding','Both local heads pass their separate response checks. Juniper’s drive restarted after the event. No independent strip survives for these peaks.')
      ],
      finding:'The day crew found a good signal in the main hut file and a second copy of that file at Juniper. The origin of the three peaks remains open.',
      decisive:'The source ledger turns apparent confirmation into a replay. Healthy heads today cannot supply an independent record of last night.'
    },
    {
      key:'saddle-triple', expected:'wake',
      checks:[
        remote('Three ink marks','Juniper’s wind-up paper drive caught three peaks. The gaps match those on the hut strip, and the outpost’s own timing marks bracket the group.'),
        clock('Separate clocks','Juniper stamped its own reel. Calibration marks on both sides of the event align its time window with the main hut.'),
        work('Test key sealed','The test socket was sealed throughout the window. No station service ran on either side of the saddle.'),
        health('Two live paths','With the radio link open, a test at Juniper marks only its paper. A test in the hut marks only the local recorder. Both paths respond.')
      ],
      finding:'Juniper sent its original strip over the saddle at first light. Beside the hut roll, both gaps between the three arrivals agree.',
      decisive:'The local Juniper reel, the clock brackets and the separate signal paths support an unexplained event at two stations. The source is still unknown.'
    }
  ],
  shelf: [
    {
      key:'reference-hold', expected:'file',
      checks:[
        remote('Level on paper','Juniper’s received strip stays level. Its input selector and comparison marks are unlisted.'),
        clock('Edges aligned','The rise and fall both fall within the narrow time brackets of the bench switching log.'),
        work('Hold test','The bench operator held the reference bus high, then let go. The start and release entered in the switching log bracket the entire shelf on the strip.'),
        health('Reference released','The bus is back at its running setting. Both heads show normal responses to separate check pulses.')
      ],
      finding:'The rectangular block was the bench operator holding the reference bus. The release time accounts for the falling edge.',
      decisive:'The log records both edges of a known injection, and the live heads recovered when it ended.'
    },
    {
      key:'shut-shutters', expected:'watch',
      checks:[
        remote('Reference selected','Juniper’s input selector connected the recorder to a steady test reference during this window. The outpost field pickup was disconnected.'),
        clock('Separate timing','Both clocks stayed in step through the check. The outpost selector’s reference flag covers this entire interval.'),
        work('Local bench idle','There was no hold command or recorded service at the main hut. Juniper’s input selector affects only the outpost.'),
        health('Running again','Both local heads respond now and have drawn an ordinary baseline since the shelf fell.')
      ],
      finding:'The main hut has a complete unexplained shelf. Juniper’s quiet line came from its test reference.',
      decisive:'A recorder connected to a test reference provides no observation of the field. The hut recovered, leaving a case for the day crew.'
    },
    {
      key:'stalled-spool', expected:'wake',
      checks:[
        remote('Live comparison','Juniper’s independent strip continues to advance. New check marks appear there when requested.'),
        clock('Repeated frame','The wall clock advances. The main drawer keeps stamping this same rise and fall with fresh display times; the source frame counter never advances.'),
        work('No hold ordered','The reference switch is released. The bench book has no command to repeat or hold a frame.'),
        health('No new samples','Technician’s check pulses reach the independent test jack. Three fresh readbacks from the main store still return the old frame.')
      ],
      finding:'The drawer had been handing out time-stamped copies of its last good frame. Bench tests on the withdrawn drawer confirmed its frozen frame counter.',
      decisive:'A frozen source counter and test pulses missing from new readbacks establish an ongoing loss of data. A working outpost cannot restore the main hut’s missing samples.'
    }
  ],
  comb: [
    {
      key:'roof-drive', expected:'file',
      checks:[
        remote('Clear at Juniper','The outpost spool ran locally throughout the window and carries no train of teeth.'),
        clock('Drive ticks aligned','The roof contact counter and the recorder agree for each tooth, including the instant the teeth stop.'),
        work('Roof indexed','The caretaker jogged the metal roof through its detents. The independent roof contact strip has one closure for each recorder peak.'),
        health('Repeat matched','With the heads on their test loads, one jog of the roof reproduces a single tooth. The lines settle when the motor stops.')
      ],
      finding:'The caretaker ran the roof through one more detent at dawn. It put one more tooth in the hut strip, even with the field heads on test loads.',
      decisive:'Both the counted closures and a controlled repeat tie the teeth to the local roof drive.'
    },
    {
      key:'unpaired-teeth', expected:'watch',
      checks:[
        remote('Paper between rolls','Juniper’s chart ran out just before this strip. The new roll begins after its last tooth.'),
        clock('Main clock steady','The main clock kept its comparison marks. Juniper has no observation between the two roll numbers.'),
        work('Drive idle','The roof contact counter did not advance. Its last run was earlier, and the service book shows no pulser command in this window.'),
        health('Normal after train','Fresh checks return through both heads. The train ended on the saved strip and has not repeated on the new roll.')
      ],
      finding:'A paper change at Juniper left the hut’s run of teeth without a witness. The roof counter rules out that familiar source but supplies no new one.',
      decisive:'Regular spacing suggests a mechanism. With a quiet drive and a missing remote strip it is a lead for dawn, not a demonstrated local cause.'
    },
    {
      key:'two-combs', expected:'wake',
      checks:[
        remote('Matching tooth train','Juniper’s original reel has the same tooth count, spacing, start and stop. Its field input stayed connected for the whole run.'),
        clock('Independent reels','The outpost’s own clock marks bracket its train. Comparison marks place both trains in the same window. Neither recorder was in relay mode.'),
        work('Drives parked','Both drive counters stayed still. No reference injection, common test or scheduled switching appears in either hut book.'),
        health('Separate inputs','Each test switch draws a tooth only on its own recorder. The other station stays quiet.')
      ],
      finding:'The day crew laid the independently timed strips over a light table. Even their first and last teeth lined up.',
      decisive:'Regular spacing alone cannot identify a machine. Two separate field records agree in count and time, and the service logs leave the event unexplained.'
    }
  ],
  notch: [
    {
      key:'gate-cycle', expected:'file',
      checks:[
        remote('Reference intact','Juniper’s local reference continued through both gaps.'),
        clock('Contacts timed','Both drops fall inside the narrow start and end brackets recorded by the main rack’s gate contacts.'),
        work('Two gate tests','The bench sheet calls for two brief blanks of the common reference. The gate’s contact record matches the two blank intervals.'),
        health('Gate reopened','Fresh pulses pass through both heads. The gate is open on its separate position indicator.')
      ],
      finding:'Two deliberate gate closures removed the steady reference. The contact record and missing sections agree at both edges.',
      decisive:'A documented shared gate accounts for both channels, with independent contact timing and a verified return to service.'
    },
    {
      key:'unlogged-gap', expected:'watch',
      checks:[
        remote('No matching dip','Juniper’s local reference stayed in place. Its independent strip shows no gaps.'),
        clock('Clocks steady','There was no loss of clock marks. The outpost strip covers the complete time window.'),
        work('No gate ticket','The local reference gate should have stayed open. Its position logger was being replaced, so there is no record of whether it actually moved.'),
        health('Path restored','New pulses pass through both channels. The steady reference is present after the two short gaps.')
      ],
      finding:'The day crew could reproduce neither dip. The position logger was on the bench, leaving the gate’s movement during the event unknown.',
      decisive:'Juniper kept its own test reference steady. That paper cannot tell us whether the hut gate moved. The hut passes fresh pulses again, and the two earlier gaps remain open.'
    },
    {
      key:'blind-gaps', expected:'wake',
      checks:[
        remote('Spare path clear','Juniper’s separate test source makes a mark on every beat. Its paper drive continues to advance.'),
        clock('No missing ticks','The hut’s separate clock lane carries every timing tick through the two reference gaps.'),
        work('Reference required','The main reference is supposed to run all night. No one ordered a blank. The gate indicator still reads open.'),
        health('Still dropping','Two new checks at the independent test jack show a pulse on every beat. In the stored data the main hut keeps losing whole groups of those same pulses.')
      ],
      finding:'The bench kept its check train running during the day crew’s side-by-side readback. The spare stored every group that the main path lost.',
      decisive:'Live input and missing stored checks verify that the loss is continuing. Waiting until dawn would cost further observations.'
    }
  ],
  rough: [
    {
      key:'brush-noise', expected:'file',
      checks:[
        remote('Smooth strip','The independent outpost line remains smooth through the patch.'),
        clock('Start and stop agree','The bench motor’s switch strip brackets the entire rough band.'),
        work('Winder running','A technician ran the old coil winder beside the recorder. Its power contact was logged on a separate circuit.'),
        health('Winder repeat','On test loads, running the winder makes the rough band return. The line smooths out as soon as it stops.')
      ],
      finding:'The bench winder put a ragged band on the strip even when the heads were on test loads. The morning crew moved it to the work shed.',
      decisive:'A before-and-after repeat on test loads identifies a local source independent of anything the heads saw in the field.'
    },
    {
      key:'blind-saddle', expected:'watch',
      checks:[
        remote('One broad swath','Juniper’s fast recorder was out for service. Its slow paper covers an entire minute with each mark; one such mark rose that minute.'),
        clock('Minute only','The fast times at the main hut are sound. Juniper’s single minute mark cannot place its rise inside this short strip.'),
        work('Bench quiet','The winder and the common pulser were both off. No logged work explains the rough band.'),
        health('Lines settled','New test pulses come back clean. The rough patch ended, and the hut baseline has stayed steady.')
      ],
      finding:'A dark mark on the outpost’s slow paper overlaps the minute, but cannot locate its rise inside the hut’s brief rough patch.',
      decisive:'The outpost timing is too coarse to support a match. The temporary excursion deserves a follow-up in daylight.'
    },
    {
      key:'live-ground', expected:'wake',
      checks:[
        remote('Outpost clear','Juniper’s independent recorder reads its steady reference and returns clean test marks.'),
        clock('Live frames','The hut source counter advances. Each new test produces a fresh rough patch, with distinct times.'),
        work('Bench at rest','The winder was locked out before dusk. The common reference should be steady until morning.'),
        health('Reference obscured','On the main recorder, fresh test loads still show broad noise that hides each known input mark. A separate meter at the input sees the marks clearly.')
      ],
      finding:'The hut input was readable at the spare meter, while the stored stream kept burying the check marks. The day crew traced the noise to the withdrawn recording module.',
      decisive:'A clean independent meter and repeated failed reference reads show an ongoing inability to record the main heads.'
    }
  ],
  echo: [
    {
      key:'delay-line', expected:'file',
      checks:[
        remote('One mark apiece','Juniper’s local service strip carries its ordinary single calibration ticks throughout this interval.'),
        clock('Pair delay matches','The two arrivals fall one delay setting apart on the bench’s clocked return unit.'),
        work('Single test input','The bench ticket records one test pulse at the first peak. The shared return unit was set to add an attenuated copy after a programmed wait.'),
        health('Pair reproduced','One test pulse through the clocked return unit makes the pair again. In bypass the same input makes one mark.')
      ],
      finding:'The bench ticket accounted for the first pulse. The return unit made the second one on both the hut strip and the technician’s repeat test.',
      decisive:'A recorded test pulse, a matching delay setting and the bypass check account for both arrivals.'
    },
    {
      key:'offset-pair', expected:'watch',
      checks:[
        remote('Pair on local paper','Juniper’s paper also has a large and a small mark, but its date block is loose. Only one clock comparison survives on that roll.'),
        clock('Window unresolved','The outpost roll could fall anywhere in a ten-minute span. Several pairs appear on it. No clock mark pins one pair to this short hut window.'),
        work('Return unit bypassed','The timed return unit stayed in bypass. No work order enabled its echo function.'),
        health('Normal readback','Both stations draw single checks on demand again. The tests cannot supply the missing time bracket for the stored paper.')
      ],
      finding:'The outpost had pairs to spare and no way to date one to the hut’s strip. The morning crew kept both rolls for comparison.',
      decisive:'Similar shapes without a bounded time match cannot provide independent confirmation. A local explanation was not established.'
    },
    {
      key:'paired-field', expected:'wake',
      checks:[
        remote('Pair on original reel','Juniper’s paper has a high mark followed by a smaller one at the same spacing. The selector stayed on the field input.'),
        clock('Time bracket holds','Independent marks before and after the pair bound Juniper’s time to the main hut window. The two reels carry distinct serial marks from their separate drives.'),
        work('Separate field inputs','The radio only carried the time comparison. The test socket at each station was sealed; no common signal was fed to the heads.'),
        health('Single test marks','A single check at either recorder makes one clean mark locally. Neither check produces a delayed echo or a mark on the other reel.')
      ],
      finding:'The handover envelope holds both original strips. Each has one high and one low arrival in the same small window, on separate field inputs.',
      decisive:'The independently timed pair and the isolated signal paths support a real shared observation. Neither strip identifies its origin.'
    }
  ]
};
