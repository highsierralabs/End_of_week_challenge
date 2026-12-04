// All amplitudes are recorder fractions. Sable Ridge time is fictional station time.
const SIZE = 384;
const between = (random, low, high) => low + random() * (high - low);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const oneOf = (random, list) => list[Math.floor(random() * list.length)];

function pulse(t, at, height, width) {
  // A narrow leading edge and a slower release let a close pair remain readable.
  const d = (t - at) / width;
  return d < 0 ? height * Math.exp(-2 * d * d) : height * Math.exp(-1.15 * d);
}

function smoothWindow(t, start, end, edge) {
  const smooth = x => {
    const f = clamp(x, 0, 1);
    return f * f * (3 - 2 * f);
  };
  return smooth((t - start) / edge) * smooth((end - t) / edge);
}

const descriptions = {
  knocks: {
    titles: ['Three knocks', 'A broken cadence', 'The third arrival'],
    entry: 'The strip drawer opened on a short run of peaks. Both heads feed the main hut. Juniper, across the saddle, has a paper drive and a relay screen.'
  },
  shelf: {
    titles: ['A shelf on the strip', 'Held above baseline', 'The long landing'],
    entry: 'Both pens rose and held near a new level. The automatic drawer kept the rise and the return on one strip.'
  },
  comb: {
    titles: ['Evenly spaced teeth', 'The small procession', 'Clockwork marks'],
    entry: 'A line of narrow marks set off the burst latch. The interval looks regular enough to check against the station machinery.'
  },
  notch: {
    titles: ['Two bites in the line', 'The missing ink', 'A break in the carrier'],
    entry: 'The heads were running on their steady reference level when two short gaps appeared. The recorder saved the interval on either side.'
  },
  rough: {
    titles: ['A rough patch', 'Fuzz in the margin', 'The restless pen'],
    entry: 'A patch of quick fluctuations crossed the recorder. The rest of the strip sits close to its usual quiet line.'
  },
  echo: {
    titles: ['The smaller twin', 'A mark and its shadow', 'The second knock'],
    entry: 'The drawer caught one high peak with a smaller partner close behind. Both heads were selected on the station recorder.'
  }
};

export const shapeNames = Object.keys(descriptions);

// Pulse families have a quiet floor below 0.14 and distinct peaks above 0.29.
// Keep the highest recorded sample in each excursion above the discriminator.
export function pulseIndices(samples) {
  const peaks = [];
  let highest = -1;
  for (let i=0;i<samples.length;i++) {
    if (samples[i]>=0.29) {
      if (highest<0 || samples[i]>samples[highest]) highest=i;
    } else if (highest>=0) {
      peaks.push(highest);
      highest=-1;
    }
  }
  if (highest>=0) peaks.push(highest);
  return peaks;
}

export function peakGapsMs(channel, durationMs) {
  const indices = pulseIndices(channel.samples);
  const sampleMs = durationMs/(channel.samples.length-1);
  return indices.slice(1).map((next,i)=>Math.round((next-indices[i])*sampleMs));
}

/** Construct one trace and derive its displayed dimensions from the actual samples. */
export function makeTrace(shape, random) {
  const durationMs = oneOf(random,[800,1000,1200,1600,2000]);
  const mid = between(random,0.43,0.58);
  const gain = between(random,0.73,0.91);
  const lag = between(random,-0.006,0.008);
  const beat = between(random,0.074,0.095);
  const count = Math.floor(between(random,5,9));
  const width = between(random,0.009,0.018);
  const first = between(random,0.20,0.27);
  const third = between(random,0.69,0.78);
  const ratio = between(random,0.44,0.65);
  const start = between(random,0.25,0.37);
  const end = between(random,0.65,0.75);
  const slowPhase = between(random,0,2*Math.PI);
  let narrative;
  let signalAt;
  let base = 0.105;
  switch (shape) {
    case 'knocks':
      signalAt = t => pulse(t,first,0.70,width) + pulse(t,mid,0.47,width*0.8)
        + pulse(t,third,0.77,width*1.2);
      break;
    case 'shelf':
      narrative = 'Both strips climb to a broad shelf, then return to baseline.';
      signalAt = t => 0.65 * smoothWindow(t,start,end,0.023)
        + 0.08 * pulse(t,start+0.025,1,0.014);
      break;
    case 'comb':
      narrative = count + ' narrow peaks recur about every ' + Math.round(beat * durationMs) + ' ms.';
      signalAt = t => {
        let height = 0;
        for(let i=0;i<count;i++) height += pulse(t,first+i*beat,0.62+0.08*Math.sin(i+slowPhase),width*0.65);
        return height;
      };
      break;
    case 'notch':
      base = 0.71;
      narrative = 'The steady reference line dips twice on each strip.';
      signalAt = t => -0.57 * smoothWindow(t,mid-0.18,mid-0.11,0.009)
        - 0.61 * smoothWindow(t,mid+0.04,mid+0.15,0.014);
      break;
    case 'rough':
      narrative = 'A compact band of irregular rises and falls sits between two quiet stretches.';
      signalAt = t => smoothWindow(t,start,end,0.05) *
        (0.29 + 0.13*Math.sin(134*t+slowPhase) + 0.09*Math.sin(387*t)
          + 0.07*Math.sin(651*t+slowPhase) + 0.05*Math.sin(1023*t));
      break;
    case 'echo':
      signalAt = t => pulse(t,mid-0.05,0.77,width) + pulse(t,mid-0.05+beat,0.77*ratio,width*0.85);
      break;
    default:
      throw new RangeError('Unknown strip shape');
  }
  function sample(channelGain, channelLag) {
    const phase = between(random,0,2*Math.PI);
    return Array.from({length:SIZE}, (_,i) => {
      const t = i / (SIZE-1);
      const noise = 0.019*(random()-0.5) + 0.006*Math.sin(48*t+phase);
      const value = base + channelGain * signalAt(t-channelLag) + noise;
      return Math.round(1000*clamp(value,0,1))/1000;
    });
  }
  /** @type {[import('../types.js').Channel,import('../types.js').Channel]} */
  const channels = [
    {id:'north',label:'North head',samples:sample(1,0)},
    {id:'south',label:'South head',samples:sample(gain,lag)}
  ];
  if (shape === 'knocks' || shape === 'echo') {
    const gaps = peakGapsMs(channels[0],durationMs);
    narrative = shape === 'knocks'
      ? 'Three peaks rise from each strip. North peak gaps measure '+gaps[0]+' ms and '+gaps[1]+' ms.'
      : 'On the North strip a smaller peak follows the high one by '+gaps[0]+' ms.';
  }
  const percent = value => Math.round(value*100) + '%';
  const ranges = channels.map(({label,samples}) =>
    label + ' spans ' + percent(Math.min(...samples)) + '–' + percent(Math.max(...samples)));
  const copy = descriptions[shape];
  return {
    title:oneOf(random,copy.titles),entry:copy.entry,durationMs,channels,
    traceNote:narrative+' '+ranges.join('. ')+ ' of recorder scale.'
  };
}
