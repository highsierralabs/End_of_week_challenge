// Undo and redo on the history by itself, against the stand-in worker: what is restored, what
// counts as one entry, and what happens when an answer from the worker is late or never comes.
import { describe, expect, it } from 'vitest';
import { type Scene } from '../../src/contracts/scene';
import { COALESCE_MS, createHistory, type History } from '../../src/state/history';
import { type HistoryState } from '../../src/state/types';
import { FakeClient, tick } from './fake-client';
import { extraPlanet, small } from './fixtures';

interface Rig {
  readonly client: FakeClient;
  readonly history: History;
  readonly loads: string[];
  readonly states: HistoryState[];
  clock: number;
}

function rig(options: { limit?: number } = {}): Rig {
  const client = new FakeClient();
  client.send({ type: 'load', scene: small });
  client.sent.length = 0;
  const r: Rig = {
    client,
    loads: [],
    states: [],
    clock: 0,
    history: createHistory({
      exportScene: () => client.exportScene(),
      send: (command) => client.send(command),
      load: (scene, reason) => { r.loads.push(reason); client.send({ type: 'load', scene }); },
      now: () => r.clock,
      onChange: (state) => { r.states.push(state); },
      ...options,
    }),
  };
  return r;
}

const move = (x: number) => ({ type: 'editBody', id: 'rock', patch: { pos: [x, 0, 0] } }) as const;

describe('undo and redo', () => {
  it('restore the exported scenes exactly, through a sequence of different edits', async () => {
    const { client, history } = rig();
    const seen: Scene[] = [client.scene];
    history.edit('Add a planet', { type: 'addBody', body: extraPlanet });
    seen.push(client.scene);
    history.edit('Change mass', { type: 'editBody', id: 'hole', patch: { mass: 25, chi: [0, 0, 0.9] } });
    seen.push(client.scene);
    history.edit('Delete', { type: 'removeBody', id: 'star' });
    seen.push(client.scene);
    await history.settled();
    expect(new Set(seen).size).toBe(4);
    expect(history.state()).toEqual({ undoLabel: 'Delete', redoLabel: null, undoCount: 3, redoCount: 0 });

    for (let i = 2; i >= 0; i--) {
      history.undo();
      await history.settled();
      // The very scene that was exported, not a reconstruction of it.
      expect(await client.exportScene()).toBe(seen[i]);
    }
    expect(history.state()).toEqual({ undoLabel: null, redoLabel: 'Add a planet', undoCount: 0, redoCount: 3 });

    for (let i = 1; i <= 3; i++) {
      history.redo();
      await history.settled();
      expect(await client.exportScene()).toBe(seen[i]);
    }
    expect(history.state()).toEqual({ undoLabel: 'Delete', redoLabel: null, undoCount: 3, redoCount: 0 });

    // Back and forth in the middle.
    history.undo();
    history.undo();
    history.redo();
    await history.settled();
    expect(await client.exportScene()).toBe(seen[2]);
    expect(history.state()).toEqual({ undoLabel: 'Change mass', redoLabel: 'Delete', undoCount: 2, redoCount: 1 });
  });

  it('do nothing when there is nothing to undo or redo', async () => {
    const { client, history, loads } = rig();
    history.undo();
    history.redo();
    await history.settled();
    expect(client.sent).toEqual([]);
    expect(loads).toEqual([]);
  });

  it('return the time as well: undo goes back to the moment before the edit', async () => {
    const { client, history } = rig();
    client.send({ type: 'advance', until: 5, budgetMs: 8 });
    history.edit('Move', move(1));
    client.send({ type: 'advance', until: 9, budgetMs: 8 });
    expect(client.scene.t).toBe(9);
    history.undo();
    await history.settled();
    expect(client.scene.t).toBe(5);
    history.redo();
    await history.settled();
    expect(client.scene.t).toBe(9);
  });

  it('a new edit after an undo forgets what could have been redone', async () => {
    const { history } = rig();
    history.edit('One', move(1));
    history.edit('Two', { type: 'removeBody', id: 'star' });
    history.undo();
    await history.settled();
    expect(history.state().redoCount).toBe(1);
    history.edit('Three', { type: 'addBody', body: extraPlanet });
    await history.settled();
    expect(history.state()).toEqual({ undoLabel: 'Three', redoLabel: null, undoCount: 2, redoCount: 0 });
  });

  it('keep no more entries than the limit, dropping the oldest', async () => {
    const { client, history } = rig({ limit: 3 });
    const seen: Scene[] = [];
    for (let i = 0; i < 6; i++) {
      seen.push(client.scene);
      history.edit(`Edit ${i}`, { type: 'editBody', id: 'hole', patch: { mass: 20 + i } });
    }
    await history.settled();
    expect(history.state().undoCount).toBe(3);
    for (let i = 0; i < 5; i++) history.undo();
    await history.settled();
    // Three steps back from six edits is the scene before the fourth.
    expect(await client.exportScene()).toBe(seen[3]);
  });

  it('report every change of what the buttons should show', async () => {
    const { history, states } = rig();
    history.edit('Move', move(1));
    await history.settled();
    expect(states[states.length - 1]).toEqual({ undoLabel: 'Move', redoLabel: null, undoCount: 1, redoCount: 0 });
    history.undo();
    await history.settled();
    expect(states[states.length - 1]).toEqual({ undoLabel: null, redoLabel: 'Move', undoCount: 0, redoCount: 1 });
    history.clear();
    expect(states[states.length - 1]).toEqual({ undoLabel: null, redoLabel: null, undoCount: 0, redoCount: 0 });
  });
});

