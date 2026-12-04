// The drum machine's parameter table: one group per lane in DRUM_LANES order, then the gated room,
// then the kit. Panels and the six kit presets (T12) are drawn from it.
// Before changing anything here, know that presets are records keyed by these ids and voiced
// against these ranges and meanings: renaming an id silently drops it from every saved kit, and
// moving a default changes the sound of every song that does not set it.

import { DRUM_LANE_LABELS, type DrumLane, type ParamSpec } from '../../contracts';

/** Level of a lane in dB; the bottom of the range is silence, as on the mixer. */
export const LEVEL_MIN_DB = -60;

function level(lane: DrumLane, def = 0): ParamSpec {
  return { id: `${lane}.level`, label: 'Level', group: DRUM_LANE_LABELS[lane], min: LEVEL_MIN_DB, max: 6, def, curve: 'lin', unit: 'dB', hint: 'Loudness of this drum. The bottom of the range is silence.' };
}

function pan(lane: DrumLane, def = 0): ParamSpec {
  return { id: `${lane}.pan`, label: 'Pan', group: DRUM_LANE_LABELS[lane], min: -1, max: 1, def, curve: 'lin', hint: 'Place this drum from left to right.' };
}

function spec(lane: DrumLane, name: string, label: string, min: number, max: number, def: number, curve: 'lin' | 'exp', unit: ParamSpec['unit'], hint: string): ParamSpec {
  return { id: `${lane}.${name}`, label, group: DRUM_LANE_LABELS[lane], min, max, def, curve, unit, hint };
}

function tone(lane: DrumLane, def: number, hint: string): ParamSpec {
  return spec(lane, 'tone', 'Tone', 0, 1, def, 'lin', '', hint);
}

function semitoneTune(lane: DrumLane, hint: string): ParamSpec {
  return spec(lane, 'tune', 'Tune', -12, 12, 0, 'lin', 'st', hint);
}

