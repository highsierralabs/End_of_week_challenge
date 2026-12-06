// FROZEN contract (plan T00). Implemented by src/audio (plan T06):
//   createAudio(): AudioApi   in src/audio/audio.ts

export type Sound = 'click' | 'place' | 'find' | 'miss' | 'star' | 'dig' | 'page';

export interface AudioApi {
  /** call from a user gesture: browsers keep audio asleep until then */
  unlock(): void;
  setMuted(muted: boolean): void;
  /** one muon: a soft tick; callers may call often, the synth limits its own rate */
  tick(): void;
  play(sound: Sound): void;
  /** desert wind under everything */
  ambience(on: boolean): void;
  dispose(): void;
}