describe('a drag', () => {
  it('is one entry however many edits it sends, and one undo takes all of it back', async () => {
    const r = rig();
    const before = r.client.scene;
    for (let i = 1; i <= 50; i++) {
      r.clock += 16;
      r.history.edit('Move Rock', move(i));
    }
    await r.history.settled();
    expect(r.history.state().undoCount).toBe(1);
    // The worker was asked for the scene once, and got every edit.
    expect(r.client.types().filter((t) => t === 'editBody').length).toBe(50);
    r.history.undo();
    await r.history.settled();
    expect(await r.client.exportScene()).toBe(before);
    r.history.redo();
    await r.history.settled();
    expect(r.client.scene.bodies.find((b) => b.id === 'rock')!.pos).toEqual([50, 0, 0]);
  });

  it('ends after a pause: the same control used again later is a second entry', async () => {
    const r = rig();
    r.history.edit('Move Rock', move(1));
    r.clock += COALESCE_MS;
    r.history.edit('Move Rock', move(2));
    expect(r.history.state().undoCount).toBe(1);
    r.clock += COALESCE_MS + 1;
    r.history.edit('Move Rock', move(3));
    await r.history.settled();
    expect(r.history.state().undoCount).toBe(2);
  });

  it('does not swallow an edit of another body, another label or another kind', async () => {
    const r = rig();
    r.history.edit('Move', move(1));
    r.history.edit('Move', { type: 'editBody', id: 'star', patch: { pos: [5, 0, 0] } });
    r.history.edit('Rename', { type: 'editBody', id: 'star', patch: { name: 'Sol' } });
    r.history.edit('Add', { type: 'addBody', body: extraPlanet });
    r.history.edit('Add', { type: 'addBody', body: { ...extraPlanet, id: 'extra2' } });
    r.history.edit('Remove', { type: 'removeBody', id: 'extra' });
    r.history.edit('Remove', { type: 'removeBody', id: 'extra2' });
    await r.history.settled();
    expect(r.history.state().undoCount).toBe(7);
  });

  it('does not join across an undo, a redo or a scene load', async () => {
    const r = rig();
    r.history.edit('Move', move(1));
    r.history.undo();
    r.history.redo();
    r.history.edit('Move', move(2));
    await r.history.settled();
    expect(r.history.state().undoCount).toBe(2);
    r.history.clear();
    r.history.edit('Move', move(3));
    r.history.edit('Move', move(4));
    await r.history.settled();
    expect(r.history.state().undoCount).toBe(1);
  });
});

