// The page: the loom in the middle, the weaving controls under it, and a drawer of tabs (the
// pattern book, the draft, the yarns and what the cloth will do, the tour, about).

import { type Draft, ends, picks, shaftsOf, MAX_SHAFTS, MAX_TREADLES, FIBRES, type Fibre, extendEnds, extendPicks } from '../../core/draft';
import { FAMILIES, LIBRARY } from '../../core/library';
import { readWif, writeWif, WifError } from '../../core/wif';
import { type Model } from '../model';
import { type Stage, type ViewId } from '../view/stage';
import { type Loom } from '../view/loom3d';
import { DraftView, type Hit } from './draftview';
import { el, clear, fmt, download } from './dom';
import { type Sound } from '../sound';
import { findBlocks, plan, samplePicture, weaveProfile, type Structure } from '../../core/profile';
import { yarn } from '../../core/yarns';

export type Tab = 'book' | 'draft' | 'yarns' | 'tour' | 'about';

export interface AppHooks {
  showOffLoom: (kind: 'scarf' | 'runner' | 'cushion') => void;
  showMacro: () => void;
  backToLoom: () => void;
}

export class App {
  readonly root: HTMLElement;
  readonly stageHost: HTMLElement;
  tab: Tab = 'book';
  running = false;
  paintYarn = 0;
  readonly draftView: DraftView;
  private drawer!: HTMLElement;
  private panel!: HTMLElement;
  private tabs!: HTMLElement;
  private status!: HTMLElement;
  private title!: HTMLElement;
  private runBtn!: HTMLButtonElement;
  private tip!: HTMLElement;
  private viewBar!: HTMLElement;
  private verdict!: HTMLElement;
  tourPanel: (host: HTMLElement) => void = () => {};
  aboutPanel: (host: HTMLElement) => void = () => {};
  offPanel: (host: HTMLElement) => void = () => {};

  constructor(host: HTMLElement, readonly model: Model, readonly stage: () => Stage | null, readonly loom: () => Loom | null, readonly sound: Sound, readonly hooks: AppHooks) {
    this.root = host;
    this.draftView = new DraftView(model);
    this.stageHost = el('div', { class: 'stagehost' });
    this.build();
    model.addEventListener('change', (ev) => this.onModel((ev as CustomEvent).detail as string));
    this.renderTab();
    this.updateStatus();
  }

