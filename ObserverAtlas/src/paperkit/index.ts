import { MAX_TIME, MIN_TIME, OPENING_TIME, PLANETS } from '../contracts.ts';
import type { AtlasState, MountLeaf } from '../contracts.ts';
import { collectPrintAssets } from './assets.ts';
import {
  BOARD,
  FORMATS,
  SHEETS,
  atMidnight,
  fmt,
  formatInstant,
  longitudeOf,
  longitudeText,
  pieces,
  setting,
  shortError,
  wholeMark,
  wrap,
} from './geometry.ts';
import type { Format, Sheet } from './geometry.ts';
import { assembled, printDocument, sheetSvg } from './plates.ts';
import type { PrintAssets } from './plates.ts';
import './style.css';

let seq = 0;
type Tab = 'Assembled' | Sheet;
const tabs: readonly Tab[] = ['Assembled', ...SHEETS];
const tabLabels: Record<Tab, string> = {
  Assembled: 'Assembled',
  Base: 'I · Base',
  Hands: 'II · Hands',
  Settings: 'III · Card',
};
const pageNotes: Record<Sheet, string> = {
  Base: 'Keep the base whole. A 50 mm bar and a 20 mm square let you check both printed scales with a ruler.',
  Hands:
    'Pierce the hubs, then cut the outlines. The longest hand goes against the base. The Sun collar covers the stack.',
  Settings:
    'Set the rule on a numbered division and bring the centre of each planet to its straight edge. This card records the calculated positions.',
};
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