describe('a batch', () => {
  const shower = (from: number, count: number) => ({
    type: 'batch',
    edits: Array.from({ length: count }, (_, i) => ({ type: 'addBody', body: { ...extraPlanet, id: `rock${from + i}`, pos: [3e6 + from + i, 0, 0] } }) as const),
  }) as const;

  it('is one command and one entry; undo takes all of it back and redo brings all of it again', async () => {
    const { client, history } = rig();
    const before = client.scene;
    history.edit('Throw shower', shower(0, 12));
    const after = client.scene;
    await history.settled();
    expect(after.bodies.length).toBe(15);
    expect(history.state()).toEqual({ undoLabel: 'Throw shower', redoLabel: null, undoCount: 1, redoCount: 0 });
    // Sent whole, as the one command it is: the worker applies it in one step and one revision.
    expect(client.types()).toEqual(['batch']);
    expect(client.rev).toBe(2);

    history.undo();
    await history.settled();
    expect(await client.exportScene()).toBe(before);
    expect(history.state()).toEqual({ undoLabel: null, redoLabel: 'Throw shower', undoCount: 0, redoCount: 1 });
    history.redo();
    await history.settled();
    expect(await client.exportScene()).toBe(after);
    expect(history.state()).toEqual({ undoLabel: 'Throw shower', redoLabel: null, undoCount: 1, redoCount: 0 });
  });

  it('of mixed edits, one inside another, is still one entry applied in order', async () => {
    const { client, history } = rig();
    const before = client.scene;
    history.edit('Replace the star', {
      type: 'batch',
      edits: [
        { type: 'removeBody', id: 'star' },
        { type: 'batch', edits: [{ type: 'addBody', body: extraPlanet }, { type: 'editBody', id: 'extra', patch: { mass: 5 } }] },
        { type: 'editBody', id: 'hole', patch: { mass: 20 } },
      ],
    });
    await history.settled();
    expect(client.scene.bodies.map((b) => `${b.id}:${b.mass}`)).toEqual(['hole:20', 'rock:0.000003', 'extra:5']);
    expect(history.state().undoCount).toBe(1);
    history.undo();
    await history.settled();
    expect(await client.exportScene()).toBe(before);
  });

  it('thrown twice in quick succession under one label is two entries', async () => {
    const r = rig();
    r.history.edit('Throw shower', shower(0, 3));
    r.clock += 5;
    r.history.edit('Throw shower', shower(3, 3));
    await r.history.settled();
    expect(r.history.state().undoCount).toBe(2);
    r.history.undo();
    await r.history.settled();
    expect(r.client.scene.bodies.length).toBe(6);
  });

  it('that only moves the same bodies again and again is a drag: one entry', async () => {
    const r = rig();
    const before = r.client.scene;
    const group = (x: number) => ({ type: 'batch', edits: [{ type: 'editBody', id: 'rock', patch: { pos: [x, 0, 0] } }, { type: 'editBody', id: 'star', patch: { pos: [x, 1, 0] } }] }) as const;
    for (let i = 1; i <= 30; i++) {
      r.clock += 16;
      r.history.edit('Move 2 bodies', group(i));
    }
    await r.history.settled();
    expect(r.history.state().undoCount).toBe(1);
    // Other bodies, or one body more, is another gesture.
    r.history.edit('Move 2 bodies', { type: 'batch', edits: [{ type: 'editBody', id: 'rock', patch: { pos: [0, 0, 0] } }] });
    expect(r.history.state().undoCount).toBe(2);
    // A batch of one edit and that edit by itself are the same gesture.
    r.history.edit('Move 2 bodies', move(7));
    expect(r.history.state().undoCount).toBe(2);
    r.history.edit('Move 2 bodies', { type: 'batch', edits: [{ type: 'editBody', id: 'star', patch: { pos: [0, 0, 0] } }] });
    await r.history.settled();
    expect(r.history.state().undoCount).toBe(3);
    for (let i = 0; i < 3; i++) r.history.undo();
    await r.history.settled();
    expect(await r.client.exportScene()).toBe(before);
  });

  it('with nothing in it is not sent and is not an entry', async () => {
    const { client, history } = rig();
    history.edit('Move', move(1));
    history.undo();
    await history.settled();
    history.edit('Throw shower', { type: 'batch', edits: [] });
    history.edit('Throw shower', { type: 'batch', edits: [{ type: 'batch', edits: [] }] });
    await history.settled();
    expect(client.types()).toEqual(['editBody', 'load']);
    // And it does not cost the visitor what could still be redone.
    expect(history.state()).toEqual({ undoLabel: null, redoLabel: 'Move', undoCount: 0, redoCount: 1 });
  });
});

