// "Save picture": the file name, what the picture says, and that the download goes out as a PNG.
import { h, render } from 'preact';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DetectorImage, Placement } from '../../src/contracts';
import { createStore, type MuonStore } from '../../src/game/store';
import type { App as AppComponent } from '../../src/ui/App';
import {
  pageEnv, PICTURE_HEIGHT, PICTURE_WIDTH, pictureFileName, renderPicture, savePicture, SITE_URL, type PictureSpec, type SaveEnv,
} from '../../src/ui/savepic';
import { truthFor } from '../../src/ui/truth';
import { rig } from '../game/fixtures';
import { button, find, install, later, type FakeElement } from './fakedom';

const BINS = 32;
const placement: Placement = { id: 'A', padId: 'p1', position: [0, 0, 0], azimuthDeg: 90, tiltDeg: 0, size: 'standard' };

function image(days = 7): DetectorImage {
  const n = BINS * BINS;
  return {
    detectorId: 'A', bins: BINS, uMax: 1.25, days, total: 2_700_000,
    counts: new Float32Array(n).fill(100), expected: new Float32Array(n).fill(90), sigma: new Float32Array(n).fill(1.5),
    opacity: new Float32Array(n).fill(50), impliedOpacity: new Float32Array(n).fill(40),
  };
}

const spec = (patch: Partial<PictureSpec> = {}): PictureSpec => ({
  image: image(), placement, mode: 'sigma', density: 2.2, rock: 'limestone', peaks: [], truth: null,
  title: 'The test block', place: null, spot: 'Trench, middle', ...patch,
});

