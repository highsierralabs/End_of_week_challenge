// A guided tour for someone who has never seen a loom: what each part does, how a draft is
// written, and what the structures in the pattern book are doing.

import { el, clear } from './dom';
import { type ViewId } from '../view/stage';

export interface TourActions {
  load: (id: string) => void;
  view: (id: ViewId) => void;
  weave: (picks: number) => void;
  weaveSlowly: () => void;
  tab: (t: 'draft' | 'yarns' | 'book') => void;
  untie: (shaft: number) => void;
  offLoom: (kind: 'scarf' | 'runner' | 'cushion') => void;
  macro: () => void;
  designer: () => void;
}

interface Stop {
  title: string;
  body: string[];
  go: (a: TourActions) => void;
  extra?: { label: string; run: (a: TourActions) => void }[];
}

export const STOPS: Stop[] = [
  {
    title: 'A machine for lifting threads',
    body: [
      'Cloth is two sets of threads crossing at right angles. The <b>warp</b> runs the length of the loom, wound on the warp beam at the back, over the back beam, through the heddles and the reed, to the cloth at the front. The <b>weft</b> is laid across it, one pass at a time. Each pass is a <b>pick</b>.',
      'Every warp end passes through the eye of one <b>heddle</b>, and every heddle hangs on one <b>shaft</b>. Lift a shaft and every end threaded on it goes up. Which shaft each end is on is the <b>threading</b>.',
      'The shafts are lifted from below. Each <b>treadle</b> is tied by cords to some of the <b>lams</b>; pressing it pulls them down, and the jacks on top lift those shafts. Which shafts each treadle lifts is the <b>tie-up</b>. Hover over any part of the loom, or tap it, for its name.',
    ],
    go: (a) => { a.load('twill22'); a.view('side'); },
  },
  {
    title: 'The shed',
    body: [
      'Press a treadle and the warp parts: the lifted ends form an upper sheet, the rest a lower one, and the wedge between them is the <b>shed</b>. The shuttle carries the weft through it on a bobbin. Then the <b>beater</b> swings the reed forward and packs the new pick against the edge of the cloth, the <b>fell</b>.',
      'Release the treadle, press the next, throw the shuttle back. That is all weaving is. Everything else is choosing which threads go up.',
      'Press <b>Weave a pick</b> (or the space bar) to weave the draft\'s next pick, or press a treadle yourself: click it, or use the number keys. Backspace takes a pick out again.',
    ],
    go: (a) => { a.load('twill22'); a.view('fell'); a.weave(30); a.weaveSlowly(); },
  },
  {
    title: 'Plain weave',
    body: [
      'Thread the ends alternately on two shafts and lift them in turn: every pick goes over one end and under the next, and the next pick does the opposite. That is plain weave, the oldest cloth there is and the firmest for the yarn in it, because every thread changes sides at every crossing.',
      'Here the warp is undyed cotton and the weft is madder red, so the face is a fine check of the two.',
    ],
    go: (a) => { a.load('plain'); a.weave(120); a.view('top'); },
  },
  {
    title: 'Writing it down',
    body: [
      'Weavers write a draft on squared paper. Across the top, the <b>threading</b>: one column per end, a mark on the row of its shaft. At the top right, the <b>tie-up</b>: one column per treadle, marks on the shafts it lifts. Down the right, the <b>treadling</b>: one row per pick, a mark on the treadle pressed.',
      'The picture in the middle, the <b>drawdown</b>, is not drawn by anyone. It follows: the end in column <i>e</i> is on top of pick <i>p</i> exactly when its shaft is one of the shafts the pick\'s treadle lifts. It is the product of three yes-or-no tables, which is why looms were among the first machines to be programmed.',
      'The Draft tab shows this draft. Click any square to change it, and the drawdown, the verdict at the top and the loom all follow.',
    ],
    go: (a) => { a.load('plain'); a.view('weaver'); },
    extra: [{ label: 'Open the draft', run: (a) => a.tab('draft') }],
  },
  {
    title: 'Twill: a step to the side',
    body: [
      'Thread four shafts in order, 1 2 3 4, and tie each treadle to lift two neighbouring shafts, each one step along from the last. Pressed in order, the crossings move one end over at every pick and line up into a diagonal. That is <b>twill</b>.',
      'Lift three shafts of four instead of two and the warp covers three quarters of the face: a warp-faced twill. With an indigo warp and a white weft, that is denim. Its back is mostly white.',
    ],
    go: (a) => { a.load('denim'); a.weave(160); a.view('top'); },
    extra: [{ label: 'Show me 2/2 twill', run: (a) => { a.load('twill22'); a.weave(160); a.view('top'); } }],
  },
  {
    title: 'Turning the twill',
    body: [
      'Reverse the threading, 1 2 3 4 3 2 1, and the diagonal turns at every point. Treadle it the same way and it turns in both directions: diamonds. Reverse it with a skip instead, 1 2 3 4 then 2 1 4 3, and the twill breaks cleanly: herringbone.',
      'Nothing about the loom changed between these and a plain twill. Only the order of the threads on the shafts.',
    ],
    go: (a) => { a.load('diamond'); a.weave(200); a.view('top'); },
    extra: [{ label: 'Show me herringbone', run: (a) => { a.load('herringbone'); a.weave(160); a.view('top'); } }],
  },
  {
    title: 'Satin: hiding the crossings',
    body: [
      'In a satin every end goes under one pick in five, or eight, or more, and the places where it does are scattered so that no two touch, not even at a corner. The face is long floats of warp lying side by side, which is why satin shines.',
      'Scattering them is arithmetic: on <i>n</i> shafts, each pick moves the crossing on by a step <i>m</i> that shares no factor with <i>n</i> and is not 1 or <i>n</i> - 1. There is such a step for every <i>n</i> from 5 up, except 6. So there is no satin on four shafts, nor on six.',
    ],
    go: (a) => { a.load('satin8'); a.weave(160); a.view('fell'); },
  },
  {
    title: 'Colour and weave',
    body: [
      'Houndstooth is a plain 2/2 twill. All the pattern comes from the order of the colours: four dark ends, four light, and the same in the weft. The diagonals of the twill and the stripes of colour together make the hooked check.',
      'Log cabin does the same with plain weave: dark and light alternate, and where the order swaps, the little lines turn through a right angle.',
    ],
    go: (a) => { a.load('houndstooth'); a.weave(160); a.view('top'); },
    extra: [{ label: 'Show me log cabin', run: (a) => { a.load('logcabin'); a.weave(160); a.view('top'); } }],
  },
  {
    title: 'Overshot',
    body: [
      'A coverlet on four shafts. Two shuttles take turns: a fine <b>tabby</b> weft, which weaves plain cloth with the warp (shafts 1 and 3, then 2 and 4), and a thick, coloured <b>pattern</b> weft, which floats over the blocks of ends its treadle leaves down and so draws the pattern.',
      'The threading is built from four overlapping blocks, 1-2, 2-3, 3-4 and 4-1, and every thread alternates odd and even shafts so the tabby always works. American households wove coverlets like this through the nineteenth century. This is Honeysuckle, the worked example in Mary Meigs Atwater\'s Shuttle-Craft Book of 1928, threaded and treadled exactly as she printed it; the pattern book has eleven more drafts read from that book and from Edward Worst\'s of 1918.',
    ],
    go: (a) => { a.load('honeysuckle'); a.weave(300); a.view('top'); },
    extra: [{ label: 'Whig Rose', run: (a) => { a.load('whigrose'); a.weave(420); a.view('top'); } }],
  },
  {
    title: 'Summer and winter',
    body: [
      'A block weave with a rule built into the threading: every unit is 1, pattern, 2, pattern, so a tie-down end comes up through the pattern weft at every fourth end. However large the design, no float is longer than three threads, so the cloth wears well.',
      'Where the pattern shows on one face, the other face shows the ground: dark on one side, light on the other. Summer, and winter.',
      'Block weaves are designed as pictures in squares. Draw one in the pattern book and Loom finds its blocks, says how many shafts each structure needs for them, and writes the draft.',
    ],
    go: (a) => { a.load('sw-snowflake'); a.weave(240); a.view('top'); },
    extra: [{ label: 'Draw your own blocks', run: (a) => a.designer() }],
  },
  {
    title: 'Two cloths at once',
    body: [
      'Thread one cloth on shafts 1 and 3 and another on 2 and 4. When the upper cloth is woven, only its own ends go up. When the lower cloth is woven, all of the upper one goes up out of the way. Two cloths grow at once, one on top of the other.',
      'Loom works out what comes off the loom from the crossings alone. Each crossing says which of two threads is on top; a set of threads can be lifted clean away when nothing outside the set lies on top of anything in it. Here the threads fall into two such layers. With two shuttles they are two cloths; with one shuttle going round them, the weft joins them at both edges into a tube; going top, bottom, bottom, top, it joins them at one edge only, and the cloth opens out to twice the width of the loom.',
    ],
    go: (a) => { a.load('dw-two'); a.weave(100); a.view('fell'); },
    extra: [
      { label: 'A tube', run: (a) => { a.load('dw-tube'); a.weave(100); a.view('fell'); } },
      { label: 'Double width', run: (a) => { a.load('dw-width'); a.weave(100); a.view('fell'); } },
      { label: 'Squares', run: (a) => { a.load('dw-blocks'); a.weave(180); a.view('top'); } },
    ],
  },
  {
    title: 'Will it hold?',
    body: [
      'Not every draft makes cloth. If an end is on a shaft no treadle ever lifts, it lies under every pick and can be pulled straight out. Untie shaft 4 from this twill and see what the verdict at the top says.',
      'The test is exact: draw an arrow at each crossing from the lower thread to the upper. A set of threads can be lifted off when no arrow leaves it, so the cloth holds together if and only if you can get from any thread to any other along the arrows. It is the lift-off test of the mathematicians who study fabrics (Grunbaum and Shephard; Clapham, \'When a fabric hangs together\', 1980), and it catches designs where every thread goes over and under and the cloth still comes apart: the validation page has three, from Hoskins and Thomas. On a loom, the weft turning at the selvedges adds the joins that make tubes.',
      'The verdict also gives the longest float: a thread passing over more than about 8 mm is likely to snag.',
    ],
    go: (a) => { a.load('twill22'); a.view('weaver'); },
    extra: [{ label: 'Untie shaft 4', run: (a) => a.untie(3) }],
  },
  {
    title: 'Off the loom',
    body: [
      'Cut the cloth off and it becomes a thing. Loom weaves the draft to the length of a scarf, a table runner or a cushion and drapes it under gravity, with the cloth simulated as a mesh of particles held at their spacing.',
      'Then look closer. Each yarn is two plies twisted together, and each ply a bundle of twisted fibres. The direction of the final twist, S or Z, catches the light differently, and it is set in the Yarns tab.',
    ],
    go: (a) => { a.load('houndstooth'); a.offLoom('scarf'); },
    extra: [
      { label: 'A table runner', run: (a) => { a.load('sw-snowflake'); a.offLoom('runner'); } },
      { label: 'A cushion', run: (a) => { a.load('dw-blocks'); a.offLoom('cushion'); } },
      { label: 'Closer: the yarn', run: (a) => a.macro() },
    ],
  },
];