describe('a late or lost answer from the worker', () => {
  it('an undo asked for before its scene has arrived waits, and what follows waits behind it', async () => {
    const r = rig();
    const before = r.client.scene;
    r.client.hold = true;
    r.history.edit('Move', move(1));
    r.history.undo();
    r.history.edit('Add', { type: 'addBody', body: extraPlanet });
    let cleared = false;
    r.history.clear(() => { cleared = true; });
    await tick();
    // Only the first edit has gone out: the undo is waiting for the scene it must load.
    expect(r.client.types()).toEqual(['editBody']);
    expect(cleared).toBe(false);

    r.client.hold = false;
    r.client.release();
    await r.history.settled();
    expect(r.client.types()).toEqual(['editBody', 'load', 'addBody']);
    expect(r.client.sent[1]).toEqual({ type: 'load', scene: before });
    expect(cleared).toBe(true);
    expect(r.client.scene.bodies.map((b) => b.id)).toEqual(['hole', 'star', 'rock', 'extra']);
    expect(r.history.state().undoCount).toBe(0);
  });

  it('an edit is still sent when the worker cannot say what came before, and is simply not undoable', async () => {
    const r = rig();
    r.client.fail = true;
    r.history.edit('Move', move(1));
    await r.history.settled();
    expect(r.client.types()).toEqual(['editBody']);
    expect(r.history.state()).toEqual({ undoLabel: null, redoLabel: null, undoCount: 0, redoCount: 0 });
    r.history.undo();
    await r.history.settled();
    expect(r.loads).toEqual([]);
    // And the next edit, with the worker answering again, is undoable as usual.
    r.client.fail = false;
    r.history.edit('Move', move(2));
    await r.history.settled();
    expect(r.history.state().undoCount).toBe(1);
  });

  it('an undo whose scene never comes loads nothing and jams nothing', async () => {
    const r = rig();
    r.history.edit('Move', move(1));
    await r.history.settled();
    r.client.fail = true;
    r.history.undo();
    await r.history.settled();
    // The undo itself worked; it is the way forward that was lost.
    expect(r.loads).toEqual(['undo']);
    expect(r.history.state().redoCount).toBe(0);
    r.client.fail = false;
    r.history.edit('Move', move(2));
    r.history.undo();
    await r.history.settled();
    expect(r.loads).toEqual(['undo', 'undo']);
  });

  it('a step that throws does not stop the next one', async () => {
    const client = new FakeClient();
    client.send({ type: 'load', scene: small });
    let explode = true;
    const history = createHistory({
      exportScene: () => client.exportScene(),
      send: (command) => { if (explode) throw new Error('worker gone'); client.send(command); },
      load: () => undefined,
      now: () => 0,
      onChange: () => undefined,
    });
    expect(() => history.edit('Move', move(1))).not.toThrow();
    explode = false;
    history.edit('Add', { type: 'addBody', body: extraPlanet });
    await history.settled();
    expect(client.scene.bodies.length).toBe(4);
  });
});
