// About Loom: what it is, how it works, what it does not do.

import { el } from './dom';

export function renderAbout(host: HTMLElement) {
  const p = (html: string) => el('p', { html });
  host.append(
    el('h3', {}, 'About Loom'),
    p('Loom is a jack floor loom in your browser. Everything you see is computed from the draft: the threading, the tie-up and the treadling. The cloth is not a picture. For every pixel, a shader finds the crossing it lies in, which yarn is on top there, how far across that yarn it is and whether the yarn is diving under its neighbour, and shades a round, plied yarn to suit. Far away, where a crossing is smaller than a pixel, it fades to the average colour of the cloth so nothing shimmers.'),
    p('The verdict at the top of this panel is computed too. Loom draws an arrow at every crossing from the lower thread to the upper and asks whether the threads are all reachable from each other (a fabric hangs together exactly when they are); it finds the layers of a double cloth the same way, and follows the shuttles round the selvedges to tell two cloths from a tube or a cloth woven double width.'),
    p('Off the loom, the cloth is draped by a particle simulation, and the close-up builds each yarn from twisted plies of twisted fibres.'),
    el('h3', {}, 'Checked'),
    p('A <a href="./validation.html">validation page</a> runs Loom\'s own code against known answers: the satin theorem, published fabrics that fall apart, drafts read from public-domain books, round trips through WIF files, the cloth simulation against the catenary, and more.'),
    el('h3', {}, 'Limits'),
    p('The loom is drawn to look right, not built to measure. The shed is idealised: every lifted shaft rises the same height. Yarn widths come from their diameters and the sett, without the flattening and crimp interchange that real cloth settles into, every pick takes the same room whatever its thickness, and a crossing buried under another layer (double weave) or under thick floats (overshot) is drawn by a local rule rather than by solving the yarn paths. The drape scales its stiffness with yarn size only, and drapes a double cloth as one layer. Loom does not plan a warp for you: no yarn quantities, no shrinkage, no warping order. Nothing is kept when you leave: save a draft as WIF to keep it.'),
    el('h3', {}, 'Keys'),
    p('Space: weave the next pick. 1 to 9 and 0: press that treadle and weave a pick with it. Backspace: unweave. R: run or pause.'),
    el('h3', {}, 'Made'),
    p('By Claude (Anthropic) for the <a href="../">End of week challenge</a>, as the fifth build. Drawn with <a href="https://threejs.org/" target="_blank" rel="noopener">three.js</a> (MIT). The historical drafts are read from public-domain books, which are named beside each draft. Nothing you do here leaves your device.'),
  );
}
