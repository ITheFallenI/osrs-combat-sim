import { afterEach, describe, expect, it } from 'vitest';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../core/constants';
import { COLOSSEUM_SPAWN_PRESETS } from '../colosseumPresets';
import { recordSolve, simulateRoute } from '../colosseumSimulation';
import { afterTarget, moveAt, searchColosseum, solveColosseumScenario, trySolverMove } from '../colosseumSolver';

const originalArena = getArenaConfig();
const originalFallback = getArenaAllowUnboundedFallback();
afterEach(() => setArenaConfig(originalArena, originalFallback));

const drill = (id: string) => COLOSSEUM_SPAWN_PRESETS.find((p) => p.id === id)!.scenario;
const hold = { id: 'hold', name: 'Hold', waypoints: [] };

describe('built-in Colosseum route planning', () => {
  it('compares the photographed pull with a clean alternative and plays the actual true tiles', {
    timeout: 15000,
  }, () => {
    const setup = drill('stack_nw_mino_pull');
    const report = solveColosseumScenario(setup);
    const best = report.solutions[0]!;
    expect(best.clashCount).toBe(0);
    expect(recordSolve(setup, best).damageHistory.every((h) => h.prayedCorrectly !== false)).toBe(true);
    // Every pillar-stack move starts at T+3 once spawn lockout and the T+1 forced step have ended.
    for (const plan of report.solutions) {
      expect(plan.waypoints.every((w) => w.tickOffset >= 3)).toBe(true);
    }
    const wraps = report.solutions.filter((p) => p.pull && p.isolated?.kind === 'minotaur');
    const pull = wraps.find((p) => p.waypoints[0]?.tile[0] === 23 && p.waypoints[0]?.tile[1] === 46)!;
    expect(pull).toBeDefined();
    const hidden = report.solutions.find((p) => p.id === 'hold')!;
    expect(hidden.frames.at(-1)?.npcs.find((n) => n.kind === 'minotaur')).toMatchObject({ x: 30, y: 45 });
    expect(pull.frames.at(-1)?.playerTile).toEqual(setup.playerTile);
    expect(
      pull.frames
        .at(-1)
        ?.npcs.filter((n) => n.kind !== 'minotaur')
        .every((n) => n.x >= 27),
    ).toBe(true);
    expect(pull.pull?.alignedAt).toBe(11);
    expect(pull.isolated).toMatchObject({ kind: 'minotaur', x: 23, y: 44 });
    expect(pull.frames[4]?.isClash).toBe(true);
    expect(pull.frames[4]?.events.filter((e) => e.kind === 'attack').map((e) => e.style)).toEqual(['range', 'magic']);
    expect(pull.waypoints.map((w) => w.tile)).toEqual([
      [23, 46],
      [23, 42],
    ]);
    const data = recordSolve(setup, pull);
    expect(data.frames).toHaveLength(29);
    for (const f of pull.frames) {
      const replay = data.frames[f.tickOffset + 1]!;
      expect(replay.tick).toBe(f.tickOffset + 1);
      expect(replay.state.playerPosition).toEqual(f.playerTile);
      const mino = f.npcs.find((n) => n.kind === 'minotaur')!;
      expect(replay.state.npcs.find((n) => n.id === mino.id)?.position).toEqual([mino.x, mino.y]);
    }
    expect(data.damageHistory.filter((h) => h.prayedCorrectly)).toHaveLength(1);
    expect(data.damageHistory.filter((h) => h.prayedCorrectly === false)).toHaveLength(1);
    expect(afterTarget(report, pull, pull.isolated!.id)?.placements.map((n) => n.kind)).not.toContain('minotaur');
    expect(afterTarget(report, pull, 'hidden')).toBeNull();
    expect(setup.placements).toHaveLength(5);
    const edited = trySolverMove(report, pull, 3, [23, 42]);
    expect(edited.waypoints.at(-1)).toEqual(pull.waypoints.at(-1));
    expect(edited.frames.at(-1)?.npcs.find((n) => n.kind === 'minotaur')?.x).toBe(30);
    expect(trySolverMove(report, pull, 3, [24, 42])).toBe(pull);
    expect(getArenaConfig()).toStrictEqual(originalArena);
  });

  it('uses geometry away from NW and excludes visible but out-of-range targets', { timeout: 15000 }, () => {
    const setup = drill('stack_nw_mino_pull');
    const south = {
      ...setup,
      playerTile: [23, 27] as const,
      placements: setup.placements.map((n) => ({ ...n, y: n.y - 15 })),
    };
    const plan = solveColosseumScenario(south).solutions.find((p) => p.pull?.label === 'Minotaur');
    expect(plan?.isolated).toMatchObject({ x: 23, y: 29 });
    const stationary = simulateRoute(setup, { id: 'far', name: 'Far', waypoints: [moveAt(0, [19, 43])] }, 28);
    expect(stationary.endTargets.map((n) => n.kind)).toEqual(['minotaur']);
    expect(stationary.reachable).toHaveLength(0);
    expect(stationary.isolated).toBeUndefined();
  });

  it('offers distinct low-effort and isolation routes for the triple stack with no sacrifice in risk', {
    timeout: 15000,
  }, () => {
    const result = solveColosseumScenario(drill('stack_nw_triple'));
    const best = result.solutions[0]!;
    const easy = result.easiest!;
    expect(best.isolated).toBeDefined();
    expect(easy).not.toBe(best);
    expect(easy.reachable.length).toBeGreaterThan(0);
    expect(easy.clashCount + easy.hazardCount).toBe(0);
    expect(easy.inputs + easy.tightInputs).toBeLessThan(best.inputs + best.tightInputs);
    expect(result.solutions.some((p) => p.name.includes('Z step') && !p.clashCount)).toBe(true);
    expect(result.solutions.some((p) => p.volley === 'staggered')).toBe(true);
  });

  // Public input geometry from Sol Survivor's Stack library, L09 and the
  // reverse-style L14. Assertions concern this engine's opener, not kill times.
  it.each([
    ['javelinColossus', 'shockwaveColossus'],
    ['shockwaveColossus', 'javelinColossus'],
  ] as const)('finds the diagonal re-peek for a %s / %s / matching rear stack', { timeout: 15000 }, (front, middle) => {
    const report = solveColosseumScenario({
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 42],
      placements: [front, middle, front].map((kind, i) => ({ id: `p${i}`, kind, x: 27 + 3 * i, y: 42 })),
    });
    const opener = report.solutions[0]!;
    expect(opener.reachable.length).toBeGreaterThan(0);
    expect(opener.clashCount + opener.hazardCount).toBe(0);
    expect(opener.attackCount).toBeGreaterThan(0);
    expect(recordSolve(report.scenario, opener).damageHistory.filter((h) => h.prayedCorrectly === false)).toHaveLength(
      0,
    );
  });

  it('destacks a back-row Shockwave out of a Javelin / Javelin / Shockwave pillar stack without spawn-lockout abuse', {
    timeout: 15000,
  }, () => {
    const setup = {
      version: 1 as const,
      arena: 'colosseum' as const,
      playerTile: [23, 42] as const,
      placements: [
        { id: 'j1', kind: 'javelinColossus' as const, x: 27, y: 41 },
        { id: 'j2', kind: 'javelinColossus' as const, x: 30, y: 41 },
        { id: 's1', kind: 'shockwaveColossus' as const, x: 33, y: 41 },
      ],
    };
    const report = solveColosseumScenario(setup);
    const best = report.solutions[0]!;
    expect(best.name).toBe('Destack Shockwave');
    expect(best.clashCount + best.hazardCount).toBe(0);
    expect(best.waypoints.every((w) => w.tickOffset >= 3)).toBe(true);
    expect(best.isolated).toMatchObject({ kind: 'shockwaveColossus', x: 24, y: 38 });
    expect(best.pull).toMatchObject({ label: 'Shockwave', alignedAt: 19 });
    expect(best.frames.at(-1)?.playerTile).toEqual([23, 41]);
    expect(best.switchCount).toBeLessThanOrEqual(1);
    // Shifting every move +10 ticks proves the solve does not rely on the 3-tick spawn lockout.
    const shifted = simulateRoute(
      setup,
      { id: 'shifted', name: 'Shifted', waypoints: best.waypoints.map((w) => moveAt(w.tickOffset + 10, w.tile)) },
      38,
      10,
    );
    expect(shifted.clashCount + shifted.hazardCount).toBe(0);
    expect(shifted.isolated).toMatchObject({ kind: 'shockwaveColossus', x: 24, y: 38 });
    expect(shifted.switchCount).toBe(best.switchCount);
  });

  it('finds a clean Manticore pre-charge peek-and-tuck at the pillar on Javelin + Manticore', {
    timeout: 15000,
  }, () => {
    const report = solveColosseumScenario({
      version: 1,
      arena: 'colosseum',
      waveNumber: 5,
      playerTile: [23, 42],
      manticoreFirstStyle: 'ranged',
      placements: [
        { id: 'j1', kind: 'javelinColossus', x: 27, y: 42 },
        { id: 'm1', kind: 'manticore', x: 30, y: 42, manticoreMode: 'uncharged_ranged' },
      ],
    });
    expect(report.solutions.some((p) => p.name.includes('Pre-charge') && p.clashCount === 0)).toBe(true);
  });

  it('reports sampled hazards, gate arrivals and hidden orbs without dropping modifiers or leaking arena state', () => {
    const setup = drill('ds_w10_jav_mant');
    const plan = simulateRoute(setup, { id: 'nw', name: 'NW', waypoints: [moveAt(0, [23, 43])] }, 84);
    expect(plan.frames[66]?.events.filter((e) => e.kind === 'arrival').map((e) => e.npcLabel)).toEqual([
      'Minotaur',
      'Shaman',
    ]);
    expect(plan.frames.some((f) => f.events.some((e) => e.style === 'manticore_unknown'))).toBe(true);
    expect(plan.hazardCount).toBeGreaterThan(0);
    const redFlag = drill('rf_w10_mino_south');
    expect(simulateRoute(redFlag, hold, 28).frames[6]?.events.filter((e) => e.kind === 'arrival')).toHaveLength(2);
    const search = searchColosseum({ ...setup, modifiers: { redFlag: 1 } }, 28, true);
    expect(search.next().done).toBe(false);
    expect(getArenaConfig()).toStrictEqual(originalArena);
    expect(getArenaAllowUnboundedFallback()).toBe(originalFallback);
    expect(() =>
      solveColosseumScenario({ ...setup, placements: [{ ...setup.placements[0]!, spawnDelayTicks: 66 }] }),
    ).toThrow('No mobs arrive');
  });
});
