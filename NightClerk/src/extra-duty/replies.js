const letters={
  'lamp-envelope':{
    file:'I tucked the lamp monitor ticket behind your strip in the hood envelope. The two centers give us a reference for the next checkout.',
    watch:'I took the lamp envelope off the watch shelf at dawn and matched both flash centers before closing it.',
    wake:'I picked up the phone and had the technician read both flash centers from the hood ticket. We filed the two capped marks during the shift.'
  },
  'borrowed-caps':{
    file:'I pulled the print out of routine filing when I saw “hut return” in its header. I opened a morning enquiry for the missing local peaks.',
    watch:'Your watch slip put the original hut strip on my desk. I kept the screen copy in its own sleeve so it could not acquire a second station name.',
    wake:'I checked the wire header on your night call. I kept the two papers apart and left the true heights for the morning bench.'
  },
  'range-stop':{
    file:'Both low marks were at the stops when I opened the routine file. I tagged the affected range interval for bench inspection at dawn.',
    watch:'Your watch entry brought the range ticket to me at shift change. I tagged the two capped low marks and asked for a range check.',
    wake:'Your page got me to the range bench that night. I tagged this interval and had the two low-level challenge cards kept with the drawer.'
  },
  'zero-cam':{
    file:'I attached your strip to the three-detent cam card and returned the checkout book to its shelf.',
    watch:'I checked each detent against your watch strip at first light. All three contacts fit, so I closed the morning entry.',
    wake:'On your call I had the night technician read out the two detents and the return. We closed the checkout with the cam card attached.'
  },
  'lifted-level':{
    file:'The surveyor’s last two cells were blank when I reviewed the routine file. I reopened the case and kept her first rack reading.',
    watch:'I took your slip to the surveyor at dawn. She could vouch for the first movement and marked where she had lifted the gauge.',
    wake:'I checked the level ticket during your call. I kept the unanswered pair of edges for the morning survey round.'
  },
  'second-stair':{
    file:'I found the two original edge lists in routine filing at dawn. I asked Juniper to preserve the reel with the bracketing clock marks.',
    watch:'Your watch slip reached me at dawn. I paired the original reels and entered all three edge times in the field log.',
    wake:'I answered your page and asked Juniper to set aside its running reel before the change of shift. We marked all three edges on both originals.'
  },
  'tap-hammer':{
    file:'I slid the signed strip under the rack tap card. Its first crest and rebound period are now in the checkout book together.',
    watch:'At dawn I took your watch strip to the rack and checked the hammer shoe ticket. We closed the entry against that checkout.',
    wake:'The night technician brought the shoe ticket to the phone when you paged. Its contact and rebound marks let us settle the call then.'
  },
  'late-bell':{
    file:'The shifted first crests caught my eye in routine filing. I put the two reels on the morning worklist as separate starts.',
    watch:'I took both originals from the watch shelf and marked the first crest on each. The two-cycle offset stayed on the day sheet.',
    wake:'I checked the two start marks with Juniper on your night call. I left the unpaired hut train for a daylight review.'
  },
  'loose-damper':{
    file:'The settling slips were in routine filing at dawn. I moved both late returns to the repair bench and marked the affected interval.',
    watch:'I picked up the two settling slips when the watch shelf opened. I had the live damping stage checked against the time limit.',
    wake:'Your page reached the bench that night. I marked the affected interval and kept both failed settling slips with the damping stage.'
  }
};

export function extraReply(slip,call) {
  if(!slip?.extraDuty || !Object.hasOwn(letters,slip.storyKey) || !['file','watch','wake'].includes(call)) return null;
  const author=call==='wake'?'Ren · Duty scientist':slip.expected==='watch'?'Ari · Day operator':'Len · Instrument technician';
  return {author,note:letters[slip.storyKey][call]};
}