export const mountPaperKit: MountLeaf = (host, astro, _actions) => {
  const id = 'paper-kit-' + ++seq,
    root = document.createElement('section');
  root.className = 'pk-studio';
  const initialFormat: Format = navigator.language.toUpperCase().endsWith('-US') ? 'Letter' : 'A4';
  let format: Format = initialFormat,
    tab: Tab = 'Assembled',
    instant = OPENING_TIME,
    seen = '',
    selected = 3;
  let dated = setting(astro, instant),
    hands = dated.slice(),
    ruleAngle = wholeMark(dated[selected]);
  let state: Readonly<AtlasState> | undefined,
    assets: PrintAssets | undefined,
    press: HTMLIFrameElement | undefined;
  let proofUrls: Partial<Record<Sheet, string>> = {},
    documents: Partial<Record<Sheet, string>> = {};
  let dead = false,
    generation = 0,
    loadRevision = 0,
    busy = false;
  let drag: number | null = null;
  const abort = new AbortController(),
    { signal } = abort;
  root.innerHTML = `
  <div class="pk-intro"><p>Cut eight hands, bind them at the Sun, and set the planets for an instant of your choosing.</p><span>3 single-sided sheets · 1 split pin</span></div>
  <div class="pk-columns">
    <section class="pk-proof" aria-label="Paper instrument proof">
      <div class="pk-tabs" role="tablist" aria-label="Volvelle proofs">${tabs.map((t, i) => `<button type="button" role="tab" id="${id}-tab-${t}" data-tab="${t}" aria-controls="${id}-proof" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${tabLabels[t]}</button>`).join('')}</div>
      <div class="pk-mount" id="${id}-proof" role="tabpanel" aria-labelledby="${id}-tab-Assembled"><figure class="pk-easel"><div class="pk-figure" aria-busy="true"></div><figcaption></figcaption></figure></div>
    </section>
    <aside class="pk-work">
      <section><h3>The setting instant</h3><p data-instant></p><div class="pk-date-row"><label>Choose midnight UTC<input type="date" aria-label="Volvelle setting date" min="${isoDay(MIN_TIME)}" max="${isoDay(MAX_TIME)}"></label><button type="button" data-match>Use atlas instant</button></div></section>
      <section class="pk-bench"><h3>At the workbench</h3><div class="pk-current"><label>Part to turn<select aria-label="Part to turn">${PLANETS.map((p, i) => `<option value="${i}">${p}</option>`).join('')}<option value="8">Setting rule</option></select></label><output data-degree></output></div>
      <input type="range" min="0" max="359.9" step="0.1" aria-label="Angle of the selected part"><p data-reading></p>
      <div class="pk-bench-actions"><button type="button" data-aim>Aim the rule</button><button type="button" data-align>Set hand to rule</button><button type="button" data-restore>Restore dated hands</button></div>
      <label class="pk-check"><input type="checkbox" checked data-rule> Show the setting rule</label></section>
      <section class="pk-print"><h3>Take the kit to paper</h3><div class="pk-print-row"><label>Paper size<select aria-label="Volvelle paper size">${Object.entries(
        FORMATS,
      )
        .map(
          ([k, p]) =>
            `<option value="${k}" ${k === initialFormat ? 'selected' : ''}>${p.name}</option>`,
        )
        .join(
          '',
        )}</select></label><button type="button" data-print disabled>Print all three sheets</button></div>
        <p>Choose actual size or 100%. The card records the calculated longitudes, including after you practise with the hands.</p>
        <div class="pk-saves" aria-label="Download self-contained sheets">${SHEETS.map((s, i) => `<a data-save="${s}" aria-disabled="true">↓ ${['Base', 'Hands', 'Setting card'][i]} SVG</a>`).join('')}</div>
      </section>
    </aside></div>
    <p class="pk-status" role="status">Inking the plates…</p><button type="button" data-retry hidden>Retry the engravings</button>
    <details class="pk-details"><summary>Materials and assembly</summary><p>Use card your printer accepts, or glue the sheets to light card and let them dry flat. You will need scissors, a suitable paper punch, a cutting mat and a small split pin long enough for the stack. Young makers should have an adult make the holes.</p>
    <p>Open the centres before cutting. Stack the longest hand first and the shortest last, then the rule and the Sun collar. The fastener should let the layers turn freely. Coincident hands can sit one above the other, and each planet has its own track. The printed card includes the stack order and a setting example.</p></details>`;
  host.append(root);
  const $ = <T extends Element = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const figure = $('.pk-figure'),
    caption = $('figcaption'),
    bench = $('.pk-bench');
  const date = $<HTMLInputElement>('.pk-date-row input'),
    picker = $<HTMLSelectElement>('.pk-current select'),
    slider = $<HTMLInputElement>('input[type="range"]');
  const ruleCheck = $<HTMLInputElement>('[data-rule]'),
    status = $('.pk-status'),
    print = $<HTMLButtonElement>('[data-print]');
  function inform(value: string) {
    status.textContent = value;
  }
  function selectPart(i: number) {
    selected = i;
    picker.value = String(i);
    syncHands();
  }
  function angleAtPart() {
    return selected < 8 ? hands[selected] : ruleAngle;
  }
  function setAngle(value: number) {
    if (!Number.isFinite(value)) return;
    const angle = wrap(value);
    if (selected === 8) {
      ruleAngle = angle;
      ruleCheck.checked = true;
    } else hands[selected] = angle;
    syncHands();
  }
  function syncHands() {
    if (tab !== 'Assembled') return;
    const wheel = figure.querySelector<SVGSVGElement>('.pk-wheel');
    if (wheel) {
      for (const g of wheel.querySelectorAll<SVGGElement>('[data-kit-hand]')) {
        const idx = PLANETS.findIndex((planet) => planet === g.dataset.kitHand);
        g.setAttribute('transform', `translate(${BOARD.x} ${BOARD.y}) rotate(${fmt(-hands[idx])})`);
        g.classList.toggle('pk-active', selected === idx);
      }
      const r = wheel.querySelector<SVGGElement>('[data-kit-rule]')!;
      r.setAttribute('transform', `translate(${BOARD.x} ${BOARD.y}) rotate(${fmt(-ruleAngle)})`);
      r.style.display = ruleCheck.checked ? '' : 'none';
      r.classList.toggle('pk-active', selected === 8);
    }
    const a = angleAtPart();
    picker.value = String(selected);
    slider.value = String((Math.round(wrap(a) * 10) % 3600) / 10);
    slider.setAttribute('aria-valuetext', longitudeText(a));
    $('[data-degree]').textContent = longitudeText(a);
    const isRule = selected === 8;
    if (isRule) {
      $('[data-reading]').textContent =
        'The straight edge passes through the Sun’s pin. Turn it to any degree division.';
    } else {
      const err = Math.abs(shortError(a, dated[selected]));
      $('[data-reading]').textContent =
        `${PLANETS[selected]} is calculated at ${longitudeText(dated[selected])}. Use the ${wholeMark(dated[selected])}° division. ${err < 0.05 ? 'The hand is on its dated bearing.' : `The hand is ${err.toFixed(1)}° from its dated bearing.`}`;
    }
    $<HTMLButtonElement>('[data-aim]').disabled = isRule;
    $<HTMLButtonElement>('[data-align]').disabled = isRule;
  }
  function show(next: Tab, focus = false) {
    tab = next;
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
      const on = button.dataset.tab === next;
      button.tabIndex = on ? 0 : -1;
      button.setAttribute('aria-selected', String(on));
      if (on && focus) button.focus();
    }
    $('.pk-mount').setAttribute('aria-labelledby', id + '-tab-' + next);
    bench.hidden = next !== 'Assembled';
    figure.classList.toggle('pk-is-wheel', next === 'Assembled');
    if (!assets) return;
    if (next === 'Assembled') {
      figure.innerHTML = assembled(assets, id + '-preview', hands);
      caption.textContent = 'Turn a hand by its planet, or use the workbench controls.';
      syncHands();
    } else {
      const picture = document.createElement('img');
      picture.src = proofUrls[next] ?? '';
      picture.alt = 'Printable ' + next.toLowerCase() + ' sheet of the paper volvelle';
      picture.width = 380;
      picture.height = 508;
      figure.replaceChildren(picture);
      caption.textContent = pageNotes[next];
    }
  }
  function printReady() {
    if (!assets || dead || !documents.Base || !documents.Hands || !documents.Settings) return;
    generation++;
    const rev = generation;
    print.disabled = true;
    press?.remove();
    const frame = document.createElement('iframe');
    frame.className = 'pk-print-frame';
    frame.title = 'Three printable paper volvelle sheets';
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.addEventListener(
      'load',
      async () => {
        if (dead || rev !== generation) return;
        try {
          const doc = frame.contentDocument;
          if (!doc || doc.querySelectorAll('.pk-leaf').length !== 3) return;
          await doc.fonts.ready;
          if (dead || rev !== generation) return;
          print.disabled = false;
        } catch {
          if (!dead && rev === generation)
            inform(
              'The assembled print preview could not open. The individual sheets are available below.',
            );
        }
      },
      { once: true },
    );
    frame.srcdoc = printDocument(format, [documents.Base, documents.Hands, documents.Settings]);
    press = frame;
    root.append(frame);
  }
  function compose() {
    if (!assets || dead) return;
    const old = proofUrls;
    proofUrls = {};
    documents = {};
    const stamp = new Date(instant).toISOString().replace(/:/g, '-').replace('.000', '');
    for (const sheet of SHEETS) {
      const xml = sheetSvg(sheet, assets, instant, dated, id);
      documents[sheet] = xml;
      const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
      proofUrls[sheet] = url;
      const link = $<HTMLAnchorElement>('[data-save="' + sheet + '"]');
      link.href = url;
      link.download = 'observer-atlas-volvelle-' + stamp + '-' + sheet.toLowerCase() + '.svg';
      link.setAttribute('aria-disabled', 'false');
    }
    $('[data-instant]').textContent = formatInstant(instant);
    date.value = isoDay(instant);
    figure.setAttribute('aria-busy', 'false');
    show(tab);
    printReady();
    for (const u of Object.values(old)) URL.revokeObjectURL(u);
  }
  function setInstant(t: number) {
    instant = t;
    dated = setting(astro, t);
    hands = dated.slice();
    ruleAngle = wholeMark(dated[selected === 8 ? 3 : selected]);
    compose();
    inform('');
  }
  async function prepare() {
    if (busy) return;
    busy = true;
    const rev = ++loadRevision;
    $('[data-retry]').hidden = true;
    inform('Inking the plates…');
    try {
      const result = await collectPrintAssets();
      if (dead || rev !== loadRevision) return;
      assets = result;
      compose();
      inform('');
    } catch {
      if (!dead && rev === loadRevision) {
        inform('A local illustration or typeface could not be prepared for print.');
        $('[data-retry]').hidden = false;
      }
    } finally {
      if (rev === loadRevision) busy = false;
    }
  }
  root.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('button');
      if (!button) return;
      if (button.dataset.tab) {
        show(button.dataset.tab as Tab);
        return;
      }
      if (button.hasAttribute('data-retry')) {
        void prepare();
        return;
      }
      if (button.hasAttribute('data-match') && state) {
        setInstant(state.time);
        return;
      }
      if (button.hasAttribute('data-aim') && selected < 8) {
        ruleAngle = wholeMark(dated[selected]);
        ruleCheck.checked = true;
        syncHands();
        inform(
          `Rule at ${wholeMark(dated[selected])}°, the nearest printed division to ${PLANETS[selected]}.`,
        );
        return;
      }
      if (button.hasAttribute('data-align') && selected < 8) {
        hands[selected] = ruleAngle;
        syncHands();
        inform(PLANETS[selected] + ' is aligned with the straight edge.');
        return;
      }
      if (button.hasAttribute('data-restore')) {
        hands = dated.slice();
        syncHands();
        inform('All eight hands are on their calculated bearings.');
        return;
      }
      if (button.hasAttribute('data-print') && !print.disabled && press?.contentWindow) {
        try {
          press.contentWindow.focus();
          press.contentWindow.print();
          inform('Prepared the three-sheet ' + FORMATS[format].name + ' kit.');
        } catch {
          inform(
            'This browser could not start printing. Save the three SVG sheets for your print software.',
          );
        }
      }
    },
    { signal },
  );
  $('.pk-tabs').addEventListener(
    'keydown',
    (ev) => {
      const e = ev as KeyboardEvent;
      if (!(e.target as Element).closest('[data-tab]')) return;
      const i = tabs.indexOf(tab);
      let n = i;
      if (e.key === 'ArrowLeft') n = (i + 3) % 4;
      else if (e.key === 'ArrowRight') n = (i + 1) % 4;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = 3;
      else return;
      e.preventDefault();
      show(tabs[n], true);
    },
    { signal },
  );
  picker.addEventListener(
    'change',
    () => {
      selectPart(Number(picker.value));
      if (selected === 8) {
        ruleCheck.checked = true;
        syncHands();
      }
    },
    { signal },
  );
  slider.addEventListener('input', () => setAngle(slider.valueAsNumber), { signal });
  ruleCheck.addEventListener('change', syncHands, { signal });
  function editDate(commit: boolean) {
    const t = atMidnight(date.value);
    if (t !== null) {
      if (t !== instant) setInstant(t);
    } else if (commit) {
      date.value = isoDay(instant);
      inform('Choose a UTC date between 1800 and 2050.');
    }
  }
  date.addEventListener('input', () => editDate(false), { signal });
  date.addEventListener('change', () => editDate(true), { signal });
  const paper = $<HTMLSelectElement>('.pk-print-row select');
  paper.addEventListener(
    'change',
    () => {
      format = paper.value as Format;
      printReady();
      inform('');
    },
    { signal },
  );
  function position(e: PointerEvent) {
    const matrix = figure.querySelector<SVGSVGElement>('.pk-wheel')?.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return Math.hypot(p.x - BOARD.x, p.y - BOARD.y) >= 8 ? p : null;
  }
  figure.addEventListener(
    'pointerdown',
    (e) => {
      if (tab !== 'Assembled' || !assets || e.button !== 0 || drag !== null) return;
      const point = position(e);
      if (!point) return;
      const part = (e.target as Element).closest<SVGGElement>('[data-kit-hand],[data-kit-rule]');
      if (part?.hasAttribute('data-kit-rule')) selectPart(8);
      else if (part?.dataset.kitHand) {
        const idx = PLANETS.findIndex((p) => p === part.dataset.kitHand);
        if (idx >= 0) selectPart(idx);
      }
      e.preventDefault();
      drag = e.pointerId;
      figure.setPointerCapture(e.pointerId);
      setAngle(longitudeOf(BOARD, point));
      inform('');
    },
    { signal },
  );
  figure.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId === drag) {
        const q = position(e);
        if (q) setAngle(longitudeOf(BOARD, q));
      }
    },
    { signal },
  );
  figure.addEventListener(
    'lostpointercapture',
    () => {
      drag = null;
    },
    { signal },
  );
  figure.addEventListener(
    'pointercancel',
    () => {
      drag = null;
    },
    { signal },
  );
  void prepare();
  return {
    update(s) {
      state = { ...s };
      const key = String(s.time) + '/' + s.planet;
      if (seen === key) return;
      seen = key;
      selected = PLANETS.indexOf(s.planet);
      setInstant(s.time);
    },
    destroy() {
      dead = true;
      generation++;
      loadRevision++;
      abort.abort();
      press?.remove();
      root.remove();
      for (const u of Object.values(proofUrls)) URL.revokeObjectURL(u);
      proofUrls = {};
      documents = {};
    },
  };
};
