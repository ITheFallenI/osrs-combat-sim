import { useEffect, useRef } from 'react';
import {
  type ColosseumSolvePlan,
  type SolverFrame,
  solverNpcLabels,
  solverPrayerLabel,
} from '../../scenario/colosseumSimulation';
import { hasWarband } from '../../scenario/colosseumSolver';
import type { CustomScenarioConfig } from '../../scenario/customScenario';
import type { useColosseumSolver } from './useColosseumSolver';

type Solver = ReturnType<typeof useColosseumSolver>;
export type WatchSolve = (scenario: CustomScenarioConfig, plan: ColosseumSolvePlan, startFrame: number) => void;

function risks(plan: ColosseumSolvePlan) {
  const labels = [];
  if (plan.clashCount)
    labels.push(
      plan.clashCount +
        (plan.possibleClashes === plan.clashCount ? ' possible' : '') +
        ' clash' +
        (plan.clashCount === 1 ? '' : 'es'),
    );
  if (plan.hazardCount) labels.push(`${plan.hazardCount} hazard${plan.hazardCount === 1 ? '' : 's'}`);
  return labels.join(' · ') || (plan.attackCount ? '0 clashes' : 'No attacks');
}

function EventDetails({ frame }: { frame: SolverFrame }) {
  return (
    <>
      {frame.moveNote && <span className="rl-solver-row__move">{frame.moveNote}</span>}
      {frame.hazards.length > 0 && <span className="rl-solver-row__clash">{frame.hazards.join(', ')}</span>}
      {frame.isClash && (
        <span className="rl-solver-row__clash">{frame.dependsOnOrbs ? 'Possible clash' : 'Clash'}</span>
      )}
      {frame.recommendedPrayer && (
        <span className={`rl-prayer-pill rl-prayer-pill--${frame.recommendedPrayer}`}>
          {frame.recommendedPrayer === 'manticore_unknown'
            ? 'Read orbs'
            : `Pray ${solverPrayerLabel(frame.recommendedPrayer)}`}
        </span>
      )}
      {frame.events.map((e) => (
        <span className="rl-solver-row__actors" key={e.actorId + e.kind}>
          {e.npcLabel}
          {e.kind === 'arrival' ? ' arrives' : e.kind === 'charge' ? ' charges' : e.orbIndex ? ` ${e.orbIndex}/3` : ''}
          {frame.hazards.length > 0 && <span className="rl-solver-row__clash">{frame.hazards.join(', ')}</span>}
          {frame.isClash && e.style && ` (${solverPrayerLabel(e.style)})`}
        </span>
      ))}
    </>
  );
}

export function SolveReplayCue({
  plan,
  index,
  onBack,
}: {
  plan: ColosseumSolvePlan;
  index: number;
  onBack: () => void;
}) {
  const frame = plan.frames[index - 1];
  const next = plan.timeline.find((f) => f.tickOffset >= index);
  return (
    <div className="rl-solve-cue">
      <div className="rl-solver-head">
        <strong>
          {frame ? `T+${frame.tickOffset}` : 'Start'} · {plan.name}
        </strong>
        <button className="rl-btn rl-btn--sm" type="button" onClick={onBack}>
          Back to solver
        </button>
      </div>
      {frame && (frame.events.length > 0 || frame.moveNote || frame.hazards.length > 0) && (
        <div className="rl-solver-row__events">
          Now <EventDetails frame={frame} />
        </div>
      )}
      {plan.pull && frame && (
        <div>
          {plan.pull.label} {frame.tickOffset >= plan.pull.alignedAt ? 'aligned' : `aligns at T+${plan.pull.alignedAt}`}
        </div>
      )}
      {next && (
        <div className="rl-solver-row__events">
          Next T+{next.tickOffset} <EventDetails frame={next} />
        </div>
      )}
      {!next && <span>End of plan at T+{plan.frames.length - 1}</span>}
    </div>
  );
}