  private build() {
    this.title = el('span', { class: 'draftname' }, this.model.draft.name);
    const views: [ViewId, string][] = [['weaver', 'Weaver'], ['fell', 'Fell'], ['side', 'Side'], ['under', 'Treadles'], ['top', 'Cloth']];
    this.viewBar = el('nav', { class: 'views' },
      ...views.map(([id, label]) => el('button', { 'data-view': id, onclick: () => this.goView(id) }, label)),
      el('button', { class: 'off', onclick: () => this.setTabOff() }, el('span', { class: 'long' }, 'Off the loom'), el('span', { class: 'short' }, 'Off loom')),
      el('button', { class: 'snd', onclick: () => this.toggleSound(), title: 'Loom sounds', 'aria-label': 'Loom sounds' }, 'Sound'),
    );
    const header = el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('b', {}, 'Loom'), el('span', { class: 'sep' }, '/'), this.title),
      this.viewBar,
    );
    this.runBtn = el('button', { class: 'run', onclick: () => this.toggleRun() }, 'Run') as HTMLButtonElement;
    const speed = el('input', { type: 'range', min: '0.5', max: '8', step: '0.5', value: '1', 'aria-label': 'Weaving speed' }) as HTMLInputElement;
    speed.addEventListener('input', () => { const l = this.loom(); if (l) l.speed = Number(speed.value); });
    this.status = el('div', { class: 'status' });
    const transport = el('div', { class: 'transport' },
      el('button', { class: 'weave primary', onclick: () => this.weaveOne(), title: 'Weave the next pick of the draft (space)' }, 'Weave a pick'),
      this.runBtn,
      el('label', { class: 'speed' }, el('span', {}, 'Speed'), speed),
      el('button', { class: 'repeat', onclick: () => this.weaveRepeat(), title: 'Weave the rest of the treadling at once' }, 'Weave a repeat'),
      el('button', { class: 'unweave', onclick: () => this.unweave(), title: 'Take out the last pick (backspace)' }, 'Unweave'),
      this.status,
    );
    this.tabs = el('div', { class: 'tabs', role: 'tablist' });
    for (const [id, label, short] of [['book', 'Pattern book', 'Book'], ['draft', 'Draft', 'Draft'], ['yarns', 'Yarns and cloth', 'Yarns'], ['tour', 'Tour', 'Tour'], ['about', 'About', 'About']] as [Tab, string, string][]) {
      this.tabs.append(el('button', { role: 'tab', 'data-tab': id, onclick: () => this.setTab(id) }, el('span', { class: 'long' }, label), el('span', { class: 'short' }, short)));
    }
    this.panel = el('div', { class: 'panel' });
    this.verdict = el('div', { class: 'verdict' });
    this.drawer = el('aside', { class: 'drawer' },
      el('div', { class: 'bar' }, this.tabs, el('button', { class: 'collapse', 'aria-label': 'Close the panel', onclick: () => this.drawer.classList.toggle('closed') }, '')),
      this.verdict,
      this.panel,
    );
    this.tip = el('div', { class: 'tooltip' });
    this.root.append(header, el('main', { class: 'main' }, this.stageHost, transport), this.drawer, this.tip);

    this.panel.addEventListener('rerender', () => { this.renderTab(); this.markView(); });
    this.draftView.onEdit = (h, ev, first) => this.editDraft(h, ev, first);
    this.draftView.onHover = (h, x, y) => this.hoverDraft(h, x, y);
    window.addEventListener('keydown', (ev) => this.key(ev));
    this.markView();
  }

  // --------------------------------------------------------------------------- weaving

  weaveOne() {
    const l = this.loom();
    if (!l) { this.model.weave(); return; }
    if (!l.group.visible) { this.hooks.backToLoom(); this.markView(); }
    this.sound.wake();
    // Draft picks already on their way through the loom have not reached the model yet; a pick of
    // your own in between does not move the draft on.
    const P = picks(this.model.draft);
    const k = (l.nextDraftPick() ?? this.model.next) % P;
    const p = this.model.draftPick(k);
    if (!l.enqueue({ mask: p.mask, yarn: p.yarn, treadles: this.model.draftTreadles(k), own: false, from: k }) && !this.running) this.hint('The loom is still busy with the picks already pressed.');
  }

  /** Press a treadle yourself: a pick of your own with that treadle's lift. */
  pressTreadle(t: number) {
    const d = this.model.draft;
    if (d.liftplan) { this.hint('This draft is a liftplan: it has no treadles to press.'); return; }
    if (t >= d.treadles) { this.hint(`This loom has ${d.treadles} treadle${d.treadles === 1 ? '' : 's'}.`); return; }
    const l = this.loom();
    const mask = (d.tieup[t] ?? []).reduce((m, s) => m | (1 << s), 0) >>> 0;
    this.sound.wake();
    if (!l) { this.model.weave({ mask }); return; }
    if (!l.group.visible) { this.hooks.backToLoom(); this.markView(); }
    if (!l.enqueue({ mask, yarn: this.model.draftPick(this.model.next).yarn, treadles: [t], own: true, from: -1 })) this.hint('The loom is still busy with the picks already pressed.');
  }

  /** A short message in the status line, for a few seconds. */
  hint(text: string) {
    this.status.textContent = text;
    this.status.classList.add('hint');
    clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => { this.status.classList.remove('hint'); this.updateStatus(); }, 2600);
  }
  private hintTimer = 0;

  toggleRun(on = !this.running) {
    this.running = on;
    this.runBtn.textContent = on ? 'Pause' : 'Run';
    this.runBtn.classList.toggle('on', on);
    if (on) this.sound.wake();
  }

  /** Called every frame: keep the loom fed while running. */
  tick() {
    const l = this.loom();
    // Only while the loom is in view: off the loom, Run waits.
    if (this.running && l && !l.busy && l.group.visible) this.weaveOne();
  }

  weaveRepeat() {
    const l = this.loom();
    l?.halt();
    const P = picks(this.model.draft);
    const left = P - this.model.next;
    for (let i = 0; i < (left > 0 ? left : P); i++) this.model.weave();
  }

  unweave() {
    const l = this.loom();
    if (l?.busy) return;
    this.model.unweave();
  }

  private key(ev: KeyboardEvent) {
    const t = ev.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (ev.key === ' ') { ev.preventDefault(); this.weaveOne(); }
    else if (ev.key === 'Backspace') { ev.preventDefault(); this.unweave(); }
    else if (/^[0-9]$/.test(ev.key)) { const n = ev.key === '0' ? 9 : Number(ev.key) - 1; this.pressTreadle(n); }
    else if (ev.key === 'r' || ev.key === 'R') this.toggleRun();
  }

  private toggleSound() {
    this.sound.toggle();
    this.viewBar.querySelector('.snd')!.classList.toggle('on', this.sound.on);
  }

  // ------------------------------------------------------------------------------ views

  goView(id: ViewId) {
    this.hooks.backToLoom();
    this.stage()?.setView(id);
    this.markView();
  }

  markView() {
    const v = this.stage()?.view;
    for (const b of this.viewBar.querySelectorAll<HTMLButtonElement>('button[data-view]')) b.classList.toggle('on', b.dataset.view === v);
    this.viewBar.querySelector('.off')!.classList.toggle('on', v === 'off' || v === 'macro');
  }

  private setTabOff() {
    this.toggleRun(false);
    this.hooks.showOffLoom('scarf');
    this.setTab('yarns');
    this.markView();
  }

  // -------------------------------------------------------------------------------- tabs

  setTab(t: Tab) {
    this.tab = t;
    this.drawer.classList.remove('closed');
    this.renderTab(true);
  }

  /** Draw the open tab again; `top` scrolls it back to its start (a new place, not an update). */
  renderTab(top = false) {
    const scroll = this.panel.scrollTop;
    for (const b of this.tabs.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', b.dataset.tab === this.tab);
    clear(this.panel);
    queueMicrotask(() => { this.panel.scrollTop = top ? 0 : scroll; });
    this.panel.className = `panel ${this.tab}`;
    if (this.tab === 'book') this.renderBook();
    else if (this.tab === 'draft') this.renderDraft();
    else if (this.tab === 'yarns') this.renderYarns();
    else if (this.tab === 'tour') this.tourPanel(this.panel);
    else this.aboutPanel(this.panel);
    this.renderVerdict();
  }

  private onModel(kind: string) {
    // A new warp (another draft, a WIF file, a re-threading) stops Run.
    if (kind === 'warp') this.toggleRun(false);
    if (kind === 'warp' || kind === 'draft') {
      this.title.textContent = this.model.draft.name;
      if (this.tab === 'draft') this.redrawDraft();
      else if (this.tab === 'book' || this.tab === 'yarns') this.renderTab();
      this.renderVerdict();
    } else if (this.tab === 'draft') this.draftView.draw();
    this.updateStatus();
  }

  updateStatus() {
    const n = this.model.cloth.length;
    const cm = n / this.model.draft.ppc;
    const P = picks(this.model.draft);
    this.status.textContent = `${n} pick${n === 1 ? '' : 's'} woven, ${fmt(cm, 1)} cm · next: pick ${this.model.next + 1} of ${P}${this.model.onDraft() ? '' : ' · off the draft'}`;
  }

  private renderVerdict() {
    const a = this.model.analysis;
    const v = a.hang.verdict;
    clear(this.verdict);
    const ok = v.kind === 'one';
    const fl = a.floats;
    const floatText = `Longest float: ${fl.longest} thread${fl.longest === 1 ? '' : 's'} (${fmt(fl.longestMm, 1)} mm)`;
    const long = fl.longestMm > 8;
    this.verdict.className = `verdict ${ok ? 'good' : v.kind === 'two' ? 'info' : 'bad'}`;
    const body = ok ? 'Every thread is held by the others.' : v.text;
    this.verdict.append(el('b', {}, ok ? 'It will hold.' : v.kind === 'two' ? 'Two layers.' : 'It will not hold.'), ' ', body, el('span', { class: long ? 'warn' : '' }, ` ${floatText}${long ? ': long enough to snag.' : '.'}`));
    if (a.problems.length) this.verdict.append(el('div', { class: 'problems' }, a.problems.join(' ')));
  }

  // -------------------------------------------------------------------------------- book

  private renderBook() {
    const host = this.panel;
    host.append(el('p', { class: 'lede' }, 'Put a draft on the loom. Each one is built from its structure, or read from a public-domain weaving book. Changing the draft cuts off the cloth.'));
    for (const fam of FAMILIES) {
      const items = LIBRARY.filter((e) => e.family === fam);
      if (!items.length) continue;
      host.append(el('h3', {}, fam));
      const list = el('div', { class: 'book' });
      for (const e of items) {
        const d = e.make();
        const sw = swatch(d, 84, 56);
        const card = el('button', { class: `card${this.model.entryId === e.id ? ' on' : ''}`, 'data-id': e.id, onclick: () => { this.loom()?.halt(); this.toggleRun(false); this.model.loadEntry(e.id); this.hooks.backToLoom(); this.markView(); } },
          sw,
          el('span', { class: 'txt' }, el('b', {}, e.name), el('span', {}, e.blurb), e.source ? el('em', {}, e.source) : null),
        );
        list.append(card);
      }
      host.append(list);
    }
    this.renderBlocks(host);
    host.append(el('h3', {}, 'Your own'));
    const file = el('input', { type: 'file', accept: '.wif,.WIF,text/plain', class: 'hidden' }) as HTMLInputElement;
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        const d = readWif(await f.text(), f.name.replace(/\.wif$/i, ''));
        this.loom()?.halt();
        this.model.load(d, null);
        this.setTab('draft');
      } catch (err) {
        alertLine(wifRow, err instanceof WifError ? err.message : `That file could not be read: ${String(err)}`);
        file.value = '';
      }
    });
    const wifRow = el('div', { class: 'row' },
      el('button', { onclick: () => file.click() }, 'Open a WIF file'),
      el('button', { onclick: () => this.exportWif() }, 'Save this draft as WIF'),
      file,
    );
    host.append(wifRow, el('p', { class: 'small' }, 'WIF, the Weaving Information File, is the format weaving programs exchange drafts in. The file stays on your device.'));
  }

  // ----------------------------------------------------------------------- block designer

  profileGrid: boolean[][] = samplePicture();
  profileStructure: Structure = 'summer-winter';

  /** Draw a picture in squares; Loom finds its blocks and weaves it in the structure chosen. */
  private renderBlocks(host: HTMLElement) {
    const box = el('div', { class: 'blocks' });
    const draw = () => {
      clear(box);
      const g = this.profileGrid;
      const b = findBlocks(g);
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const grid = el('div', { class: 'pgrid', style: `grid-template-columns: repeat(${g[0]!.length}, 1fr)` });
      for (let c = 0; c < g[0]!.length; c++) grid.append(el('span', { class: 'plabel', title: `This column is block ${letters[b.columns[c]!]}` }, letters[b.columns[c]!] ?? '?'));
      g.forEach((row, r) => row.forEach((on, c) => grid.append(el('button', { class: `pcell${on ? ' on' : ''}`, 'aria-label': `Row ${r + 1}, column ${c + 1}`, onclick: () => { g[r]![c] = !g[r]![c]; draw(); } }))));
      const structures: [Structure, string][] = [['overshot', 'Overshot'], ['summer-winter', 'Summer and winter'], ['double', 'Double weave']];
      const p = plan(b, this.profileStructure);
      box.append(
        el('div', { class: 'pside' }, grid,
          el('div', { class: 'row' },
            el('button', { onclick: () => { this.profileGrid = g.map((row) => row.map(() => false)); draw(); } }, 'Clear'),
            el('button', { onclick: () => { this.profileGrid = samplePicture(); draw(); } }, 'Start again'))),
        el('div', { class: 'pside' },
          el('p', { class: 'small' }, b.rows.every((r) => r.length === 0) ? 'Columns filled in the same rows can be threaded alike, so they are one block. Fill some squares to draw a picture.' : `Columns filled in the same rows can be threaded alike, so they are one block. This picture has ${b.count} block${b.count === 1 ? '' : 's'}.`),
          el('div', { class: 'row' }, ...structures.map(([s, label]) => el('button', { class: s === this.profileStructure ? 'on' : '', onclick: () => { this.profileStructure = s; draw(); } }, label))),
          el('p', { class: `small ${p.ok ? '' : 'warnline'}` }, p.why),
          el('button', { class: 'primary', disabled: !p.ok, onclick: () => this.weaveBlocks() }, 'Put it on the loom'),
        ),
      );
    };
    draw();
    host.append(el('h3', {}, 'Draw your own blocks'),
      el('p', { class: 'lede' }, 'Fill squares to draw a picture. Loom finds the blocks it needs and writes the threading, tie-up and treadling in the structure you choose.'),
      box);
  }

  private weaveBlocks() {
    const name = { overshot: 'Your blocks in overshot', 'summer-winter': 'Your blocks in summer and winter', double: 'Your blocks in double weave' }[this.profileStructure];
    const { draft } = weaveProfile(this.profileGrid, this.profileStructure, { light: yarn('cotton', 'natural'), dark: yarn(this.profileStructure === 'double' ? 'cotton' : 'wool', 'indigo'), tabby: yarn('cotton', 'natural') }, name);
    if (!draft) return;
    this.loom()?.halt();
    this.toggleRun(false);
    this.hooks.backToLoom();
    this.model.load(draft, null);
    this.setTab('draft');
  }

  exportWif() {
    const d = this.model.draft;
    const name = (d.name || 'draft').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'draft';
    download(`${name}.wif`, writeWif(d, 'Loom', '1.0'), 'text/plain');
  }

  // ------------------------------------------------------------------------------- draft

  private draftWrap!: HTMLElement;

  private renderDraft() {
    const d = this.model.draft;
    const host = this.panel;
    const num = (label: string, get: () => number, set: (n: number) => void, min: number, max: number) => {
      const out = el('span', { class: 'n' }, String(get()));
      return el('span', { class: 'stepper' }, el('span', { class: 'l' }, label),
        el('button', { 'aria-label': `Fewer ${label.toLowerCase()}`, onclick: () => { set(Math.max(min, get() - 1)); out.textContent = String(get()); } }, '-'), out,
        el('button', { 'aria-label': `More ${label.toLowerCase()}`, onclick: () => { set(Math.min(max, get() + 1)); out.textContent = String(get()); } }, '+'));
    };
    const loom = el('div', { class: 'tools' },
      num('Shafts', () => this.model.draft.shafts, (n) => this.setShafts(n), 1, MAX_SHAFTS),
      d.liftplan ? null : num('Treadles', () => this.model.draft.treadles, (n) => this.setTreadles(n), 1, MAX_TREADLES),
      num('Ends', () => ends(this.model.draft), (n) => this.model.edit((dd) => { Object.assign(dd, extendEnds(dd, n)); }, true), 4, 600),
      num('Picks', () => picks(this.model.draft), (n) => this.model.edit((dd) => { Object.assign(dd, extendPicks(dd, n)); }), 2, 600),
    );
    const zoom = el('div', { class: 'tools' },
      el('button', { onclick: () => { this.draftView.cell = Math.max(3, this.draftView.cell - 1); this.redrawDraft(); } }, 'Smaller'),
      el('button', { onclick: () => { this.draftView.cell = Math.min(16, this.draftView.cell + 1); this.redrawDraft(); } }, 'Larger'),
      el('button', { class: this.draftView.colour ? 'on' : '', onclick: (ev) => { this.draftView.colour = !this.draftView.colour; (ev.currentTarget as HTMLElement).classList.toggle('on', this.draftView.colour); this.redrawDraft(); } }, 'Colour'),
      d.liftplan ? null : el('button', { onclick: () => this.asDrawnIn(), title: 'Treadle in the order of the threading: tromp as writ' }, 'Treadle as drawn in'),
      el('button', { onclick: () => this.mirrorThreading() }, 'Mirror threading'),
      el('button', { onclick: () => this.clearDraft() }, 'Clear'),
    );
    const yarnPick = el('div', { class: 'tools yarnpick' }, el('span', { class: 'l' }, 'Paint with'),
      ...d.yarns.map((y, i) => el('button', { class: `sw${i === this.paintYarn ? ' on' : ''}`, style: `--c:${y.color}`, title: y.name, onclick: (ev) => { this.paintYarn = i; for (const b of yarnPick.querySelectorAll('.sw')) b.classList.remove('on'); (ev.currentTarget as HTMLElement).classList.add('on'); } }, String(i + 1))));
    this.draftWrap = el('div', { class: 'draftwrap' }, this.draftView.canvas);
    const panLabel = el('span', { class: 'l' });
    const pan = el('input', { type: 'range', min: '0', step: '1', 'aria-label': 'First end shown' }) as HTMLInputElement;
    const panRow = el('label', { class: 'pan' }, panLabel, pan);
    host.append(
      el('p', { class: 'lede' }, 'Click the threading to put an end on a shaft, the tie-up to tie a treadle to a shaft, the treadling to choose each pick\'s treadle (shift-click to press two). The colour strips set each thread\'s yarn. Changing the threading re-warps the loom.'),
      loom, zoom, yarnPick, panRow, this.draftWrap,
    );
    if (d.liftplan) panRow.before(el('p', { class: 'small' }, 'This draft is a liftplan: each pick lists the shafts it lifts. Loom lifts them directly, as a dobby or a table loom does, and draws no treadles; on a floor loom every different lift would need a treadle of its own.'));
    this.draftView.maxWidth = Math.max(240, this.panel.clientWidth - 30);
    this.draftView.draw();
    const E = ends(d);
    const setPan = () => {
      const n = this.draftView.shownEnds;
      panRow.style.display = n < E ? '' : 'none';
      pan.max = String(Math.max(0, E - n));
      pan.value = String(this.draftView.e0);
      panLabel.textContent = `Ends ${this.draftView.e0 + 1} to ${this.draftView.e0 + n} of ${E}`;
    };
    pan.addEventListener('input', () => { this.draftView.e0 = Number(pan.value); this.draftView.draw(); setPan(); });
    setPan();
  }

  redrawDraft() {
    if (this.tab !== 'draft') return;
    this.renderTab();
  }

  private editDraft(h: Hit, ev: PointerEvent, first: boolean) {
    const m = this.model;
    switch (h.region) {
      case 'threading': m.edit((d) => { d.threading[h.col] = d.threading[h.col] === h.row && first ? -1 : h.row; }, true); break;
      case 'tieup': m.edit((d) => { const t = d.tieup[h.col]!; const i = t.indexOf(h.row); if (i >= 0) t.splice(i, 1); else { t.push(h.row); t.sort((a, b) => a - b); } }); this.loom()?.rebuild(m.draft, m.cloth); break;
      case 'treadling': m.edit((d) => { const r = d.treadling[h.row]!; if (ev.shiftKey) { const i = r.indexOf(h.col); if (i >= 0) r.splice(i, 1); else r.push(h.col); } else d.treadling[h.row] = [h.col]; }); break;
      case 'liftplan': m.edit((d) => { const r = d.liftplan![h.row]!; const i = r.indexOf(h.col); if (i >= 0) r.splice(i, 1); else { r.push(h.col); r.sort((a, b) => a - b); } }); break;
      case 'warpColor': m.edit((d) => { d.warp[h.col] = this.paintYarn; }, true); break;
      case 'weftColor': m.edit((d) => { d.weft[h.row] = this.paintYarn; }); this.loom()?.rebuild(m.draft, m.cloth); break;
      case 'drawdown': m.setNext(h.row); break;
    }
    this.draftView.draw();
  }

  private hoverDraft(h: Hit | null, x: number, y: number) {
    if (!h) { this.hideTip(); return; }
    const d = this.model.draft;
    let text = '';
    if (h.region === 'threading') text = `End ${h.col + 1}: ${d.threading[h.col]! >= 0 ? `shaft ${d.threading[h.col]! + 1}` : 'not threaded'}. Click shaft ${h.row + 1} to move it there.`;
    else if (h.region === 'tieup') text = `Treadle ${h.col + 1}, shaft ${h.row + 1}: ${(d.tieup[h.col] ?? []).includes(h.row) ? 'tied (it lifts)' : 'not tied'}.`;
    else if (h.region === 'treadling') text = `Pick ${h.row + 1}: treadle ${(d.treadling[h.row] ?? []).map((t) => t + 1).join(' and ') || 'none'}.`;
    else if (h.region === 'liftplan') text = `Pick ${h.row + 1}: lifts shafts ${(d.liftplan?.[h.row] ?? []).map((s) => s + 1).join(', ') || 'none'}.`;
    else if (h.region === 'warpColor') text = `End ${h.col + 1}: ${d.yarns[d.warp[h.col]!]?.name}.`;
    else if (h.region === 'weftColor') text = `Pick ${h.row + 1}: ${d.yarns[d.weft[h.row]!]?.name}.`;
    else {
      const up = this.model.analysis.dd[h.row * ends(d) + h.col];
      text = `End ${h.col + 1}, pick ${h.row + 1}: the ${up ? 'warp' : 'weft'} is on top. Click to weave from this pick next.`;
    }
    this.showTip(text, x, y);
  }

  private setShafts(n: number) {
    this.model.edit((d) => {
      d.shafts = n;
      d.threading = d.threading.map((s) => (s >= n ? s % n : s));
      d.tieup = d.tieup.map((sh) => sh.filter((s) => s < n));
      if (d.liftplan) d.liftplan = d.liftplan.map((sh) => sh.filter((s) => s < n));
    }, true);
  }

  private setTreadles(n: number) {
    this.model.edit((d) => {
      while (d.tieup.length < n) d.tieup.push([]);
      d.tieup.length = n;
      d.treadles = n;
      d.treadling = d.treadling.map((ts) => ts.filter((t) => t < n));
    });
    this.loom()?.rebuild(this.model.draft, this.model.cloth);
  }

  private asDrawnIn() {
    this.model.edit((d) => {
      const P = picks(d);
      const seq = d.threading.filter((s) => s >= 0);
      // Each shaft is woven with the treadle tied like a straight twill: treadle = shaft.
      d.treadling = Array.from({ length: Math.max(P, 2) }, (_, p) => [Math.min(d.treadles - 1, seq[p % seq.length] ?? 0)]);
      d.weft = d.treadling.map((_, p) => d.weft[p % d.weft.length] ?? 0);
    });
  }

  private mirrorThreading() {
    this.model.edit((d) => {
      const E = ends(d), half = Math.ceil(E / 2);
      for (let e = half; e < E; e++) { d.threading[e] = d.threading[E - 1 - e]!; d.warp[e] = d.warp[E - 1 - e]!; }
    }, true);
  }

  private clearDraft() {
    this.model.edit((d) => {
      d.threading = d.threading.map(() => -1);
      d.tieup = d.tieup.map(() => []);
      d.treadling = d.treadling.map(() => []);
      if (d.liftplan) d.liftplan = d.liftplan.map(() => []);
    }, true);
  }

  // ------------------------------------------------------------------------------- yarns

  private renderYarns() {
    const host = this.panel;
    const d = this.model.draft;
    this.offPanel(host);
    host.append(el('h3', {}, 'Yarns'));
    d.yarns.forEach((y, i) => {
      const usedWarp = d.warp.filter((k) => k === i).length, usedWeft = d.weft.filter((k) => k === i).length;
      const color = el('input', { type: 'color', value: y.color, 'aria-label': `Colour of yarn ${i + 1}` }) as HTMLInputElement;
      color.addEventListener('change', () => this.setYarn(i, { color: color.value }));
      const fibre = el('select', { 'aria-label': `Fibre of yarn ${i + 1}` }, ...FIBRES.map((f) => el('option', { value: f, selected: f === y.fibre }, f))) as HTMLSelectElement;
      fibre.addEventListener('change', () => this.setYarn(i, { fibre: fibre.value as Fibre }));
      const dia = el('input', { type: 'range', min: '0.15', max: '1.6', step: '0.05', value: String(y.diameter), 'aria-label': `Thickness of yarn ${i + 1}` }) as HTMLInputElement;
      const diaOut = el('span', { class: 'n' }, `${fmt(y.diameter, 2)} mm`);
      dia.addEventListener('input', () => { diaOut.textContent = `${fmt(Number(dia.value), 2)} mm`; });
      dia.addEventListener('change', () => this.setYarn(i, { diameter: Number(dia.value) }));
      const twist = el('button', { class: 'twist', title: 'Direction of the final twist', onclick: () => this.setYarn(i, { twist: y.twist === 'S' ? 'Z' : 'S' }) }, `${y.twist} twist`);
      host.append(el('div', { class: 'yarn' }, color,
        el('div', { class: 'yname' }, el('b', {}, y.name), el('span', {}, `${usedWarp ? `${usedWarp} ends` : ''}${usedWarp && usedWeft ? ', ' : ''}${usedWeft ? `${usedWeft} picks${usedWarp ? '' : ' per repeat'}` : ''}${!usedWarp && !usedWeft ? 'not used' : ''}`)),
        fibre, el('label', { class: 'dia' }, dia, diaOut), twist));
    });
    const sett = el('input', { type: 'range', min: '3', max: '30', step: '0.5', value: String(d.epc), 'aria-label': 'Sett, ends per centimetre' }) as HTMLInputElement;
    const settOut = el('span', { class: 'n' }, `${fmt(d.epc, 1)} ends/cm (${fmt(d.epc * 2.54, 0)} epi)`);
    sett.addEventListener('input', () => { settOut.textContent = `${fmt(Number(sett.value), 1)} ends/cm (${fmt(Number(sett.value) * 2.54, 0)} epi)`; });
    sett.addEventListener('change', () => this.model.edit((dd) => { dd.epc = Number(sett.value); }, true));
    const beat = el('input', { type: 'range', min: '3', max: '30', step: '0.5', value: String(d.ppc), 'aria-label': 'Beat, picks per centimetre' }) as HTMLInputElement;
    const beatOut = el('span', { class: 'n' }, `${fmt(d.ppc, 1)} picks/cm`);
    beat.addEventListener('input', () => { beatOut.textContent = `${fmt(Number(beat.value), 1)} picks/cm`; });
    beat.addEventListener('change', () => this.model.edit((dd) => { dd.ppc = Number(beat.value); }, true));
    const cover = coverFactors(d);
    host.append(el('h3', {}, 'Sett and beat'),
      el('label', { class: 'slider' }, el('span', {}, 'Sett'), sett, settOut),
      el('label', { class: 'slider' }, el('span', {}, 'Beat'), beat, beatOut),
      el('p', { class: `small${cover.warp > 1.15 || cover.weft > 1.15 ? ' warnline' : ''}` }, coverText(cover, this.model.analysis.hang.verdict.kind === 'two')),
    );
  }

  /**
   * Change a yarn everywhere it is used, including the cloth already woven (a preview, not a
   * re-warp: the cloth is kept). Its name follows what it now is.
   */
  private setYarn(i: number, patch: Partial<Draft['yarns'][number]>) {
    this.model.edit((d) => {
      const y = d.yarns[i]!;
      Object.assign(y, patch);
      const fibre = y.fibre[0]!.toUpperCase() + y.fibre.slice(1);
      y.name = `${fibre}, ${fmt(y.diameter, 2)} mm, ${y.plies}-ply, ${y.twist} twist`;
    });
    this.loom()?.rebuild(this.model.draft, this.model.cloth);
  }

  // ------------------------------------------------------------------------------ tooltip

  showTip(text: string, x: number, y: number) {
    this.tip.textContent = text;
    this.tip.classList.add('on');
    const r = this.tip.getBoundingClientRect();
    const px = Math.min(window.innerWidth - r.width - 8, x + 14), py = Math.min(window.innerHeight - r.height - 8, y + 16);
    this.tip.style.transform = `translate(${Math.max(4, px)}px, ${Math.max(4, py)}px)`;
  }

  hideTip() { this.tip.classList.remove('on'); }
}