/** a context that writes down the words and the blocks it was asked to paint */
function recorder() {
  const texts: string[] = [];
  const calls: Record<string, number> = {};
  const ctx = new Proxy({}, {
    get: (_t, name: string) => {
      if (name === 'measureText') return (text: string) => ({ width: text.length * 8 });
      if (name === 'createLinearGradient') return () => ({ addColorStop: () => undefined });
      return (...args: unknown[]): void => {
        calls[name] = (calls[name] ?? 0) + 1;
        if (name === 'fillText') texts.push(String(args[0]));
      };
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, calls };
}

describe('the file name', () => {
  it('says the game, the level and the day', () => {
    expect(pictureFileName('test-block', 7, null)).toBe('muon-hunt-test-block-day7.png');
    expect(pictureFileName('big-void', 120, null)).toBe('muon-hunt-big-void-day120.png');
  });

  it('adds the telescope when there is more than one', () => {
    expect(pictureFileName('test-block', 7, 'B')).toBe('muon-hunt-test-block-day7-b.png');
  });

  it('is plain for a lab, a daily hunt and a challenge, and never carries a link', () => {
    expect(pictureFileName('lab:block', 2, null)).toBe('muon-hunt-lab-block-day2.png');
    expect(pictureFileName('daily-2026-12-05', 3, null)).toBe('muon-hunt-daily-2026-12-05-day3.png');
    const name = pictureFileName(`challenge-eyJ2IjoxLCJzIjoiYmxvY2sifQ${'x'.repeat(200)}`, 3, 'A');
    expect(name).toBe('muon-hunt-challenge-day3-a.png');
  });

  it('survives odd input', () => {
    expect(pictureFileName('', 1.6, null)).toBe('muon-hunt-picture-day2.png');
    expect(pictureFileName('A B/C?*', -4, null)).toBe('muon-hunt-a-b-c-day0.png');
    expect(pictureFileName('x'.repeat(300), 1, null).length).toBeLessThan(80);
  });
});

describe('the picture', () => {
  it('is large, with the header, the legend and the footer in words', () => {
    expect(PICTURE_WIDTH).toBeGreaterThanOrEqual(1024);
    expect(PICTURE_HEIGHT).toBeGreaterThan(PICTURE_WIDTH);
    const { ctx, texts, calls } = recorder();
    renderPicture(ctx, spec());
    const all = texts.join('\n');
    expect(texts).toContain('Muon Hunt');
    expect(texts).toContain('The test block');
    expect(all).toContain('Telescope A, Trench, middle · 7 days · 2.7 million muons counted');
    expect(all).toContain('Excess picture.');
    expect(texts).toContain('−6σ denser');
    expect(texts).toContain('as expected');
    expect(texts).toContain('emptier +6σ');
    expect(texts).toContain(SITE_URL);
    // N, E, S, W as on the page, for a telescope that looks straight up
    for (const letter of ['N', 'E', 'S', 'W']) expect(texts).toContain(letter);
    // every square is a block of its own: one fill per bin at least
    expect(calls.fillRect).toBeGreaterThan(BINS * BINS);
  });

  it('names the level and the place, the mode, and the day it shows', () => {
    const { ctx, texts } = recorder();
    renderPicture(ctx, spec({ title: 'Challenge: Where is my room?', place: 'The test block', mode: 'thickness', image: image(3) }));
    const all = texts.join('\n');
    expect(texts).toContain('Challenge: Where is my room? · The test block');
    expect(all).toContain('3 days');
    expect(all).toContain('Rock depth picture.');
    expect(texts).toContain('meters of limestone');
  });

  it('says what the outlines are only when they are there, and lists only what is drawn', () => {
    const plain = recorder();
    renderPicture(plain.ctx, spec());
    expect(plain.texts.join('\n')).not.toContain('where it really was');
    const body = { id: 'room', material: 'air' as const, shape: { kind: 'box' as const, center: [3, 18, -1] as [number, number, number], size: [2, 2, 2] as [number, number, number] } };
    const drawn = recorder();
    renderPicture(drawn.ctx, spec({ truth: truthFor(placement, 1.25, [body], 'room', false, [3, 18, -1]) }));
    expect(drawn.texts.join('\n')).toContain('long dashes: where it really was · cross: your marker');
    // the marker was outside this picture: no cross is drawn, so none is listed
    const off = recorder();
    renderPicture(off.ctx, spec({ truth: truthFor(placement, 1.25, [body], 'room', false, [300, 18, -1]) }));
    expect(off.texts.join('\n')).toContain('long dashes: where it really was');
    expect(off.texts.join('\n')).not.toContain('your marker');
    // nothing hidden is in view either
    const none = recorder();
    renderPicture(none.ctx, spec({ truth: { marks: [], cross: null } }));
    expect(none.texts.join('\n')).toContain('lies outside this telescope');
    // no text of the outlines is painted on the picture itself
    expect(drawn.texts).not.toContain('also hidden');
  });

  it('paints the picture and the outlines inside its square only: nothing reaches the header (a clip comes first)', () => {
    const body = { id: 'room', material: 'air' as const, shape: { kind: 'box' as const, center: [0, 3, 0] as [number, number, number], size: [2, 2, 2] as [number, number, number] } };
    const order: string[] = [];
    const ctx = new Proxy({}, {
      get: (_t, name: string) => {
        if (name === 'measureText') return (text: string) => ({ width: text.length * 8 });
        if (name === 'createLinearGradient') return () => ({ addColorStop: () => undefined });
        return (): void => void order.push(name);
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    renderPicture(ctx, spec({ truth: truthFor(placement, 1.25, [body], 'room', false, null) }));
    const translate = order.indexOf('translate');
    const clip = order.indexOf('clip', translate);
    expect(translate).toBeGreaterThan(-1);
    expect(clip).toBeGreaterThan(translate);
    // from the translate to the clip, nothing is painted
    expect(order.slice(translate, clip).some((c) => c === 'fillRect' || c === 'stroke' || c === 'fillText')).toBe(false);
    // and the outlines of a body that fills the whole view were drawn after the clip
    expect(order.slice(clip).includes('stroke')).toBe(true);
  });
});

describe('saving', () => {
  function env(options: { context?: boolean; blob?: boolean } = {}) {
    const downloads: Array<{ blob: Blob; name: string }> = [];
    const sizes: number[][] = [];
    const rec = recorder();
    const fake: SaveEnv = {
      createCanvas(width, height) {
        sizes.push([width, height]);
        return {
          getContext: () => (options.context === false ? null : rec.ctx),
          toBlob: (cb: (b: Blob | null) => void, type?: string) => cb(options.blob === false ? null : new Blob(['png'], { type })),
        } as unknown as HTMLCanvasElement;
      },
      download: (blob, name) => downloads.push({ blob, name }),
    };
    return { fake, downloads, sizes };
  }

  it('hands a PNG to the browser under the name, at the picture\'s size', async () => {
    const e = env();
    expect(await savePicture(spec(), 'muon-hunt-test-block-day7.png', e.fake)).toBe(true);
    expect(e.sizes).toEqual([[PICTURE_WIDTH, PICTURE_HEIGHT]]);
    expect(e.downloads).toHaveLength(1);
    expect(e.downloads[0]!.name).toBe('muon-hunt-test-block-day7.png');
    expect(e.downloads[0]!.blob.type).toBe('image/png');
  });

  it('says no, and hands over nothing, when there is no canvas, or no PNG, or it throws', async () => {
    const none = env({ context: false });
    expect(await savePicture(spec(), 'a.png', none.fake)).toBe(false);
    expect(none.downloads).toHaveLength(0);
    const empty = env({ blob: false });
    expect(await savePicture(spec(), 'a.png', empty.fake)).toBe(false);
    expect(empty.downloads).toHaveLength(0);
    const broken: SaveEnv = { createCanvas: () => { throw new Error('no'); }, download: () => undefined };
    expect(await savePicture(spec(), 'a.png', broken)).toBe(false);
  });
});

// ---- the button -------------------------------------------------------------------------------

describe('the button on the radiograph panel', () => {
  let environment: ReturnType<typeof install>;
  let App: typeof AppComponent;
  const original = { createCanvas: pageEnv.createCanvas, download: pageEnv.download };

  beforeEach(async () => {
    environment = install();
    ({ App } = await import('../../src/ui/App'));
  });

  afterEach(() => {
    pageEnv.createCanvas = original.createCanvas;
    pageEnv.download = original.download;
    environment.restore();
  });

  async function mount(): Promise<{ root: FakeElement; store: MuonStore }> {
    (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
      matches: query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {},
    });
    const store = createStore(rig().deps);
    const root = environment.document.createElement('div') as unknown as FakeElement;
    render(h(App, { store }), root as unknown as HTMLElement);
    await later();
    return { root, store };
  }

  it('is off until something is counted, then saves the picture and says so', async () => {
    const downloads: string[] = [];
    pageEnv.createCanvas = () => ({
      getContext: () => recorder().ctx,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' })),
    } as unknown as HTMLCanvasElement);
    pageEnv.download = (_blob, name) => void downloads.push(name);
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    m.store.actions.addDetector('p1');
    await m.store.idle();
    await later();
    const off = button(m.root, 'Save picture')!;
    expect(off.attributes.disabled).toBeDefined();
    off.fire('click');
    await later();
    expect(downloads).toEqual([]);
    m.store.actions.expose(7);
    await m.store.idle();
    await later();
    const on = button(m.root, 'Save picture')!;
    expect(on.attributes.disabled).toBeUndefined();
    on.fire('click');
    await later(60);
    expect(downloads).toEqual(['muon-hunt-one-day7.png']);
    expect(find(m.root, (e) => e.attributes.role === 'status' && e.textContent.includes('muon-hunt-one-day7.png'))).not.toBeNull();
  });

  it('is not offered before a telescope is placed', async () => {
    const m = await mount();
    m.store.actions.startLevel('one');
    await m.store.idle();
    await later();
    expect(button(m.root, 'Save picture')).toBeNull();
  });
});
