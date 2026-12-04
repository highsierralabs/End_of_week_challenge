// The Scene view's functions and the read-out formats (plan T15): save, open and share work
// through the frozen services contract alone and prefer the store's own methods when the
// services carry them; read-outs are written in the visitor's units.
//
// The one thing to know before changing anything: these run in Node, where there is no page to
// download from, so "save" is checked by what it asks of the services and by its answer (false,
// never a throw). The share link is really made and really read back, because Node has the
// same compression streams the browser has.
import { describe, expect, it } from 'vitest';
import { type Scene } from '../../../src/contracts/scene';
import { type UnitPrefs } from '../../../src/contracts/ui';
import { sceneFileText } from '../../../src/state/files';
import { decodeShare, shareDataOf } from '../../../src/state/share';
import { inGravitationalRadii, physicalLength, showAngle, showKelvin, showNumber, showPercent, showQuantity } from '../../../src/ui/editor/format';
import { notes } from '../../../src/ui/editor/notes';
import { canRename, cleanSceneName, openScene, openedMessage, saveScene, shareScene } from '../../../src/ui/editor/scene-io';
import { AU, hole, sceneOf, star } from './fixtures';

const scene: Scene = sceneOf(hole('h', 4.3e6, [0, 0, 0.5]), star('s', [100 * AU, 0, 0], [0, 0.01, 0]));

function services(extra: object = {}) {
  const loaded: Scene[] = [];
  let exports = 0;
  return {
    loaded,
    exports: () => exports,
    app: {
      exportScene: () => { exports++; return Promise.resolve(scene); },
      loadScene: (s: Scene) => { loaded.push(s); },
      ...extra,
    },
  };
}

describe('through the contract alone', () => {
  it('save exports the live scene and answers false where there is no page', async () => {
    const s = services();
    expect(await saveScene(s.app)).toBe(false);
    expect(s.exports()).toBe(1);
  });

  it('open reads a scene file and loads it; a bad file is refused with a reason and loads nothing', async () => {
    const s = services();
    const good = await openScene(s.app, new Blob([sceneFileText(scene)]));
    expect(good.ok).toBe(true);
    expect(s.loaded).toHaveLength(1);
    expect(s.loaded[0]).toEqual(scene);
    expect(openedMessage(good)).toEqual({ text: 'Opened Test.', tone: 'ok' });

    const bad = await openScene(s.app, new Blob(['not json']));
    expect(bad.ok).toBe(false);
    expect(openedMessage(bad).tone).toBe('danger');
    expect(openedMessage(bad).text).toMatch(/\S/);
    expect(s.loaded).toHaveLength(1);
  });

  it('a repaired file says what was repaired', async () => {
    const s = services();
    const broken = JSON.parse(sceneFileText(scene)) as { bodies: { vel: number[] }[] };
    broken.bodies[1]!.vel = [5, 0, 0];
    const read = await openScene(s.app, new Blob([JSON.stringify(broken)]));
    expect(read.ok).toBe(true);
    const message = openedMessage(read);
    expect(message.tone).toBe('info');
    expect(message.text).toMatch(/with repairs/);
    expect(message.text).toMatch(/speed of light/);
  });

  it('share makes a link on the page address that opens the same scene', async () => {
    const s = services();
    const link = await shareScene(s.app, 'https://example.org/ergosphere/#s=old');
    expect(link).not.toBeNull();
    expect(link!.url.startsWith('https://example.org/ergosphere/#s=')).toBe(true);
    expect(link!.tooLong).toBe(false);
    const data = shareDataOf(link!.url.slice(link!.url.indexOf('#')));
    const back = await decodeShare(data ?? '');
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.scene.bodies.map((b) => b.id)).toEqual(['h', 's']);
  });

  it('never rejects, whatever the services do', async () => {
    const failing = { exportScene: () => Promise.reject(new Error('no worker')), loadScene: () => { throw new Error('refused'); } };
    expect(await saveScene(failing)).toBe(false);
    expect(await shareScene(failing, 'https://example.org/')).toBeNull();
    expect((await openScene(failing, new Blob([sceneFileText(scene)]))).ok).toBe(false);
  });
});