/** Share of the width the warp covers and of the length the weft covers: mean yarn diameter against spacing. */
export function coverFactors(d: Draft): { warp: number; weft: number } {
  const mean = (ids: number[]) => (ids.length ? ids.reduce((s, y) => s + (d.yarns[y]?.diameter ?? 0), 0) / ids.length : 0);
  const warpIds = d.warp.filter((_, e) => d.threading[e]! >= 0);
  return { warp: (mean(warpIds) / 10) * d.epc, weft: (mean(d.weft) / 10) * d.ppc };
}

function coverText(c: { warp: number; weft: number }, layers: boolean): string {
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  let s = `The warp covers ${pct(c.warp)} of the cloth's width and the weft ${pct(c.weft)} of its length, counting each yarn's diameter against its spacing${layers ? ', with both layers counted together' : ''}. `;
  if (c.warp > 1.15 || c.weft > 1.15) s += `More than the yarns can lie side by side: a real ${c.warp > 1.15 ? 'reed would not take this sett' : 'beater could not pack this beat'} without crushing them, and Loom draws them squeezed.`;
  else if (c.warp > 0.95 && c.weft > 0.95) s += 'Both close: a dense, stiff cloth.';
  else if (c.warp > c.weft * 1.5) s += 'The warp dominates: a warp-faced cloth.';
  else if (c.weft > c.warp * 1.5) s += 'The weft dominates: a weft-faced cloth.';
  else s += 'Near balanced.';
  return `${s} Changing the sett re-warps the loom and cuts off the cloth.`;
}

