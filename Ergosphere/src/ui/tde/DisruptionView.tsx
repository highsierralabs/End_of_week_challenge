// The disruption panel's content (plan T23): what is happening to a star that a hole is pulling
// apart. The encounter in words, the mass budget as a bar that adds up, the return rate against
// the t^(-5/3) law, and two camera buttons.
//
// The one thing to know before changing anything: the gas lives on the main thread (plan T22),
// not in the snapshot, so this view reads the fluid through the gas link (src/render/gas/link.ts)
// and redraws a few times a second while it is open. Without the link it still shows the
// worker's read-out of each encounter. It keeps no copy of anything between redraws.
import { useEffect, useState } from 'preact/hooks';
import { BODY_STRIDE, OFF_CHI, OFF_RADIUS, type SimSnapshot } from '../../contracts/sim';
import { type AppServices } from '../../contracts/ui';
import { tidalRadius } from '../../physics/tidal/index';
import { gasHistories, gasHistory, gasSource } from '../../render/gas/link';
import { TDE_SYSTEM_ID, type PoolView, type TdeEncounter, type TdeExtra } from '../../sph/index';
import { Button } from '../kit/Button';
import { PanelSection } from '../kit/Panel';
import { DataList, DataRow } from '../kit/Readouts';
import { BUDGET_LABELS, BUDGET_PARTS, betaText, fateText, massBudget, ratePlot } from './model';
import { RatePlot } from './RatePlot';
import './tde.css';

/** Redraws per second while the panel is open. */
const REDRAWS_PER_SECOND = 4;

function encountersOf(snapshot: SimSnapshot | null): readonly TdeEncounter[] {
  const extra = snapshot?.extras[TDE_SYSTEM_ID] as TdeExtra | undefined;
  return extra?.encounters ?? [];
}

/** The pool to show: the selected body's, else the one resolved last. */
function choosePool(pools: readonly PoolView[], selection: string | null): PoolView | null {
  if (pools.length === 0) return null;
  const chosen = pools.find((p) => p.bodyId === selection);
  if (chosen) return chosen;
  let best = pools[0]!;
  for (const p of pools) if ((gasHistory(p.bodyId)?.resolvedAt ?? -Infinity) > (gasHistory(best.bodyId)?.resolvedAt ?? -Infinity)) best = p;
  return best;
}

