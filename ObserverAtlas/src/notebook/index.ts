import type { AtlasState, MountLeaf } from '../contracts.ts';
import {
  BookError,
  compare,
  decode,
  encode,
  erase,
  makeEntry,
  MAX_BYTES,
  MAX_NAME,
  MAX_NOTE,
  merge,
  nearestStar,
  read,
  revise,
  utcLabel,
} from './model.ts';
import type { Entry, Pair } from './model.ts';
import { comparison, esc, recordDocument, skyPlate, values } from './plate.ts';
import { BookStore } from './store.ts';
import './notebook.css';

const glyph: Record<string, string> = {
  Mercury: '☿',
  Venus: '♀',
  Earth: '♁',
  Mars: '♂',
  Jupiter: '♃',
  Saturn: '♄',
  Uranus: '♅',
  Neptune: '♆',
};
const shortDate = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const excerpt = (e: Entry) => e.note.trim().split(/\s+/).join(' ').slice(0, 52);
type Editor = { base: Entry; observer: string; note: string };

export const mountNotebook: MountLeaf = (host, astro, actions) => {
  host.innerHTML =
    '<section class="nb"><div class="nb-tools"><span data-nb="storage"></span><div><button data-nb="export">Export notebook JSON</button><button data-nb="load">Import JSON</button><input type="file" data-nb="file" accept=".json,application/json" hidden></div></div>' +
    '<div class="nb-spread"><aside class="nb-index"><h3>Leaf index</h3><button class="nb-now" data-nb="now">Current observation <small data-nb="now-label"></small></button><div class="nb-count" data-nb="count"></div><div class="nb-entries" data-nb="entries" role="group" aria-label="Filed observations"></div><button data-nb="undo" hidden>Undo last removal</button></aside>' +
    '<article class="nb-page"><header><span class="nb-seal" aria-hidden="true" data-nb="seal"></span><div><small data-nb="kind"></small><h3 data-nb="world"></h3><time data-nb="utc"></time></div></header>' +
    '<div data-nb="measure"></div><div class="nb-writings"><label>Observer <input data-nb="observer" autocomplete="off" maxlength="' +
    MAX_NAME +
    '"></label><label>Observer’s note <textarea rows="3" maxlength="' +
    MAX_NOTE +
    '" data-nb="note" placeholder="What did you notice among the stars?"></textarea></label></div>' +
    '<div class="nb-actions"><button class="nb-primary" data-nb="file-now">File current moment</button><button data-nb="save" hidden>Save edits</button><button data-nb="return" hidden>Return to this moment ↗</button><button data-nb="delete" hidden>Remove entry</button></div>' +
    '<section class="nb-comparison" hidden data-nb="comparison"><h4>Lay two sightings together</h4><label>Second entry <select data-nb="partner"></select></label><div data-nb="pair"></div></section>' +
    '<div class="nb-print" data-nb="print-tools" hidden><button data-nb="print">Print this record</button><button data-nb="download">Download readable record</button></div></article></div><p class="nb-message" role="status" data-nb="status"></p></section>';
  const at = <T extends HTMLElement = HTMLElement>(k: string) =>
    host.querySelector<T>('[data-nb="' + k + '"]')!;
  const name = at<HTMLInputElement>('observer'),
    note = at<HTMLTextAreaElement>('note'),
    partner = at<HTMLSelectElement>('partner'),
    file = at<HTMLInputElement>('file');
  let state: Readonly<AtlasState> | null = null,
    selected: string | null = null,
    active: Entry | null = null,
    pair: Pair | null = null,
    second = '',
    lastTime = NaN,
    lastWorld = '',
    ready = false,
    busy = false,
    dead = false;
  let draft = {
    observer: (host.dataset.name ?? '').slice(0, MAX_NAME),
    note: (host.dataset.note ?? '').slice(0, MAX_NOTE),
  };
  const edits = new Map<string, Editor>(),
    undo: Entry[] = [];
  let frame: HTMLIFrameElement | null = null;
  const urls = new Set<string>(),
    events = new AbortController(),
    listen = { signal: events.signal };
  const store = new BookStore(new URL('./', document.baseURI).pathname, () => {
    if (!dead && !busy) render();
  });
  const say = (s: string) => {
    if (!dead) at('status').textContent = s;
  };
  function tools() {
    if (dead) return;
    at('storage').textContent = !ready
      ? 'Opening the local notebook…'
      : store.durable
        ? 'Private to this browser · saved locally'
        : 'Session only · export before leaving this browser page';
    const saved = !!selected && !!active,
      can = ready && !busy,
      dirty = saved && edits.has(selected!);
    at<HTMLButtonElement>('file-now').hidden = saved;
    at<HTMLButtonElement>('file-now').disabled = !can || !state;
    for (const k of ['save', 'return', 'delete']) at<HTMLButtonElement>(k).hidden = !saved;
    at<HTMLButtonElement>('save').disabled = !can || !dirty;
    for (const k of ['return', 'delete', 'print', 'download'])
      at<HTMLButtonElement>(k).disabled = !can;
    at('print-tools').hidden = !saved;
    at('undo').hidden = undo.length === 0;
    at<HTMLButtonElement>('undo').disabled = !can;
    at<HTMLButtonElement>('load').disabled = !can;
    at<HTMLButtonElement>('export').disabled = !can || !store.book.entries.length;
    name.disabled = !can;
    note.disabled = !can;
  }
  function draftEntry(): Entry | null {
    if (!state) return null;
    return {
      id: 'draft',
      origin: 'draft',
      world: state.planet,
      utc: new Date(state.time).toISOString(),
      ...draft,
    };
  }
  function render() {
    if (dead || !state) return;
    const entries = store.book.entries;
    if (selected && !entries.some((e) => e.id === selected)) {
      const pending = edits.get(selected);
      if (pending)
        say('Another window removed this leaf. Save your writing as a separate dated entry.');
      else {
        selected = null;
        second = '';
      }
    }
    active =
      entries.find((e) => e.id === selected) ??
      (selected ? edits.get(selected)?.base : null) ??
      draftEntry();
    if (!active) return;
    const e = active,
      ordered = [...entries].sort((a, b) => b.utc.localeCompare(a.utc) || a.id.localeCompare(b.id));
    at('now-label').textContent = state.planet + ' · ' + shortDate.format(state.time);
    at('now').setAttribute('aria-pressed', String(!selected));
    at('count').textContent = entries.length
      ? entries.length + ' filed ' + (entries.length === 1 ? 'leaf' : 'leaves')
      : 'No entries filed yet.';
    at('entries').innerHTML = ordered
      .map((o) => {
        const clock = o.utc.slice(11, 19),
          stamp = shortDate.format(Date.parse(o.utc)) + (clock === '00:00:00' ? '' : ' · ' + clock);
        const line = excerpt(o);
        return (
          '<button data-entry="' +
          o.id +
          '" aria-pressed="' +
          (selected === o.id) +
          '"><span>' +
          o.world +
          '</span><time>' +
          stamp +
          '</time>' +
          (line ? '<small class="nb-excerpt">' + esc(line) + '</small>' : '') +
          '</button>'
        );
      })
      .join('');
    at('kind').textContent = selected ? 'Filed observation' : 'At the orrery';
    at('world').textContent = e.world;
    at('seal').textContent = glyph[e.world];
    at('utc').textContent = utcLabel(e.utc);
    at('utc').setAttribute('datetime', e.utc);
    const pending = selected ? edits.get(selected) : null;
    name.value = pending?.observer ?? e.observer;
    note.value = pending?.note ?? e.note;
    const sight = read(astro, e).sight;
    const star = sight ? nearestStar(astro.stars, sight) : null;
    at('measure').innerHTML =
      values(astro, e) +
      (sight
        ? '<details class="nb-sky"><summary>Inspect the fixed-star field</summary>' +
          skyPlate(astro, e.world, sight, null, star) +
          '</details>'
        : '');
    const alternatives = ordered.filter(
      (o) =>
        selected &&
        o.id !== selected &&
        o.world === e.world &&
        o.utc !== e.utc &&
        e.world !== 'Earth',
    );
    at('comparison').hidden = !selected || e.world === 'Earth';
    partner.replaceChildren(
      new Option(
        alternatives.length ? 'Choose a dated sighting' : 'File another date for this world',
        '',
      ),
    );
    for (const o of alternatives) {
      const text =
        utcLabel(o.utc) +
        (o.observer ? ' · ' + o.observer : '') +
        (excerpt(o) ? ' · ' + excerpt(o) : '');
      partner.add(new Option(text, o.id));
    }
    if (!alternatives.some((o) => o.id === second)) second = '';
    partner.value = second;
    partner.disabled = !alternatives.length || busy;
    const other = alternatives.find((o) => o.id === second);
    pair = other ? compare(astro, e, other) : null;
    at('pair').innerHTML = pair ? comparison(astro, pair) : '';
    tools();
  }
  function edit() {
    if (!active) return;
    if (!selected) {
      draft = { observer: name.value, note: note.value };
    } else {
      const base = edits.get(selected)?.base ?? active;
      if (name.value === base.observer && note.value === base.note) edits.delete(selected);
      else edits.set(selected, { base, observer: name.value, note: note.value });
    }
    tools();
  }
  async function operation(work: () => Promise<void>) {
    if (!ready || busy || dead) return;
    busy = true;
    tools();
    try {
      await work();
    } catch (error) {
      say(
        error instanceof BookError
          ? error.message
          : 'This operation could not finish. The current notebook is available for export.',
      );
    } finally {
      busy = false;
      if (!dead) render();
    }
  }
  const persisted = (text: string) =>
    text + (store.durable ? '' : ' Session only. Export the notebook to keep it.');
  function download(bytes: string, type: string, filename: string) {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    urls.add(url);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    host.append(a);
    a.click();
    a.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      urls.delete(url);
    }, 1200);
  }
  name.addEventListener('input', edit, listen);
  note.addEventListener('input', edit, listen);
  at('now').onclick = () => {
    selected = null;
    second = '';
    render();
    name.focus();
  };
  at('entries').addEventListener(
    'click',
    (ev) => {
      const b = (ev.target as Element).closest<HTMLButtonElement>('[data-entry]');
      if (!b || busy) return;
      selected = b.dataset.entry!;
      second = '';
      render();
      at('entries')
        .querySelector<HTMLButtonElement>('[data-entry="' + selected + '"]')
        ?.focus();
    },
    listen,
  );
  at('file-now').onclick = () =>
    void operation(async () => {
      if (!state) return;
      const incoming = makeEntry(state.planet, state.time, name.value, note.value);
      selected = await store.change((b) => {
        const m = merge(b, [incoming]);
        return { book: m.book, value: m.ids[0] };
      });
      draft = { observer: incoming.observer, note: '' };
      second = '';
      say(persisted('Observation filed.'));
    });
  at('save').onclick = () =>
    void operation(async () => {
      if (!selected) return;
      const id = selected,
        pending = edits.get(id);
      if (!pending) return;
      const result = await store.change((b) => {
        const r = revise(b, pending.base, pending.observer, pending.note);
        return { book: r.book, value: r };
      });
      edits.delete(id);
      selected = result.id;
      say(
        persisted(
          result.fork
            ? 'Another window changed this entry. Your writing was filed on a separate leaf.'
            : 'Edits saved.',
        ),
      );
    });
  at('return').onclick = () => {
    if (!active || !selected) return;
    const e = active;
    actions.pause();
    actions.setTime(Date.parse(e.utc));
    actions.setPlanet(e.world);
    host.closest('dialog')?.close();
    const parent = document.querySelector<HTMLDialogElement>('#printing-room');
    if (parent?.open) parent.close();
  };
  at('delete').onclick = () =>
    void operation(async () => {
      if (!selected || !active) return;
      if (edits.has(selected)) {
        say('Save your edits before removing this leaf.');
        return;
      }
      const previous = active;
      await store.change((b) => ({ book: erase(b, previous), value: true }));
      undo.push(previous);
      edits.delete(previous.id);
      selected = null;
      second = '';
      say(persisted('Entry removed. Undo is available in this open notebook.'));
    });
  at('undo').onclick = () =>
    void operation(async () => {
      const previous = undo.at(-1);
      if (!previous) return;
      selected = await store.change((b) => {
        const r = merge(b, [previous]);
        return { book: r.book, value: r.ids[0] };
      });
      undo.pop();
      second = '';
      say(persisted('Removed entry restored.'));
    });
  partner.onchange = () => {
    second = partner.value;
    render();
    partner.focus();
  };
  at('export').onclick = () => {
    download(encode(store.book), 'application/json', 'observers-atlas-notebook.json');
    say('Exported the filed entries as a notebook JSON file.');
  };
  at('load').onclick = () => file.click();
  file.onchange = () =>
    void operation(async () => {
      const incoming = file.files?.[0];
      file.value = '';
      if (!incoming) return;
      if (incoming.size > MAX_BYTES) throw new BookError('Choose a notebook smaller than 8 MiB.');
      const accepted = decode(await incoming.text());
      const merged = await store.change((b) => {
        const m = merge(b, accepted.entries);
        return { book: m.book, value: m };
      });
      if (merged.ids.length && !selected) selected = merged.ids[0];
      say(
        persisted(
          merged.inserted +
            ' ' +
            (merged.inserted === 1 ? 'entry' : 'entries') +
            ' imported. ' +
            (accepted.entries.length - merged.inserted) +
            ' already filed.',
        ),
      );
    });
  function printRecord(asFile: boolean) {
    if (!active || !selected) return;
    if (edits.has(selected)) {
      say('Save your edits to include the latest writing in this record.');
      return;
    }
    const html = recordDocument(astro, active, pair);
    if (asFile) {
      download(
        html,
        'text/html;charset=utf-8',
        active.world.toLowerCase() + '-' + active.utc.slice(0, 10) + '-observation.html',
      );
      say('Downloaded a self-contained, printable reading.');
      return;
    }
    frame?.remove();
    frame = document.createElement('iframe');
    frame.className = 'nb-print-frame';
    frame.title = 'Printable observing record';
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
    frame.onload = () => {
      try {
        frame?.contentWindow?.focus();
        frame?.contentWindow?.print();
        say('Prepared the observing record for print.');
      } catch {
        say('Use Download readable record to print from a separate page.');
      }
    };
    frame.srcdoc = html;
    host.append(frame);
  }
  at('print').onclick = () => printRecord(false);
  at('download').onclick = () => printRecord(true);
  const refresh = () => {
    if (!busy && ready && !document.hidden)
      void store.refresh().then(() => {
        if (!dead) render();
      });
  };
  window.addEventListener('focus', refresh, listen);
  void store.open().then(() => {
    if (!dead) {
      ready = true;
      render();
      if (!store.durable)
        say(store.reason + ' Export your entries before leaving this browser page.');
    }
  });
  tools();
  return {
    update(next) {
      const changed = next.planet !== lastWorld || next.time !== lastTime;
      state = { ...next };
      lastTime = next.time;
      lastWorld = next.planet;
      if (changed) render();
    },
    destroy() {
      dead = true;
      events.abort();
      store.close();
      frame?.remove();
      for (const u of urls) URL.revokeObjectURL(u);
      host.replaceChildren();
    },
  };
};