export const DRUM_PARAMS: readonly ParamSpec[] = [
  // Kick: a swept sine with a click, the drum everything else sits on.
  spec('kick', 'tune', 'Tune', 30, 120, 50, 'exp', 'Hz', 'The pitch the kick settles to: its low fundamental.'),
  spec('kick', 'punch', 'Punch', 0, 1, 0.55, 'lin', '', 'How far above the tune the pitch starts; more is a harder hit.'),
  spec('kick', 'sweep', 'Sweep', 6, 300, 40, 'exp', 'ms', 'How long the pitch takes to fall to the tune.'),
  spec('kick', 'decay', 'Decay', 0.08, 2, 0.6, 'exp', 's', 'How long the kick rings, to 60 dB down.'),
  spec('kick', 'click', 'Click', 0, 1, 0.4, 'lin', '', 'A short bright tick at the front of the hit.'),
  spec('kick', 'drive', 'Drive', 0, 1, 0.15, 'lin', '', 'Rounds the body over into saturation for a thicker, louder kick.'),
  level('kick'),
  pan('kick'),

  // Snare: two body tones and the noise of the wires.
  spec('snare', 'tune', 'Tune', 120, 400, 185, 'exp', 'Hz', 'Pitch of the lower of the two body tones.'),
  tone('snare', 0.5, 'Balance of body against wires: low is a tom-like thud, high is all rattle.'),
  spec('snare', 'snap', 'Snap', 0, 1, 0.55, 'lin', '', 'Brightness and attack of the wires.'),
  spec('snare', 'decay', 'Decay', 0.06, 1.2, 0.3, 'exp', 's', 'How long the wires ring, to 60 dB down.'),
  level('snare'),
  pan('snare'),

  // Clap: a few quick noise bursts and a tail.
  spec('clap', 'tone', 'Tone', 500, 3000, 1100, 'exp', 'Hz', 'Centre of the clap noise: low is hollow, high is thin.'),
  spec('clap', 'spread', 'Spread', 4, 25, 10, 'lin', 'ms', 'Time between the hands: short is tight, long is a crowd.'),
  spec('clap', 'decay', 'Decay', 0.08, 1.5, 0.35, 'exp', 's', 'Length of the tail after the bursts, to 60 dB down.'),
  level('clap', -1),
  pan('clap'),

  // Rim: a short resonant knock.
  spec('rim', 'tune', 'Tune', 800, 4000, 1700, 'exp', 'Hz', 'Pitch of the ring.'),
  spec('rim', 'decay', 'Decay', 0.01, 0.25, 0.05, 'exp', 's', 'How long the rim rings, to 60 dB down.'),
  tone('rim', 0.5, 'Amount of click against ring.'),
  level('rim', -2),
  pan('rim', -0.15),

  // Closed hat: the metallic oscillator bank, short.
  semitoneTune('hatClosed', 'Shifts the metal of the hat up or down.'),
  tone('hatClosed', 0.5, 'Darker to brighter.'),
  spec('hatClosed', 'decay', 'Decay', 0.015, 0.5, 0.07, 'exp', 's', 'How long the hat rings, to 60 dB down.'),
  level('hatClosed', -3),
  pan('hatClosed', 0.2),

  // Open hat: the same metal, long; the closed hat chokes it.
  semitoneTune('hatOpen', 'Shifts the metal of the hat up or down.'),
  tone('hatOpen', 0.5, 'Darker to brighter.'),
  spec('hatOpen', 'decay', 'Decay', 0.1, 2, 0.45, 'exp', 's', 'How long the hat rings, to 60 dB down. A closed hat cuts it short.'),
  level('hatOpen', -3),
  pan('hatOpen', 0.2),

  // Toms: swept sines with a touch of stick noise.
  spec('tomLow', 'tune', 'Tune', 45, 200, 82, 'exp', 'Hz', 'Pitch of the low tom.'),
  spec('tomLow', 'decay', 'Decay', 0.1, 2, 0.7, 'exp', 's', 'How long the tom rings, to 60 dB down.'),
  tone('tomLow', 0.3, 'Amount of stick noise in the attack.'),
  level('tomLow', -1),
  pan('tomLow', 0.3),
  spec('tomMid', 'tune', 'Tune', 60, 280, 120, 'exp', 'Hz', 'Pitch of the mid tom.'),
  spec('tomMid', 'decay', 'Decay', 0.1, 2, 0.6, 'exp', 's', 'How long the tom rings, to 60 dB down.'),
  tone('tomMid', 0.3, 'Amount of stick noise in the attack.'),
  level('tomMid', -1),
  pan('tomMid'),
  spec('tomHigh', 'tune', 'Tune', 80, 400, 170, 'exp', 'Hz', 'Pitch of the high tom.'),
  spec('tomHigh', 'decay', 'Decay', 0.1, 2, 0.5, 'exp', 's', 'How long the tom rings, to 60 dB down.'),
  tone('tomHigh', 0.3, 'Amount of stick noise in the attack.'),
  level('tomHigh', -1),
  pan('tomHigh', -0.3),

  // Cowbell: two squares through a band-pass.
  spec('cowbell', 'tune', 'Tune', 300, 1200, 545, 'exp', 'Hz', 'Pitch of the lower of the two tones.'),
  spec('cowbell', 'decay', 'Decay', 0.05, 1.5, 0.4, 'exp', 's', 'Length of the tail after the first clang, to 60 dB down.'),
  tone('cowbell', 0.4, 'Mellow to clanky.'),
  level('cowbell', -4),
  pan('cowbell', 0.15),

  // Crash and ride: the metal bank and noise, long.
  semitoneTune('crash', 'Shifts the metal of the cymbal up or down.'),
  spec('crash', 'decay', 'Decay', 0.5, 4.5, 2, 'exp', 's', 'How long the crash rings, to 60 dB down.'),
  tone('crash', 0.5, 'Darker to brighter.'),
  level('crash', -3),
  pan('crash', -0.3),
  semitoneTune('ride', 'Shifts the metal and the ping of the ride up or down.'),
  spec('ride', 'decay', 'Decay', 0.5, 4.5, 2.4, 'exp', 's', 'How long the ride rings, to 60 dB down.'),
  tone('ride', 0.5, 'Wash against ping: low is a washy cymbal, high is a clear bell.'),
  level('ride', -3),
  pan('ride', 0.3),

  // The gated room, fed by the snare, the clap and the toms.
  { id: 'room.size', label: 'Size', group: 'Room', min: 0, max: 1, def: 0.55, curve: 'lin', hint: 'Small booth to big hall.' },
  { id: 'room.gate', label: 'Gate', group: 'Room', min: 40, max: 1000, def: 300, curve: 'exp', unit: 'ms', hint: 'How long the room rings before the gate shuts it. At the top the gate stays open.' },
  { id: 'room.level', label: 'Level', group: 'Room', min: LEVEL_MIN_DB, max: 6, def: -2, curve: 'lin', unit: 'dB', hint: 'Loudness of the room. The bottom of the range turns it off.' },
  { id: 'room.snare', label: 'Snare send', group: 'Room', min: 0, max: 1, def: 0.3, curve: 'lin', hint: 'How much of the snare goes into the room.' },
  { id: 'room.clap', label: 'Clap send', group: 'Room', min: 0, max: 1, def: 0.2, curve: 'lin', hint: 'How much of the clap goes into the room.' },
  { id: 'room.toms', label: 'Toms send', group: 'Room', min: 0, max: 1, def: 0.2, curve: 'lin', hint: 'How much of the toms goes into the room.' },

  // The whole kit.
  { id: 'kit.drive', label: 'Drive', group: 'Kit', min: 0, max: 1, def: 0, curve: 'lin', hint: 'Gentle saturation of the whole kit.' },
  { id: 'kit.gain', label: 'Gain', group: 'Kit', min: -24, max: 6, def: 0, curve: 'lin', unit: 'dB', hint: 'Output level of the whole kit.' },
];