export function DisruptionView({ app }: { readonly app: AppServices }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000 / REDRAWS_PER_SECOND);
    return () => clearInterval(id);
  }, []);

  const snapshot = app.snapshot.peek();
  const selection = app.selection.peek();
  const encounters = encountersOf(snapshot);
  const source = gasSource();
  const pools = source?.pools() ?? [];
  const pool = choosePool(pools, selection);
  const encounter = encounters.find((e) => e.bodyId === (pool?.bodyId ?? selection)) ?? encounters[encounters.length - 1] ?? null;
  const name = (id: string): string => snapshot?.meta.find((m) => m.id === id)?.name ?? id;

  if (!pool && !encounter) {
    const past = gasHistories()[0];
    return (
      <div class="tde">
        <PanelSection>
          <p class="tde-text">
            {past ? 'The gas of the last star pulled apart is gone: swallowed, flown off or turned back into a star.' : 'No star is near enough to a black hole to be pulled apart.'} Throw a star close to a hole, or open a scene where it happens.
          </p>
          <div class="tde-row">
            <Button variant="primary" icon="star" onClick={() => app.openScenario('tde-star-torn-apart')}>A star torn apart</Button>
            <Button variant="quiet" icon="notes" onClick={() => app.openNote('tidal-radius')}>When a star is pulled apart</Button>
          </div>
        </PanelSection>
      </div>
    );
  }

  const bodyId = pool?.bodyId ?? encounter!.bodyId;
  const holeId = pool?.holeId ?? encounter?.heavyId ?? null;
  const index = snapshot?.meta.findIndex((m) => m.id === bodyId) ?? -1;
  const holeIndex = holeId !== null ? snapshot?.meta.findIndex((m) => m.id === holeId) ?? -1 : -1;
  const s = snapshot?.state;
  const holeMass = pool?.holeMass ?? 0;
  const starMass = pool?.initialMass ?? 0;
  // The star's radius from the body (a ghost keeps it), else from the tidal radius: r_t = R (M / m)^(1/3).
  const bodyRadius = s && index >= 0 ? s[index * BODY_STRIDE + OFF_RADIUS] ?? 0 : 0;
  const starRadius = bodyRadius > 0 ? bodyRadius : pool && holeMass > 0 && starMass > 0 ? pool.tidalRadius / Math.cbrt(holeMass / starMass) : 0;
  const spin = s && holeIndex >= 0 ? Math.hypot(s[holeIndex * BODY_STRIDE + OFF_CHI] ?? 0, s[holeIndex * BODY_STRIDE + OFF_CHI + 1] ?? 0, s[holeIndex * BODY_STRIDE + OFF_CHI + 2] ?? 0) : 0;
  const history = gasHistory(bodyId);
  const sinceClosest = history && snapshot && Number.isFinite(history.closest) && history.closestAt < history.lastSeen ? snapshot.t - history.closestAt : null;
  const budget = pool ? massBudget(pool, source?.energies(pool.id) ?? null) : null;
  const curve = pool && source ? source.fallback(pool.id, { bins: 28, tMin: undefined }) : null;
  const plot = pool && holeMass > 0 && starRadius > 0 ? ratePlot(curve, holeMass, spin, starMass, starRadius, sinceClosest) : null;
  const rt = encounter?.tidalRadius ?? (holeMass > 0 && starMass > 0 && starRadius > 0 ? tidalRadius(holeMass, starMass, starRadius) : 0);

  return (
    <div class="tde">
      <PanelSection title={name(bodyId)}>
        {encounter && <p class="tde-text" role="status">{fateText(encounter)}</p>}
        <DataList label="The encounter">
          {rt > 0 && <DataRow label="Tidal radius" value={app.format(rt, 'length')} note={holeMass > 0 ? `about ${(rt / holeMass).toFixed(0)} M` : undefined} />}
          {encounter && <DataRow label="Penetration factor" value={betaText(encounter.beta)} note="tidal radius over closest approach" />}
          {sinceClosest !== null && <DataRow label="Since the closest pass" value={app.format(sinceClosest, 'time')} />}
          {pool && <DataRow label="Gas particles" value={pool.count.toLocaleString('en-US')} />}
        </DataList>
      </PanelSection>

      {budget && (
        <PanelSection title="Where the star's mass is">
          <div class="tde-bar" role="img" aria-label={BUDGET_PARTS.filter((k) => budget.shares[k] > 0).map((k) => `${BUDGET_LABELS[k]} ${Math.round(100 * budget.shares[k])} percent`).join(', ')}>
            {BUDGET_PARTS.map((k) => (budget.shares[k] > 0 ? <span key={k} class={`tde-bar__part tde-part--${k}`} style={{ '--f': String(budget.shares[k]) }} /> : null))}
          </div>
          <DataList label="Mass of each part">
            {BUDGET_PARTS.filter((k) => k !== 'lost' || budget.parts.lost > 0).map((k) => (
              <DataRow key={k} label={BUDGET_LABELS[k]} adornment={<span class={`tde-key tde-part--${k}`} />} value={app.format(budget.parts[k], 'mass')} note={`${Math.round(100 * budget.shares[k])} percent`} />
            ))}
          </DataList>
          {budget.initial > 0 && Math.abs(budget.total / budget.initial - 1) > 0.01 && (
            <p class="tde-note">The parts add up to {Math.round((100 * budget.total) / budget.initial)} percent of the star's mass at the last reading.</p>
          )}
        </PanelSection>
      )}

      {plot && (
        <PanelSection title="How fast the gas comes back">
          <RatePlot plot={plot} label={`Return rate in solar masses per year against days since the closest pass, measured from the gas (${plot.measured.length} points) and the t to the -5/3 law. The first gas returns after about ${plot.firstReturnDays.toFixed(0)} days.`} />
          <ul class="tde-legend">
            <li><span class="tde-swatch tde-swatch--measured" />Measured from the gas</li>
            <li><span class="tde-swatch tde-swatch--law" />The t^-5/3 law</li>
            <li><span class="tde-swatch tde-swatch--first" />First return, about {plot.firstReturnDays.toFixed(0)} days</li>
            <li><span class="tde-swatch tde-swatch--eddington" />Eddington rate</li>
          </ul>
          <p class="tde-note">Days since the closest pass across, solar masses a year up, both on log scales. Each point is gas whose orbit brings it back at that time; the grey line marks now.</p>
        </PanelSection>
      )}

      <PanelSection title="Camera">
        <div class="tde-row">
          <Button icon="target" disabled={index < 0} onClick={() => app.camera.focus(bodyId)}>Follow the core</Button>
          <Button icon="orbit" disabled={index < 0 || holeId === null} onClick={() => app.camera.frame(holeId !== null ? [holeId, bodyId] : [bodyId])}>Follow the stream</Button>
          <Button variant="quiet" icon="notes" onClick={() => app.openNote('gas-reading-the-stream')}>Reading the stream</Button>
        </div>
      </PanelSection>
    </div>
  );
}
