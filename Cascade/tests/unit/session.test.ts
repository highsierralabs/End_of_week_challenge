// The audio session. Safari's default Web Audio session is ambient, which the iPhone's silent
// switch mutes; enable() asks for 'playback' first, inside the Sound button's click, before the
// context is made. Node has no navigator.audioSession and no Web Audio, so only fakes can show
// the order here, and only an iPhone can show the sound.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { preferPlayback, Sonifier } from '../../src/audio/sonify';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('preferPlayback', () => {
  it('sets playback over auto, ambient or transient, and leaves playback alone', () => {
    for (const from of ['auto', 'ambient', 'transient', 'playback']) {
      let writes = 0;
      let type = from;
      const nav = {
        audioSession: {
          get type() { return type; },
          set type(v: string) { writes++; type = v; },
        },
      };
      preferPlayback(nav);
      expect(type).toBe('playback');
      expect(writes).toBe(from === 'playback' ? 0 : 1);
    }
  });

  it('does nothing, and never throws, with no navigator, no audioSession, or a session that refuses', () => {
    expect(() => preferPlayback(undefined)).not.toThrow();
    expect(() => preferPlayback(null)).not.toThrow();
    expect(() => preferPlayback({})).not.toThrow();
    const refusing = {
      audioSession: {
        get type() { return 'auto'; },
        set type(_v: string) { throw new TypeError('no'); },
      },
    };
    expect(() => preferPlayback(refusing)).not.toThrow();
  });
});

describe('enable() and the audio session', () => {
  // The fake context records the session type it was born into, then throws, so enable() stops
  // there and needs no fake audio graph.
  it('sets the session to playback before it constructs the AudioContext', async () => {
    const session = { type: 'auto' };
    const seen: string[] = [];
    vi.stubGlobal('navigator', { audioSession: session });
    vi.stubGlobal('window', {
      AudioContext: class {
        constructor() {
          seen.push(session.type);
          throw new Error('fake: stop here');
        }
      },
    });
    await expect(new Sonifier().enable()).rejects.toThrow('fake: stop here');
    expect(seen).toEqual(['playback']);
  });

  it('control: with no audioSession the context is still constructed, as on Chromium', async () => {
    let made = 0;
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('window', {
      AudioContext: class {
        constructor() {
          made++;
          throw new Error('fake: stop here');
        }
      },
    });
    await expect(new Sonifier().enable()).rejects.toThrow('fake: stop here');
    expect(made).toBe(1);
  });
});
