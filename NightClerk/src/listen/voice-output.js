import {captureTime, channelWeights, renderVoices} from './signal.js';

/** The buffer timeline is wall time. Its envelope is stretched for slow replay,
 * while the pitches that distinguish the channels stay fixed. */
export function startVoices(context, slip, rate, mode, readOffsetMs,segment=null) {
  const voices = renderVoices(slip, context.sampleRate, rate,segment);
  const buffer = context.createBuffer(2, voices[0].length, context.sampleRate);
  voices.forEach((voice,i)=>buffer.copyToChannel(voice,i));
  const source = context.createBufferSource();
  source.buffer = buffer;
  const split = context.createChannelSplitter(2);
  source.connect(split);
  const gains = channelWeights(mode).map((weight,i)=>{
    const gain = context.createGain();
    gain.gain.value = weight;
    split.connect(gain,i);
    gain.connect(context.destination);
    return gain;
  });
  // Rendering can take longer than a frame. Read the transport after the buffer
  // and nodes exist, just before starting this exact segment of the waveform.
  const offset = readOffsetMs();
  const epoch = context.currentTime;
  const end=segment?.endMs??slip.durationMs;
  if(segment) source.start(epoch,(offset-segment.startMs)/(1000*rate),(end-offset)/(1000*rate));
  else source.start(epoch,offset/(1000*rate));
  return {
    timeMs:()=>captureTime(offset,epoch*1000,context.currentTime*1000,rate,end),
    mix(nextMode) {
      const weights=channelWeights(nextMode), now=context.currentTime;
      gains.forEach((gain,i)=>{
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(weights[i],now,.004);
      });
    },
    disconnect() {
      source.stop();
      source.disconnect();
      split.disconnect();
      gains.forEach(gain=>gain.disconnect());
    }
  };
}
