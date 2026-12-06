// "How it works": three pictures in words, with drawings made here (no assets).
import type { JSX } from 'preact';
import { useRef } from 'preact/hooks';
import { useFocusTrap, useScrolls } from './focus';
import { IconButton } from './widgets';

const SKY = '#1b1d3a';
const STONE = '#c99f68';
const IVORY = '#f3e6cc';
const VOID = '#59e0ff';
const INK = '#120f18';

/** muons falling on a pyramid, most of them stopping in the stone */
function RainArt(): JSX.Element {
  const streaks = [
    [28, 10, 52, 74], [70, 4, 84, 42], [108, 14, 120, 80], [150, 6, 156, 40], [176, 12, 196, 126],
    [222, 4, 212, 66], [250, 16, 238, 92], [284, 8, 262, 128], [48, 22, 76, 132], [132, 2, 141, 62],
  ];
  return (
    <svg viewBox="0 0 300 170" aria-hidden="true">
      <rect width="300" height="170" fill={SKY} />
      <rect y="138" width="300" height="32" fill="#6d4a3a" />
      <path d="M62 140L150 44l88 96z" fill={STONE} />
      <path d="M150 44l88 96h-88z" fill="#9d744c" />
      {streaks.map(([x1, y1, x2, y2], i) => (
        <g key={i}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={IVORY} stroke-width="1.6" stroke-linecap="round" opacity="0.85" />
          <circle cx={x2} cy={y2} r="2.6" fill="#fff8e8" />
        </g>
      ))}
    </svg>
  );
}

/** the same stone with and without a hole: more muons come through the hole */
function StopArt(): JSX.Element {
  const left = [40, 58, 76, 94];
  const right = [190, 208, 226, 244];
  const arrow = (x: number, y2: number, color: string): JSX.Element => (
    <g stroke={color} stroke-width="2" stroke-linecap="round" fill="none">
      <path d={`M${x} 118v${y2 - 118}M${x - 4} ${y2 - 5}l4 5 4-5`} />
    </g>
  );
  return (
    <svg viewBox="0 0 300 170" aria-hidden="true">
      <rect width="300" height="170" fill={SKY} />
      <rect x="22" y="44" width="106" height="74" fill={STONE} />
      <rect x="172" y="44" width="106" height="74" fill={STONE} />
      <rect x="196" y="64" width="46" height="32" rx="3" fill={INK} stroke={VOID} stroke-width="1.5" />
      {[...left, ...right].map((x) => (
        <path key={x} d={`M${x} 10v30M${x - 4} 35l4 5 4-5`} stroke={IVORY} stroke-width="2" fill="none" stroke-linecap="round" opacity="0.8" />
      ))}
      {arrow(58, 140, IVORY)}
      {arrow(208, 142, VOID)}
      {arrow(226, 142, VOID)}
      {arrow(244, 140, IVORY)}
      <text x="75" y="162" text-anchor="middle" fill={IVORY} font-size="11">solid: few get through</text>
      <text x="225" y="162" text-anchor="middle" fill={VOID} font-size="11">hollow: more do</text>
    </svg>
  );
}

/** a two-plate telescope and the picture it draws */
function ScopeArt(): JSX.Element {
  const cells: JSX.Element[] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const d = Math.hypot(x - 5, y - 2.5);
      const noise = ((x * 7 + y * 13) % 5) / 14;
      const fill = d < 1.2 ? VOID : d < 2.1 ? '#1f7d98' : `rgb(${34 + noise * 40},${30 + noise * 34},${48 + noise * 44})`;
      cells.push(<rect key={`${x},${y}`} x={168 + x * 14} y={26 + y * 14} width="14" height="14" fill={fill} />);
    }
  }
  return (
    <svg viewBox="0 0 300 170" aria-hidden="true">
      <rect width="300" height="170" fill={SKY} />
      <line x1="36" y1="12" x2="92" y2="150" stroke={IVORY} stroke-width="1.6" opacity="0.85" />
      <path d="M26 82h78l12-16H38z" fill="#3a2f55" stroke="#d9a45b" stroke-width="2" />
      <path d="M26 128h78l12-16H38z" fill="#3a2f55" stroke="#d9a45b" stroke-width="2" />
      <path d="M32 82v46M110 74v46" stroke="#d9a45b" stroke-width="1.5" />
      <circle cx="64.7" cy="82" r="4" fill="#fff8e8" />
      <circle cx="80" cy="120" r="4" fill="#fff8e8" />
      <text x="70" y="160" text-anchor="middle" fill={IVORY} font-size="11">two hits give a direction</text>
      {cells}
      <rect x="168" y="26" width="112" height="112" fill="none" stroke="#d9a45b" />
      <text x="224" y="160" text-anchor="middle" fill={VOID} font-size="11">the bright patch: a cavity</text>
    </svg>
  );
}

const STEPS: { title: string; text: string; art: () => JSX.Element }[] = [
  {
    title: 'Muons rain down',
    text: 'Cosmic rays from space hit the air and make muons, particles like heavy electrons. They fall all the time, from every part of the sky.',
    art: RainArt,
  },
  {
    title: 'Rock stops some',
    text: 'The more rock a muon has to cross, the less likely it gets through. So where there is a hidden room, a few more arrive than there should.',
    art: StopArt,
  },
  {
    title: 'Count, and the picture forms',
    text: 'A muon telescope notes the direction of each muon. Wait days, compare with what solid stone would give, and the room appears. Two telescopes tell you how far away it is.',
    art: ScopeArt,
  },
];

export function HowItWorks({ onClose, onTour }: { onClose: () => void; onTour?: () => void }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useFocusTrap(box, { initial: '.how-done' });
  // on a phone the three steps do not fit: the box scrolls, and the keyboard needs a way to scroll it
  const scrolls = useScrolls(body);
  return (
    <div class="modal-wrap" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal panel how" role="dialog" aria-modal="true" aria-labelledby="how-title" ref={box}
        tabIndex={-1}>
        <header class="modal-head">
          <h2 id="how-title">How it works</h2>
          <IconButton icon="close" label="Close" onClick={onClose} />
        </header>
        <div class="how-body" ref={body} tabIndex={scrolls ? 0 : undefined} role={scrolls ? 'region' : undefined}
          aria-label={scrolls ? 'How it works: the three steps' : undefined}>
        <ol class="how-steps">
          {STEPS.map((step, i) => {
            const Art = step.art;
            return (
              <li key={step.title}>
                <Art />
                <h3><span class="medal">{i + 1}</span> {step.title}</h3>
                <p>{step.text}</p>
              </li>
            );
          })}
        </ol>
        <div class="how-key">
          <span><i class="key key-void" aria-hidden="true" /> <b>Cyan, ring</b> more muons than expected: emptier</span>
          <span><i class="key key-dense" aria-hidden="true" /> <b>Magenta, slash</b> fewer: denser</span>
        </div>
        </div>
        <footer class="how-foot">
          <p>
            The sites are simplified models, and hidden rooms are invented unless a level says otherwise. Scattering
            of muons, detector flaws and other particles are not modelled.{' '}
            <a href="./validation.html">See how the physics checks out.</a>
          </p>
          <div class="how-buttons">
            {onTour ? (
              <button type="button" class="btn" onClick={onTour}>
                Take the guided tour
              </button>
            ) : null}
            <button type="button" class="btn primary how-done" onClick={onClose}>Got it</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
