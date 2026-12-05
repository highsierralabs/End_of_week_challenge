// The clip recorder's failure paths (plan T32 Rev 3): a recorder that cannot be made or cannot
// start must give back everything the clip acquired (the copy loop's animation frame, the
// picture's own tracks) and must leave the borrowed sound track running. Node has no
// MediaRecorder, canvas or animation frames, so each is a small fake that counts what was done.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordClip } from '../../src/capture/clip';

class FakeTrack {
  stopped = 0;
  constructor(readonly kind: 'video' | 'audio') {}
  stop(): void {
    this.stopped++;
  }
}

class FakeStream {
  constructor(readonly tracks: FakeTrack[]) {}
  getTracks(): FakeTrack[] {
    return this.tracks;
  }
  getVideoTracks(): FakeTrack[] {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  getAudioTracks(): FakeTrack[] {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
}

/** Every video track any fake canvas handed out, to check each was stopped. */
let videoTracks: FakeTrack[] = [];

class FakeCanvas {
  constructor(public width: number, public height: number) {}
  getContext(): object {
    return { imageSmoothingQuality: 'low', drawImage: () => undefined };
  }
  captureStream(): FakeStream {
    const t = new FakeTrack('video');
    videoTracks.push(t);
    return new FakeStream([t]);
  }
}

type Failure = 'none' | 'construct' | 'start';
let failure: Failure = 'none';

class FakeRecorder {
  state = 'inactive';
  ondataavailable: unknown = null;
  onerror: unknown = null;
  onstop: unknown = null;
  static isTypeSupported(): boolean {
    return true;
  }
  constructor() {
    if (failure === 'construct') throw new Error('NotSupportedError: no encoder');
  }
  start(): void {
    if (failure === 'start') throw new Error('InvalidStateError: the stream has no live track');
    this.state = 'recording';
  }
  stop(): void {
    this.state = 'inactive';
    if (typeof this.onstop === 'function') (this.onstop as () => void)();
  }
}

let scheduled = 0;
let cancelled: number[] = [];

beforeEach(() => {
  videoTracks = [];
  scheduled = 0;
  cancelled = [];
  failure = 'none';
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('MediaStream', FakeStream);
  vi.stubGlobal('document', { createElement: () => new FakeCanvas(0, 0) });
  vi.stubGlobal('requestAnimationFrame', () => ++scheduled);
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    cancelled.push(id);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function request(width: number, height: number, audio: FakeStream | null) {
  return {
    source: new FakeCanvas(1280, 720) as unknown as HTMLCanvasElement,
    width,
    height,
    seconds: 5,
    fps: 30,
    audio: audio as unknown as MediaStream | null,
  };
}

describe('recordClip when the recorder fails', () => {
  it('a resized clip whose recorder fails to start cancels its copy loop and stops its own track, not the sound', async () => {
    failure = 'start';
    const sound = new FakeTrack('audio');
    await expect(recordClip(request(1920, 1080, new FakeStream([sound])))).rejects.toThrow();
    // Before the fix (2026-12-05): one frame scheduled, none cancelled, no track stopped.
    expect(scheduled).toBe(1);
    expect(cancelled).toEqual([1]);
    expect(videoTracks.length).toBe(1);
    expect(videoTracks[0]!.stopped).toBe(1);
    expect(sound.stopped).toBe(0);
  });

  it('a clip whose recorder cannot be made rejects and stops the picture track, not the sound', async () => {
    failure = 'construct';
    const sound = new FakeTrack('audio');
    const p = (() => {
      try {
        return recordClip(request(1920, 1080, new FakeStream([sound])));
      } catch (e) {
        // Before the fix the constructor's exception escaped synchronously.
        return Promise.reject(new Error(`threw synchronously: ${String(e)}`));
      }
    })();
    await expect(p).rejects.toThrow(/encoder/);
    expect(scheduled).toBe(0);
    expect(videoTracks.length).toBe(1);
    expect(videoTracks[0]!.stopped).toBe(1);
    expect(sound.stopped).toBe(0);
  });

  it('a clip of the picture own size whose recorder fails to start stops the picture track', async () => {
    failure = 'start';
    await expect(recordClip(request(1280, 720, null))).rejects.toThrow();
    expect(scheduled).toBe(0);
    expect(videoTracks.length).toBe(1);
    expect(videoTracks[0]!.stopped).toBe(1);
  });

  it('a clip that starts keeps its copy loop running and its tracks live until it stops', async () => {
    const sound = new FakeTrack('audio');
    const ctl = new AbortController();
    const p = recordClip({ ...request(1920, 1080, new FakeStream([sound])), signal: ctl.signal });
    expect(scheduled).toBe(1);
    expect(cancelled).toEqual([]);
    expect(videoTracks[0]!.stopped).toBe(0);
    ctl.abort();
    await expect(p).rejects.toThrow(/stopped/);
  });
});