export function ColosseumSolverPanel({
  scenario,
  solver,
  onPresets,
}: {
  scenario: CustomScenarioConfig;
  solver: Solver;
  onPresets: () => void;
}) {
  const { report, plan, frame, tick, horizon } = solver;
  const timeline = useRef<HTMLDivElement>(null);
  const activeRow = plan?.timeline.find((f) => f.tickOffset >= tick);
  useEffect(() => {
    const scroller = timeline.current;
    const row = scroller?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!activeRow || !scroller || !row) return;
    const offset = row.offsetTop - scroller.scrollTop;
    if (offset < 0 || offset + row.offsetHeight > scroller.clientHeight) scroller.scrollTop = row.offsetTop;
  }, [activeRow]);
  const mixed = hasWarband(scenario) && scenario.placements.some((p) => !p.kind.startsWith('fremennik'));
  const late = scenario.placements.filter((p) => (p.spawnDelayTicks ?? 0) >= horizon).length;
  const [px, py] = frame?.playerTile ?? scenario.playerTile;
  const best = report?.solutions[0];
  const easy = report?.easiest;
  const target = plan?.isolated;
  const pull = report?.solutions.find((p) => p.isolated?.kind === 'minotaur' && p.pull);
  const tracked = frame?.npcs.find((n) => n.id === plan?.pull?.actorId);
  return (
    <div className="rl-card rl-solver-card">
      <div className="rl-solver-head">
        <strong>Wave Auto-Solver</strong>
        {report && report.tested > 0 && <span>{report.tested} routes tested</span>}
      </div>
      {!scenario.placements.length ? (
        <>
          <p className="rl-card__muted rl-solver-empty">Place mobs in Inspector or start with a hard spawn.</p>
          <button type="button" className="rl-btn rl-btn--primary" onClick={onPresets}>
            Choose a preset
          </button>
        </>
      ) : (
        <>
          <div className="rl-solver-head">
            <select
              className="rl-scenario-select"
              aria-label="Solve length"
              value={horizon}
              onChange={(e) => solver.setHorizon(Number(e.target.value))}
            >
              <option value={28}>28 ticks · opener</option>
              <option value={48}>48 ticks</option>
              <option value={84}>84 ticks · gate</option>
              {(horizon === 228 || scenario.placements.some((p) => (p.spawnDelayTicks ?? 0) >= 84)) && (
                <option value={228}>228 ticks · late spawns</option>
              )}
            </select>
            <select
              className="rl-scenario-select"
              aria-label="Attack range"
              title="Effective attack range after modifiers"
              value={solver.range}
              onChange={(e) => solver.setRange(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((distance) => (
                <option key={distance} value={distance}>
                  {distance === 1 ? 'Melee' : `Range ${distance}`}
                </option>
              ))}
            </select>
            {mixed && (
              <label className="rl-check-row">
                <input type="checkbox" checked={solver.warband} onChange={(e) => solver.setWarband(e.target.checked)} />
                Warband
              </label>
            )}
          </div>
          <div className="rl-solver-note">
            Fresh timers. Movement and prayers, no kills.
            {mixed && !solver.warband && ' Warband removed for this preview.'}
            {scenario.reinforcements?.length
              ? horizon <= 66
                ? ' Gate adds at +66 are outside this plan.'
                : ' Gate uses one sample spawn.'
              : ''}
            {late > 0 && ` ${late} late spawn(s) outside this plan.`}
          </div>
          {solver.error ? (
            <p role="alert" className="rl-solver-row__clash">
              {solver.error}
            </p>
          ) : !report || !plan || !frame || !best || !easy ? (
            <p role="status">Checking pillar routes... {solver.progress}</p>
          ) : (
            <>
              <div className="rl-solver-plans">
                {[best, easy].map((choice, i) => (
                  <button
                    type="button"
                    key={i ? 'easy' : 'best'}
                    className={`rl-solver-plan-btn${choice === plan && (best !== easy || i === 0) ? ' rl-solver-plan-btn--active' : ''}`}
                    onClick={() => solver.select(report.solutions.indexOf(choice))}
                    aria-pressed={choice === plan}
                    title={
                      i
                        ? 'Fewer manual inputs and fewer back-to-back clicks, at equal risk'
                        : 'Fewest clashes and hazard hits, then fewer threats and attacks'
                    }
                  >
                    <span className="rl-solver-plan-btn__head">
                      <span className="rl-solver-plan-btn__name">
                        {i ? 'Least effort' : 'Best solve'} · {i && best === easy ? 'Same route' : choice.name}
                      </span>
                      <span
                        className={`rl-solver-badge rl-solver-badge--${choice.hazardCount ? 'clash' : choice.verdict}`}
                      >
                        {risks(choice)}
                      </span>
                    </span>
                    <span className="rl-solver-plan-btn__summary">
                      {choice.inputs} input{choice.inputs === 1 ? '' : 's'} · {choice.waypoints.length} move
                      {choice.waypoints.length === 1 ? '' : 's'} · {choice.switchCount} prayer switch
                      {choice.switchCount === 1 ? '' : 'es'} · {choice.attackCount} attack
                      {choice.attackCount === 1 ? '' : 's'}
                    </span>
                  </button>
                ))}
                {pull && pull !== best && pull !== easy && (
                  <button
                    type="button"
                    className={`rl-solver-plan-btn${pull === plan ? ' rl-solver-plan-btn--active' : ''}`}
                    aria-pressed={pull === plan}
                    onClick={() => solver.select(report.solutions.indexOf(pull))}
                  >
                    <span className="rl-solver-plan-btn__head">
                      <span className="rl-solver-plan-btn__name">Pull Minotaur · align T+{pull.pull?.alignedAt}</span>
                      <span className={`rl-solver-badge rl-solver-badge--${pull.hazardCount ? 'clash' : pull.verdict}`}>
                        {risks(pull)}
                      </span>
                    </span>
                  </button>
                )}
                <select
                  className="rl-scenario-select"
                  aria-label="Compare routes"
                  value={report.solutions.indexOf(plan)}
                  onChange={(e) => solver.select(Number(e.target.value))}
                >
                  {plan.id === 'custom' && <option value={-1}>Your route</option>}
                  {report.solutions.map((option, i) => (
                    <option key={option.id} value={i}>
                      {i + 1}. {option.name} · {risks(option)}
                    </option>
                  ))}
                </select>
              </div>
              {plan.pull && tracked ? (
                <button type="button" className="rl-btn rl-btn--sm" onClick={() => solver.seek(plan.pull!.alignedAt)}>
                  {plan.pull.label} ({tracked.x},{tracked.y}) · Jump to alignment T+{plan.pull.alignedAt}
                </button>
              ) : (
                <div className="rl-solver-note">
                  {target
                    ? 'Only ' +
                      solverNpcLabels[target.kind] +
                      ' in sight at the end (' +
                      target.x +
                      ',' +
                      target.y +
                      ')'
                    : plan.endTargets.length
                      ? `${plan.reachable.length} in reach at the end`
                      : 'Ends behind cover'}{' '}
                  · {plan.tightInputs} rapid input{plan.tightInputs === 1 ? '' : 's'}
                </div>
              )}
              <div className="rl-solver-head">
                <strong className="rl-solver-timeline-title">
                  {plan.id === 'custom' ? 'Your route' : 'Tick-by-Tick Plan'}
                </strong>
                <span className="rl-solver-coords">
                  T+{tick} · ({px},{py})
                </span>
              </div>
              <div className="rl-solver-transport">
                <button
                  type="button"
                  className="rl-btn rl-btn--sm"
                  disabled={!tick}
                  onClick={() => solver.seek(tick - 1)}
                  aria-label="Previous plan tick"
                >
                  Prev
                </button>
                <button type="button" className="rl-btn rl-btn--sm" onClick={solver.togglePlay}>
                  {solver.playing ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  className="rl-btn rl-btn--sm"
                  disabled={tick === horizon - 1}
                  onClick={() => solver.seek(tick + 1)}
                  aria-label="Next plan tick"
                >
                  Next
                </button>
                <input
                  type="range"
                  min={0}
                  max={horizon - 1}
                  value={tick}
                  aria-label="Plan tick"
                  onChange={(e) => solver.seek(Number(e.target.value))}
                />
              </div>
              <div className="rl-solver-head">
                <button
                  type="button"
                  className="rl-btn rl-btn--sm"
                  aria-pressed={solver.editing}
                  onClick={solver.toggleEditing}
                >
                  {solver.editing ? 'Cancel move' : `Try move at T+${tick}`}
                </button>
                <button
                  type="button"
                  className="rl-btn rl-btn--sm"
                  disabled={plan.id !== 'custom'}
                  onClick={solver.undo}
                >
                  Undo move
                </button>
                <span className={plan.clashCount || plan.hazardCount ? 'rl-solver-row__clash' : ''}>{risks(plan)}</span>
              </div>
              <div ref={timeline} className="rl-solver-timeline">
                {!plan.timeline.length && <span>No moves or attacks in this window.</span>}
                {plan.timeline.map((row) => (
                  <button
                    key={row.tickOffset}
                    type="button"
                    onClick={() => solver.seek(row.tickOffset)}
                    className={`rl-solver-row${row.isClash || row.hazards.length ? ' rl-solver-row--clash' : ''}`}
                    aria-current={row === activeRow ? 'step' : undefined}
                  >
                    <span className="rl-solver-row__tick">T+{row.tickOffset}</span>
                    <span className="rl-solver-row__events">
                      <EventDetails frame={row} />
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
