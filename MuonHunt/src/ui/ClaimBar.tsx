// The claim: mark a find, weigh it, dig. Or say there is nothing, or pick a statement.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ClaimDraft, ClaimSign, GameStore, LevelDef, SiteDef, Vec3 } from '../contracts';
import { claimRadiusRange } from '../game/limits';
import { confidence, eastOf, height, meters, northOf, signed } from './format';
import { Icon, IconButton, Segmented, Slider } from './widgets';

/** the confidence gauge runs from 0 to this many sigma */
const GAUGE_SIGMA = 10;

function Gauge({ store, level, data }: { store: GameStore; level: LevelDef; data: boolean }): JSX.Element {
  const h = store.hypothesis.value;
  const sign = store.claim.value?.sign ?? 'void';
  if (level.meter === 'after') {
    return <div class="gauge is-quiet"><p>On this expedition, confidence is shown only after you dig.</p></div>;
  }
  if (!data || !h) {
    return (
      <div class="gauge is-quiet">
        <p>{data ? 'Weighing the evidence…' : 'Count some muons first: there is nothing to weigh yet.'}</p>
      </div>
    );
  }
  const words = confidence(h.sigma);
  const fill = Math.max(0, Math.min(1, h.sigma / GAUGE_SIGMA)) * 100;
  return (
    <div class={`gauge is-${words.strength} is-${sign}`}>
      <p class="gauge-line">
        <span>Confidence</span>
        <b>{signed(h.sigma)}{'σ'}</b>
        <span class="gauge-word">{words.word}</span>
      </p>
      <div class="gauge-bar" role="meter" aria-label="Confidence in sigma" aria-valuemin={0} aria-valuemax={GAUGE_SIGMA}
        aria-valuenow={Math.max(0, Math.min(GAUGE_SIGMA, h.sigma))} aria-valuetext={`${h.sigma.toFixed(1)} sigma, ${words.word}`}>
        <i style={{ width: `${fill}%` }} />
        <span class="gauge-tick" style={{ left: `${(4 / GAUGE_SIGMA) * 100}%` }}>4{'σ'}</span>
      </div>
      <small>Hunting for the best spot flatters this number, and other spots on the same line of sight can score as high.</small>
    </div>
  );
}

function Marker({ store, level, site, claim, data }: {
  store: GameStore; level: LevelDef; site: SiteDef; claim: ClaimDraft; data: boolean;
}): JSX.Element {
  const range = claimRadiusRange(site);
  const { min, max, voxelM } = site.analysis;
  // the mouse moves by a tenth of a meter; an arrow key by about a voxel (Shift: a tenth)
  const step = 0.1;
  const keyStep = Math.max(0.5, voxelM);
  const set = (axis: 0 | 1 | 2, value: number): void => {
    const center: Vec3 = [...claim.center];
    center[axis] = value;
    store.actions.updateClaim({ center });
  };
  const dig = (): void => store.actions.submit({ kind: 'sphere', ...claim });
  return (
    <div class="claim marking">
      <div class="claim-head">
        <div class="claim-title">
          <h2>Your marker</h2>
          <small>Drag it in the view, or use the sliders.</small>
        </div>
        <Segmented<ClaimSign> label="What you think is there" value={claim.sign} class="sign"
          options={[
            { value: 'void', label: <><i class="key key-void" aria-hidden="true" /> Empty space</> },
            { value: 'dense', label: <><i class="key key-dense" aria-hidden="true" /> Something dense</> },
          ]}
          onChange={(sign) => store.actions.updateClaim({ sign })} />
        <IconButton icon="close" label="Cancel the marker (Escape)" onClick={() => store.actions.cancelClaim()} />
      </div>
      <p class="kind-note">
        Pick the kind that matches the patch you are marking: cyan is <b>Empty space</b>, magenta is <b>Something dense</b>.
      </p>
      <div class="claim-sliders">
        <Slider label="East" min={min[0]} max={max[0]} step={step} keyStep={keyStep} value={claim.center[0]} live
          format={eastOf} onValue={(v) => set(0, v)} />
        <Slider label="North" min={-max[2]} max={-min[2]} step={step} keyStep={keyStep} value={-claim.center[2]} live
          format={northOf} onValue={(v) => set(2, -v)} />
        <Slider label="Height" min={min[1]} max={max[1]} step={step} keyStep={keyStep} value={claim.center[1]} live
          format={height} onValue={(v) => set(1, v)} />
        <Slider label="Size (radius)" min={range.min} max={range.max} step={0.1} keyStep={0.5} value={claim.radiusM} live
          format={meters} onValue={(radiusM) => store.actions.updateClaim({ radiusM })} />
      </div>
      <div class="claim-foot">
        <Gauge store={store} level={level} data={data} />
        <button type="button" class="btn primary dig" disabled={!data || store.busy.value} onClick={dig}>
          <Icon name="pick" size={20} />
          <span>Dig here<small>final answer</small></span>
        </button>
      </div>
    </div>
  );
}