export class Tour {
  index = 0;
  get length(): number { return STOPS.length; }

  constructor(private actions: TourActions, private rerender: () => void) {}

  go(i: number) {
    this.index = Math.max(0, Math.min(STOPS.length - 1, i));
    STOPS[this.index]!.go(this.actions);
    this.rerender();
  }

  render(host: HTMLElement) {
    clear(host);
    const s = STOPS[this.index]!;
    const nav = el('div', { class: 'tournav' },
      el('button', { disabled: this.index === 0, onclick: () => this.go(this.index - 1) }, 'Back'),
      el('span', { class: 'count' }, `${this.index + 1} of ${STOPS.length}`),
      el('button', { class: 'next', disabled: this.index === STOPS.length - 1, onclick: () => this.go(this.index + 1) }, 'Next'),
    );
    const body = el('div', { class: 'stopbody' });
    for (const p of s.body) body.append(el('p', { html: p }));
    host.append(el('div', { class: 'tour' },
      nav,
      el('h2', {}, s.title),
      body,
      el('div', { class: 'row' },
        el('button', { onclick: () => this.go(this.index) }, 'Show me again'),
        ...(s.extra ?? []).map((x) => el('button', { onclick: () => x.run(this.actions) }, x.label))),
      el('ol', { class: 'stops' }, ...STOPS.map((st, i) => el('li', { class: i === this.index ? 'on' : '' }, el('button', { onclick: () => this.go(i) }, st.title)))),
    ));
  }
}