describe('with the store’s extras', () => {
  it('uses the store’s own save, open and share', async () => {
    const used: string[] = [];
    const s = services({
      saveSceneFile: () => { used.push('save'); return Promise.resolve(true); },
      openSceneFile: () => { used.push('open'); return Promise.resolve({ ok: true as const, scene, repairs: [] }); },
      shareLink: () => { used.push('share'); return Promise.resolve({ url: 'x', length: 1, tooLong: false }); },
    });
    expect(await saveScene(s.app)).toBe(true);
    expect((await openScene(s.app, new Blob(['{}']))).ok).toBe(true);
    expect((await shareScene(s.app, 'https://example.org/'))?.url).toBe('x');
    expect(used).toEqual(['save', 'open', 'share']);
    // The store loads the file itself; the contract's load is not called a second time.
    expect(s.loaded).toHaveLength(0);
    expect(s.exports()).toBe(0);
  });

  it('can rename only with the store’s rename and its loaded scene', () => {
    expect(canRename({})).toBe(false);
    expect(canRename({ renameScene: () => undefined })).toBe(false);
    expect(canRename({ renameScene: () => undefined, loaded: { value: scene, peek: () => scene, subscribe: () => () => undefined } })).toBe(true);
    expect(cleanSceneName('  My hole  ')).toBe('My hole');
    expect(cleanSceneName('   ')).toBeNull();
    expect(cleanSceneName('x'.repeat(200))).toHaveLength(80);
  });
});

describe('read-out formats', () => {
  const auto: UnitPrefs = { length: 'auto', time: 'auto', mass: 'auto', speed: 'auto', rgHole: null };

  it('writes a value in the visitor’s unit, or one that suits it', () => {
    expect(showQuantity(AU, 'length', auto)).toBe('1 au');
    expect(showQuantity(AU, 'length', { ...auto, length: 'km' })).toBe('1.496 × 10⁸ km');
    expect(showQuantity(4.3e6, 'mass', auto)).toBe('4.3 × 10⁶ solar masses');
    expect(showQuantity(0.01, 'speed', { ...auto, speed: 'km/s' }, null, 5)).toBe('2997.9 km/s');
    // Gravitational radii need a hole to refer to.
    expect(showQuantity(2e7, 'length', { ...auto, length: 'rg' }, { mass: 1e7, name: 'M' })).toBe('2 gravitational radii');
    expect(showQuantity(AU, 'length', { ...auto, length: 'rg' }, null)).toBe('1 au');
    expect(showQuantity(AU, 'length', { ...auto, length: 'not-a-unit' })).toBe('1 au');
  });

  it('gives a hole’s own radii as a physical length and, separately, in its gravitational radii', () => {
    expect(physicalLength(AU, { ...auto, length: 'rg' })).toBe('1 au');
    expect(physicalLength(AU, { ...auto, length: 'km' })).toBe('1.496 × 10⁸ km');
    expect(inGravitationalRadii(6e6, 1e6)).toBe('6 rg');
    expect(inGravitationalRadii(1, 0)).toBe('—');
  });

  it('writes numbers, temperatures, shares and angles plainly', () => {
    expect(showNumber(1.26e31)).toBe('1.26 × 10³¹');
    expect(showKelvin(6.17e-8)).toBe('6.17 × 10⁻⁸ K');
    expect(showKelvin(Number.NaN)).toBe('—');
    expect(showPercent(0.0572)).toBe('5.72%');
    expect(showAngle((42e-6 * Math.PI) / (180 * 3600))).toBe('42 microarcseconds');
  });
});

describe('the editor’s notes', () => {
  it('have what the notes panel needs and the ids the editor links to', () => {
    const ids = notes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(['editor-tidal-radius', 'editor-orbit-form', 'editor-hawking-temperature']));
    for (const n of notes) {
      expect(n.title).toMatch(/\S/);
      expect(n.body.length).toBeGreaterThan(100);
      expect(n.approximations.length).toBeGreaterThan(0);
      for (const s of n.sources) expect(s.url ?? s.doi ?? s.arxiv).toMatch(/\S/);
    }
  });
});
