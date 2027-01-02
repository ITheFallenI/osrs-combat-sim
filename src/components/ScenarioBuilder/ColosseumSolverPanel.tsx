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

function badge(plan: ColosseumSolvePlan) {
  if (plan.fight) {
    if (plan.fight.outcome !== 'clear') return 'clash';
    return plan.fight.offPrayer > 0 || plan.clashCount || plan.hazardCount ? 'warn' : 'safespotted';
  }
  return plan.hazardCount ? 'clash' : plan.verdict;
}

function outcome(plan: ColosseumSolvePlan) {
  const fight = plan.fight;
  if (!fight) return risks(plan);
  const status = fight.outcome === 'clear' ? 'Cleared' : fight.outcome === 'died' ? 'Died' : 'Incomplete';
  return `${status} T+${plan.frames.length - 1}`;
}

function risks(plan: ColosseumSolvePlan) {
  if (plan.randomMovementTick !== undefined) return `Random NPC step at T+${plan.randomMovementTick}`;
  const labels = [];
  if (plan.fight) labels.push(`${plan.fight.offPrayer} off-prayer`, `${plan.fight.damage} damage taken`);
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
      {frame.turn?.notes.length ? <span className="rl-solver-row__move">{frame.turn.notes.join(', ')}</span> : null}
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
      {frame.events
        .filter((e) => e.kind !== 'launch' || !frame.events.some((a) => a.kind === 'target' && a.actorId === e.actorId))
        .map((e) =>
          e.kind === 'target' ? (
            <strong key={e.actorId + e.kind}>Attack {e.npcLabel}</strong>
          ) : e.kind === 'launch' ? (
            <span key={e.actorId + e.kind}>
              {e.style ? solverPrayerLabel(e.style) : 'Hit'} on {e.npcLabel}
            </span>
          ) : e.kind === 'kill' ? (
            <strong className="rl-solver-row__move" key={e.actorId + e.kind}>
              Killed {e.npcLabel} ({e.damage})
            </strong>
          ) : e.kind === 'hit' ? (
            <span key={e.actorId + e.kind}>
              {e.npcLabel} -{e.damage} ({e.hp} HP)
            </span>
          ) : (
            <span className="rl-solver-row__actors" key={e.actorId + e.kind}>
              {e.npcLabel}
              {e.kind === 'attack' && !e.orbIndex && frame.turn ? ' attacks' : ''}
              {e.kind === 'arrival'
                ? ' arrives'
                : e.kind === 'charge'
                  ? ' charges'
                  : e.orbIndex
                    ? ` ${e.orbIndex}/3`
                    : ''}
              {frame.isClash && e.style && ` (${solverPrayerLabel(e.style)})`}
            </span>
          ),
        )}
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
      {frame &&
        (frame.events.length > 0 || frame.moveNote || !!frame.turn?.notes.length || frame.hazards.length > 0) && (
          <div className="rl-solver-row__events">
            Now <EventDetails frame={frame} />
          </div>
        )}
      {plan.pull && frame && (!plan.fight || frame.tickOffset <= plan.pull.alignedAt) && (
        <div>
          {plan.pull.label} {frame.tickOffset >= plan.pull.alignedAt ? 'aligned' : `aligns at T+${plan.pull.alignedAt}`}
        </div>
      )}
      {next && (
        <div className="rl-solver-row__events">
          Next T+{next.tickOffset} <EventDetails frame={next} />
        </div>
      )}
      {!next && index === plan.frames.length && (
        <span>{plan.fight ? outcome(plan) : `End of plan at T+${plan.frames.length - 1}`}</span>
      )}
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
  const { report, plan, frame, tick, horizon, duration, fullWave } = solver;
  const timeline = useRef<HTMLDivElement>(null);
  const activeRow = plan?.timeline.find((f) => f.tickOffset >= tick);
  useEffect(() => {
    const scroller = timeline.current;
    const row = scroller?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!activeRow || !scroller || !row) return;
    const offset = row.offsetTop - scroller.scrollTop;
    const kill = tick === activeRow.tickOffset && activeRow.events.some((e) => e.kind === 'kill');
    if (kill || offset < 0 || offset + row.offsetHeight > scroller.clientHeight) scroller.scrollTop = row.offsetTop;
    if (
      tick > 0 &&
      row.getBoundingClientRect().bottom >
        (scroller.closest('.rl-scenario-side')?.getBoundingClientRect().bottom ?? Infinity)
    )
      row.scrollIntoView?.({ block: 'nearest' });
  }, [activeRow, tick]);
  const mixed = hasWarband(scenario) && scenario.placements.some((p) => !p.kind.startsWith('fremennik'));
  const late = scenario.placements.filter((p) => (p.spawnDelayTicks ?? 0) >= horizon).length;
  const [px, py] = frame?.playerTile ?? scenario.playerTile;
  const best = report?.solutions[0];
  const easy = report?.easiest;
  const relaxed = report?.relaxed;
  const target = plan?.isolated;
  const pull = report?.solutions.find((p) => p.pull?.label === 'Minotaur');
  const tracked = frame?.npcs.find((n) => n.id === plan?.pull?.actorId);
  return (
    <div className="rl-card rl-solver-card">
      <div className="rl-solver-head">
        <strong>Wave Auto-Solver</strong>
        {report && report.tested > 0 && (
          <span>{report.fullWave ? `${report.solutions.length} fights` : `${report.tested} routes tested`}</span>
        )}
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
              <option value={0} disabled={!solver.canFight}>
                Full room
              </option>
              <option value={28}>28 ticks · opener</option>
              <option value={48}>48 ticks</option>
              <option value={84}>84 ticks · gate</option>
              {(horizon === 228 || scenario.placements.some((p) => (p.spawnDelayTicks ?? 0) >= 84)) && (
                <option value={228}>228 ticks · late spawns</option>
              )}
            </select>
            {!fullWave && (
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
            )}
            {mixed && !fullWave && (
              <label className="rl-check-row">
                <input type="checkbox" checked={solver.warband} onChange={(e) => solver.setWarband(e.target.checked)} />
                Warband
              </label>
            )}
          </div>
          <div className="rl-solver-note">
            {fullWave
              ? 'Waves Max (Shadow), 99 stats, prepot. Unlimited prayer and run. Read the live orbs.'
              : 'Movement drill only. No kills.'}
            {!solver.canFight && ' Full room needs loaded item stats.'}
            {!fullWave && mixed && !solver.warband && ' Warband excluded.'}
            {!fullWave && scenario.reinforcements?.length
              ? horizon <= 66
                ? ' Gate adds at +66 are outside this plan.'
                : ' Gate uses one sample spawn.'
              : ''}
            {!fullWave && late > 0 && ` ${late} late spawn(s) outside this plan.`}
          </div>
          {solver.error ? (
            <p role="alert" className="rl-solver-row__clash">
              {solver.error}
            </p>
          ) : report && !report.solutions.length ? (
            <p role="alert" className="rl-solver-row__clash">
              No verified route found without random NPC movement. Try a different start tile.
            </p>
          ) : !report || !plan || !frame || !best || !easy ? (
            <p role="status">
              {fullWave ? 'Testing full fights and pillar routes...' : 'Checking pillar routes...'} {solver.progress}
            </p>
          ) : (
            <>
              <div className="rl-solver-plans">
                {[best, easy].map((choice, i) => {
                  const slot = i ? 'easy' : 'best';
                  const sameAsBest = i === 1 && best === easy;
                  const firstKill =
                    choice.fight &&
                    choice.timeline
                      .find((f) => f.events.some((e) => e.kind === 'kill'))
                      ?.events.find((e) => e.kind === 'kill');
                  const active =
                    choice === plan && (best !== easy || (i ? solver.picked === 'easy' : solver.picked !== 'easy'));
                  return (
                    <button
                      type="button"
                      key={slot}
                      className={`rl-solver-plan-btn${active ? ' rl-solver-plan-btn--active' : ''}`}
                      onClick={() => solver.select(report.solutions.indexOf(choice), slot)}
                      aria-pressed={active}
                      title={`${choice.name}. ${
                        i
                          ? 'Fewer overlapping threats, prayer changes and rapid clicks at the same risk.'
                          : fullWave
                            ? 'Full clears first, then safety and speed.'
                            : 'Fewest clashes and hazard hits, then fewer threats and attacks.'
                      }`}
                    >
                      <span className="rl-solver-plan-btn__head">
                        <span className="rl-solver-plan-btn__name">
                          {i ? 'Least effort' : 'Best solve'} · {sameAsBest ? 'Same route' : choice.name}
                        </span>
                        <span className={`rl-solver-badge rl-solver-badge--${badge(choice)}`}>{outcome(choice)}</span>
                      </span>
                      <span className="rl-solver-plan-btn__summary">
                        {sameAsBest ? (
                          'Identical route — fewest switches & spaced clicks at this risk'
                        ) : (
                          <>
                            {choice.fight && (
                              <>
                                {choice.fight.kills} kills &middot;{' '}
                                {firstKill && <>{firstKill.npcLabel} first &middot; </>}
                                {choice.fight.offPrayer > 0 && <>{choice.fight.offPrayer} off-prayer &middot; </>}
                                {choice.fight.damage} dmg &middot;{' '}
                              </>
                            )}
                            {choice.inputs} inputs &middot; {choice.waypoints.length} moves
                            {!choice.fight && <> &middot; {choice.attackCount} attacks</>}
                            <br />
                            {choice.switchCount} prayer switches &middot; {choice.consecutiveSwitches} back-to-back
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
                {relaxed?.fight && (
                  <button
                    type="button"
                    className={`rl-solver-plan-btn${relaxed === plan ? ' rl-solver-plan-btn--active' : ''}`}
                    aria-pressed={relaxed === plan}
                    onClick={() => solver.select(report.solutions.indexOf(relaxed), 'relaxed')}
                    title={`Lowest effort risk tradeoff: tanks ${relaxed.fight.offPrayer} survivable off-prayer hit${relaxed.fight.offPrayer === 1 ? '' : 's'} (${relaxed.fight.damage} dmg) for a much simpler stack`}
                  >
                    <span className="rl-solver-plan-btn__head">
                      <span className="rl-solver-plan-btn__name">
                        Lowest effort (tank{' '}
                        {relaxed.fight.offPrayer === 1 ? '1 hit' : `${relaxed.fight.offPrayer} hits`}) · {relaxed.name}
                      </span>
                      <span className={`rl-solver-badge rl-solver-badge--${badge(relaxed)}`}>{outcome(relaxed)}</span>
                    </span>
                    <span className="rl-solver-plan-btn__summary">
                      {relaxed.fight.kills} kills &middot; {relaxed.fight.offPrayer} off-prayer &middot;{' '}
                      {relaxed.fight.damage} dmg &middot; {relaxed.switchCount} switches &middot; {relaxed.inputs}{' '}
                      inputs &middot; {relaxed.waypoints.length} moves
                    </span>
                  </button>
                )}
                {pull && pull !== best && pull !== easy && pull !== relaxed && (
                  <button
                    type="button"
                    className={`rl-solver-plan-btn${pull === plan ? ' rl-solver-plan-btn--active' : ''}`}
                    aria-pressed={pull === plan}
                    onClick={() => solver.select(report.solutions.indexOf(pull))}
                  >
                    <span className="rl-solver-plan-btn__head">
                      <span className="rl-solver-plan-btn__name">Pull Minotaur · align T+{pull.pull?.alignedAt}</span>
                      <span className={`rl-solver-badge rl-solver-badge--${badge(pull)}`}>{outcome(pull)}</span>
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
                      {i + 1}. {option.name} · {outcome(option)}
                    </option>
                  ))}
                </select>
              </div>
              {plan.fight ? (
                <div className="rl-solver-head">
                  <select
                    className="rl-scenario-select"
                    aria-label="Jump to kill"
                    value=""
                    onChange={(e) => solver.seek(Number(e.target.value))}
                  >
                    <option value="" disabled>
                      Kill order ({plan.fight.kills})
                    </option>
                    {plan.timeline.flatMap((row) =>
                      row.events
                        .filter((e) => e.kind === 'kill')
                        .map((e) => (
                          <option key={e.actorId} value={row.tickOffset}>
                            T+{row.tickOffset} / {e.npcLabel}
                          </option>
                        )),
                    )}
                  </select>
                  <span>{frame.playerHP} HP</span>
                  {plan.pull && (
                    <button
                      type="button"
                      className="rl-btn rl-btn--sm"
                      onClick={() => solver.seek(plan.pull!.alignedAt)}
                    >
                      Align T+{plan.pull.alignedAt}
                    </button>
                  )}
                </div>
              ) : plan.pull && tracked ? (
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
                  {solver.tickLabel} · ({px},{py})
                </span>
              </div>
              <div className="rl-solver-transport">
                <button
                  type="button"
                  className="rl-btn rl-btn--sm"
                  disabled={tick < 0}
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
                  disabled={tick === duration - 1}
                  onClick={() => solver.seek(tick + 1)}
                  aria-label="Next plan tick"
                >
                  Next
                </button>
                <input
                  type="range"
                  min={-1}
                  max={duration - 1}
                  value={tick}
                  aria-label="Plan tick"
                  aria-valuetext={solver.tickLabel}
                  onChange={(e) => solver.seek(Number(e.target.value))}
                />
              </div>
              <div className="rl-solver-head">
                {!plan.fight && (
                  <>
                    <button
                      type="button"
                      className="rl-btn rl-btn--sm"
                      aria-pressed={solver.editing}
                      onClick={solver.toggleEditing}
                    >
                      {solver.editing ? 'Cancel move' : `Try move at T+${solver.moveTick}`}
                    </button>
                    <button
                      type="button"
                      className="rl-btn rl-btn--sm"
                      disabled={plan.id !== 'custom'}
                      onClick={solver.undo}
                    >
                      Undo move
                    </button>
                  </>
                )}
                <span
                  className={
                    plan.clashCount || plan.hazardCount || plan.randomMovementTick !== undefined
                      ? 'rl-solver-row__clash'
                      : ''
                  }
                >
                  {risks(plan)}
                </span>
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