/** A little picture of a draft's drawdown, for the pattern book. */
export function swatch(d: Draft, w: number, h: number): HTMLCanvasElement {
  // One crossing to a CSS pixel, drawn at the screen's own pixel density so nothing is resampled.
  const dpr = Math.max(1, Math.round(Math.min(3, window.devicePixelRatio || 1)));
  const c = el('canvas', { class: 'swatch', width: String(w * dpr), height: String(h * dpr) }) as HTMLCanvasElement;
  c.style.width = `${w}px`; c.style.height = `${h}px`;
  const g = c.getContext('2d')!;
  const E = ends(d), P = picks(d);
  const cell = dpr * 2;
  const cols = Math.min(E, Math.ceil((w * dpr) / cell)), rows = Math.ceil((h * dpr) / cell);
  // Warp on top is drawn a little darker, so a cloth of one colour still shows its structure.
  const shade = new Map<string, string>();
  const dark = (hex: string) => {
    if (!shade.has(hex)) { const n = parseInt(hex.slice(1), 16); const k = 0.8; shade.set(hex, `rgb(${((n >> 16) & 255) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`); }
    return shade.get(hex)!;
  };
  const masks = (d.liftplan ? d.liftplan : d.treadling).map((_, p) => {
    if (d.liftplan) return d.liftplan[p]!.reduce((m, s) => m | (1 << s), 0);
    return d.treadling[p]!.reduce((m, t) => m | (d.tieup[t] ?? []).reduce((mm, s) => mm | (1 << s), 0), 0);
  });
  for (let r = 0; r < rows; r++) {
    const p = r % P;
    for (let e = 0; e < cols; e++) {
      const s = d.threading[e]!;
      const up = s >= 0 && (masks[p]! & (1 << s));
      const col = d.yarns[up ? d.warp[e]! : d.weft[p]!]!.color;
      g.fillStyle = up ? dark(col) : col;
      g.fillRect(e * cell, r * cell, cell, cell);
    }
  }
  return c;
}

/** A message just after the element given, replacing any earlier one there, until the next action. */
function alertLine(at: HTMLElement, text: string) {
  at.parentElement?.querySelectorAll('.alert').forEach((a) => a.remove());
  const p = el('p', { class: 'alert', role: 'alert' }, text);
  at.after(p);
  p.scrollIntoView({ block: 'nearest' });
}

export { shaftsOf };