function Choose({ store, level, data }: { store: GameStore; level: LevelDef; data: boolean }): JSX.Element | null {
  const [picked, setPicked] = useState<string | null>(null);
  if (level.answer.kind !== 'choose') return null;
  return (
    <div class="claim choose">
      <h2>{level.answer.question}</h2>
      <div class="choices" role="group" aria-label={level.answer.question}
        style={{ '--cols': Math.min(3, level.answer.options.length) } as Record<string, string | number>}>
        {level.answer.options.map((o) => (
          <button key={o.id} type="button" class="choice" aria-pressed={picked === o.id} onClick={() => setPicked(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
      <div class="choose-foot">
        <small>{data ? 'You get one answer.' : 'Count some muons before you answer.'}</small>
        <button type="button" class="btn primary" disabled={!data || picked === null || store.busy.value}
          onClick={() => picked && store.actions.submit({ kind: 'choice', optionId: picked })}>
          Answer
        </button>
      </div>
    </div>
  );
}

/** Shown while a claim can still be made. Its state (a picked answer, a "sure?") belongs to one
 *  level: the key gives each level a fresh one. */
export function ClaimBar({ store }: { store: GameStore }): JSX.Element | null {
  return <ClaimBarFor key={store.level.value?.id} store={store} />;
}

function ClaimBarFor({ store }: { store: GameStore }): JSX.Element | null {
  const level = store.level.value;
  const site = store.site.value;
  const claim = store.claim.value;
  const [sure, setSure] = useState(false);
  const slot = useRef<HTMLDivElement>(null);
  const before = useRef({ marking: claim !== null, sure: false });
  const marking = claim !== null;
  // each step swaps the control that had focus for another: put focus on its successor, so a
  // keyboard visitor is never dropped on the page
  useEffect(() => {
    const prev = before.current;
    before.current = { marking, sure };
    const box = slot.current;
    if (!box) return;
    const focus = (selector: string): void => box.querySelector<HTMLElement>(selector)?.focus?.({ preventScroll: true });
    if (marking && !prev.marking) focus('input[type="range"]');
    else if (!marking && prev.marking) focus('[data-mark]');
    else if (sure && !prev.sure) focus('[data-confirm]');
    else if (!sure && prev.sure) focus('[data-nothing]');
  }, [marking, sure]);
  if (!level || !site) return null;
  const data = (store.exposure.value?.detectorDays ?? 0) > 0 && (store.exposure.value?.muons ?? 0) > 0;

  let body: JSX.Element | null;
  if (level.answer.kind === 'choose') body = <Choose store={store} level={level} data={data} />;
  else if (claim) body = <Marker store={store} level={level} site={site} claim={claim} data={data} />;
  else if (sure) {
    body = (
      <div class="claim idle" role="group" aria-label="Confirm: nothing there">
        <div class="claim-lead">
          <h2>Nothing hidden there?</h2>
          <small>This is your final answer.</small>
        </div>
        <button type="button" class="btn primary" data-confirm onClick={() => store.actions.submit({ kind: 'nothing' })}>
          Yes, nothing there
        </button>
        <button type="button" class="btn" onClick={() => setSure(false)}>Back</button>
      </div>
    );
  } else {
    body = (
      <div class="claim idle">
        <div class="claim-lead">
          <h2>Found something?</h2>
          <small>{data ? 'Mark where it is, then dig.' : 'Count muons, then mark your find.'}</small>
        </div>
        <button type="button" class={`btn${data ? ' primary' : ''}`} data-mark onClick={() => store.actions.startClaim()}>
          <Icon name="target" size={18} /> Mark a find
        </button>
        <button type="button" class="btn" data-nothing disabled={!data} onClick={() => setSure(true)}>
          <Icon name="nothing" size={18} /> Nothing there
        </button>
      </div>
    );
  }
  return <div class="claim-slot" ref={slot}>{body}</div>;
}
