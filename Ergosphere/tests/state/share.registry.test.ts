// Every scenario the build registers must survive a share link exactly, and the solar-system
// scenes must fit in a short one. This file reads the real registry, so it covers each scenario
// from the moment its plan lands; with none registered it checks only that the store finds the
// registry, and says so.
import { describe, expect, it } from 'vitest';
import { validateScene } from '../../src/contracts/scene';
import { scenarios } from '../../src/registry/scenarios';
import { createStore } from '../../src/state/index';
import { decodeShare, makeShareLink, shareDataOf } from '../../src/state/share';
import { FakeClient } from './fake-client';
import { asJson } from './fixtures';

describe('the registered scenarios', () => {
  it('each make a share link that opens as the same scene', async () => {
    const lengths: string[] = [];
    for (const def of scenarios) {
      const scene = def.build();
      // A scenario that needs repair would not come back equal; say which one it is.
      expect(validateScene(scene).repairs, `scenario "${def.id}" does not pass the validator`).toEqual([]);
      const link = await makeShareLink(scene, 'https://example.org/ergosphere/');
      const read = await decodeShare(shareDataOf(link.url.slice(link.url.indexOf('#')))!);
      expect(read, `scenario "${def.id}"`).toEqual({ ok: true, scene: asJson(scene), repairs: [] });
      lengths.push(`${def.id} ${link.length}`);
      if (def.group === 'solar-system') expect(link.length, `scenario "${def.id}"`).toBeLessThan(4000);
      expect(link.tooLong, `scenario "${def.id}"`).toBe(false);
    }
    console.log(`share links of ${scenarios.length} registered scenario(s), characters: ${lengths.join(', ') || 'none registered yet'}`);
  });

  it('are what the store opens by id', () => {
    const client = new FakeClient();
    const store = createStore(client, { storage: null });
    expect(() => store.openScenario('no such scenario')).not.toThrow();
    expect(client.sent).toEqual([]);
    for (const def of scenarios) {
      store.openScenario(def.id);
      expect(store.scenario.value).toBe(def.id);
      expect(client.scene).toEqual(asJson(def.build()));
      expect(store.time.value.paused).toBe(false);
    }
    store.dispose();
  });
});
