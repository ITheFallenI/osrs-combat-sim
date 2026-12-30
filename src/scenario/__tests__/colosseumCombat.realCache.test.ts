import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../core/constants';
import type { ObjTypeLoader } from '../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../test/helpers/real-cache';
import { FIGHT_LIMIT, type FightOptions } from '../colosseumCombat';
import { COLOSSEUM_SPAWN_PRESETS } from '../colosseumPresets';
import { recordSolve, simulateRoute } from '../colosseumSimulation';
import { afterTarget, moveAt, searchColosseumRoom } from '../colosseumSolver';
import type { CustomScenarioConfig } from '../customScenario';

const arena = getArenaConfig();
const fallback = getArenaAllowUnboundedFallback();
afterEach(() => setArenaConfig(arena, fallback));
const drill = (id: string) => COLOSSEUM_SPAWN_PRESETS.find((p) => p.id === id)!.scenario;
const nw = { id: 'nw', name: 'NW', waypoints: [moveAt(0, [23, 43])] };
const policy = { walk: true, seerFirst: false, focus: 'threat' } as const;

describe.skipIf(skipWithoutRealCache('pinned'))('full-room solver with Waves Max', () => {
  let loader: ObjTypeLoader;
  beforeAll(async () => {
    loader = (await loadCacheLoaders('pinned')).objTypeLoader;
  }, REAL_CACHE_TEST_TIMEOUT_MS);

  function run(scenario: CustomScenarioConfig, ticks = FIGHT_LIMIT) {
    const options: FightOptions = { loader, policy };
    const forecast = simulateRoute(scenario, nw, ticks, 10, options);
    return simulateRoute(scenario, nw, ticks, 10, { ...options, prayers: forecast.frames.map((f) => f.samplePrayer) });
  }

  it('walks one tile per tick after reaching cover, switches styles and finishes the actual gate wave', () => {
    const scenario = drill('ds_w10_jav_mant');
    const plan = run(scenario);
    expect(plan.fight).toMatchObject({ outcome: 'clear', kills: 9 });
    const launches = plan.timeline.flatMap((f) => f.events.filter((e) => e.kind === 'launch'));
    expect(launches.slice(0, 3).map((e) => [e.npcLabel, e.style])).toEqual([
      ['Berserker', 'magic'],
      ['Seer', 'range'],
      ['Archer', 'melee'],
    ]);
    const walk = plan.timeline.find((f) => f.turn?.actions.some((a) => a.type === 'ctrlClick' && a.ctrlKey))!;
    expect(walk.moveNote).toContain('Ctrl-click');
    expect(plan.frames.slice(walk.tickOffset - 1, walk.tickOffset + 2).map((f) => f.playerTile)).toEqual([
      [23, 43],
      [23, 42],
      [23, 41],
    ]);
    expect(plan.frames[66]!.events.filter((e) => e.kind === 'arrival')).toHaveLength(2);
    expect(plan.timeline.some((f) => f.turn?.notes.includes('Dodge'))).toBe(true);
    expect(plan.frames.every((f) => f.turn!.clicks <= 2)).toBe(true);
    const replay = recordSolve(scenario, plan, undefined, undefined, loader);
    expect(replay.frames[walk.tickOffset + 1]!.actions).toContainEqual({ type: 'ctrlClick', ctrlKey: true });
    expect(replay.frames.flatMap((f) => f.actions).some((a) => a.type === 'equipFromInventory')).toBe(true);
    expect(replay.frames.at(-1)!.state.encounter).toMatchObject({ state: { run: { stage: 'intermission' } } });
    const deaths = replay.damageHistory.filter((h) => h.source === 'PlayerAttack' && h.hpBefore > 0 && h.hpAfter === 0);
    expect(new Set(deaths.map((h) => h.targetId)).size).toBe(9);
    expect(deaths.map((h) => h.tick - 1)).toEqual(
      plan.timeline.filter((f) => f.events.some((e) => e.kind === 'kill')).map((f) => f.tickOffset),
    );
    expect(getArenaConfig()).toStrictEqual(arena);
  });

  it('does not count a gap between spawns or a short preview as a clear and cancels an unnecessary gate', () => {
    const base = drill('ds_w10_jav_mant');
    const one = { ...base, placements: [base.placements[0]!] };
    const delay = {
      ...one,
      reinforcements: [],
      placements: [...one.placements, { ...base.placements[2]!, spawnDelayTicks: 80 }],
    };
    const partial = run(delay, 60);
    expect(partial.frames.at(-1)!.npcs).toHaveLength(0);
    expect(partial.fight).toMatchObject({ outcome: 'incomplete', kills: 1 });
    expect(run(delay).fight).toMatchObject({ outcome: 'clear', kills: 2 });
    const clear = run(one);
    expect(clear.fight).toMatchObject({ outcome: 'clear', kills: 1 });
    expect(clear.frames.length).toBeLessThan(66);
  });

  it('keeps the Minotaur pull as a full route and scores both recommendations through the last kill', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    const scenario = drill('stack_nw_mino_pull');
    const search = searchColosseumRoom(scenario, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const report = result.value;
    const pull = report.solutions.find((p) => p.pull?.label === 'Minotaur' && p.fight?.outcome === 'clear')!;
    expect(pull).toBeDefined();
    const frame = pull.frames[pull.pull!.alignedAt]!;
    expect(frame.npcs.find((n) => n.id === pull.pull!.actorId)?.x).toBe(frame.playerTile[0]);
    for (const plan of [report.solutions[0]!, report.easiest!, pull]) {
      expect(plan.fight).toMatchObject({ outcome: 'clear', kills: 5 });
      expect(plan.waypoints.every((w) => w.tickOffset >= 3)).toBe(true);
      expect(plan.frames.at(-1)!.npcs).toEqual([]);
      expect(afterTarget(report, plan, pull.pull!.actorId)).toBeNull();
      expect(recordSolve(scenario, plan, undefined, undefined, loader).frames.length).toBe(plan.frames.length + 1);
    }
  });

  it('destacks Shockwave out of Jav + Jav + Shock for a low-switch full-room clear', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 42],
      placements: [
        { id: 'j1', kind: 'javelinColossus', x: 27, y: 41 },
        { id: 'j2', kind: 'javelinColossus', x: 30, y: 41 },
        { id: 's1', kind: 'shockwaveColossus', x: 33, y: 41 },
      ],
      countdownSeconds: 3,
    };
    const search = searchColosseumRoom(scenario, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const report = result.value;
    const best = report.solutions[0]!;
    const easy = report.easiest!;
    for (const plan of [best, easy]) {
      expect(plan.name).toContain('Destack Shockwave');
      expect(plan.fight).toMatchObject({ outcome: 'clear', kills: 3, offPrayer: 0, damage: 0 });
      expect(plan.waypoints.every((w) => w.tickOffset >= 3)).toBe(true);
      expect(plan.switchCount).toBeLessThanOrEqual(2);
      expect(plan.juggleAttacks).toBeLessThanOrEqual(1);
      expect(plan.inputs).toBeLessThanOrEqual(20);
      expect(recordSolve(scenario, plan, undefined, undefined, loader).frames.length).toBe(plan.frames.length + 1);
    }
  });

  it('clears a 4-mob Manticore + Javelin + Javelin + Shockwave stack with zero off-prayer hits using multi-stage solving', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      waveNumber: 11,
      playerTile: [23, 42],
      placements: [
        { id: 'm0', kind: 'manticore', x: 27, y: 43, manticoreMode: 'uncharged' },
        { id: 'm1', kind: 'javelinColossus', x: 27, y: 40 },
        { id: 'm2', kind: 'javelinColossus', x: 30, y: 41 },
        { id: 'm3', kind: 'shockwaveColossus', x: 33, y: 41 },
      ],
      countdownSeconds: 3,
    };
    const search = searchColosseumRoom(scenario, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const best = result.value.solutions[0]!;
    expect(best.fight).toMatchObject({ outcome: 'clear', kills: 4, offPrayer: 0, damage: 0 });
    expect(best.waypoints.every((w) => w.tickOffset >= 3)).toBe(true);
    expect(recordSolve(scenario, best, undefined, undefined, loader).frames.length).toBe(best.frames.length + 1);
  });

  it('offers both a 0-damage Least effort route and a Lowest effort (tank hit) risk tradeoff when a tank clear slashes switches', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    const scenario = drill('ds_w8_jav_shock');
    const search = searchColosseumRoom(scenario, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const { solutions, easiest, relaxed } = result.value;
    const best = solutions[0]!;
    expect(best.fight).toMatchObject({ outcome: 'clear', kills: 8, offPrayer: 0, damage: 0 });
    expect(easiest?.fight).toMatchObject({ outcome: 'clear', kills: 8, offPrayer: 0, damage: 0 });
    expect(relaxed).toBeDefined();
    expect(relaxed!.fight).toMatchObject({ outcome: 'clear', kills: 8 });
    expect(relaxed!.fight!.offPrayer).toBeGreaterThan(0);
    expect(relaxed!.fight!.offPrayer).toBeLessThanOrEqual(2);
    expect(relaxed!.hazardCount).toBe(0);
    expect(relaxed!.switchCount).toBeLessThan(best.switchCount - 15);
    expect(relaxed!.inputs).toBeLessThan(best.inputs - 15);
    expect(recordSolve(scenario, relaxed!, undefined, undefined, loader).frames.length).toBe(
      relaxed!.frames.length + 1,
    );
  });

  it('kites Fremennik warbands with Ctrl-click walking instead of standing still', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    for (const id of ['ds_w11_double_mant', 'ds_w8_jav_shock'] as const) {
      const scenario = drill(id);
      const search = searchColosseumRoom(scenario, loader);
      let result = search.next();
      while (!result.done) result = search.next();
      const { solutions, easiest, relaxed } = result.value;
      const picks = [solutions[0]!, easiest!, ...(relaxed ? [relaxed] : [])];
      for (const plan of picks) {
        expect(plan.fight?.outcome).toBe('clear');
        expect(plan.fight?.policy.walk).toBe(true);
        expect(plan.name).not.toContain('Hold face');
        const ctrlWalks = plan.frames.filter((f) => f.moveNote?.includes('Ctrl-click')).length;
        expect(ctrlWalks).toBeGreaterThanOrEqual(3);
        const warbandAttacks = plan.frames.flatMap((f) =>
          f.events.filter(
            (e) => e.kind === 'attack' && ['Berserker', 'Seer', 'Archer'].some((w) => e.npcLabel.startsWith(w)),
          ),
        );
        expect(warbandAttacks).toEqual([]);
        expect(recordSolve(scenario, plan, undefined, undefined, loader).frames.length).toBe(plan.frames.length + 1);
      }
    }
  });

  it('offers long multi-tile Ctrl-click walks behind pillar cover on warband waves', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    const scenario = drill('ds_w10_jav_mant');
    const search = searchColosseumRoom(scenario, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const longPlan = result.value.solutions.find((p) => p.fight?.policy.longWalk && p.fight.outcome === 'clear');
    expect(longPlan).toBeDefined();
    expect(longPlan!.fight!.offPrayer).toBe(0);
    expect(longPlan!.fight!.damage).toBe(0);
    const hasLongStretch = longPlan!.frames.some((f, i) => {
      const m = f.moveNote?.match(/^Ctrl-click walk to \((\d+), (\d+)\)$/);
      if (!m) return false;
      const from = i > 0 ? longPlan!.frames[i - 1]!.playerTile : f.playerTile;
      const span = Math.max(Math.abs(Number(m[1]) - from[0]), Math.abs(Number(m[2]) - from[1]));
      return span >= 3;
    });
    expect(hasLongStretch).toBe(true);
    const warbandAttacks = longPlan!.frames.flatMap((f) =>
      f.events.filter(
        (e) => e.kind === 'attack' && ['Berserker', 'Seer', 'Archer'].some((w) => e.npcLabel.startsWith(w)),
      ),
    );
    expect(warbandAttacks).toEqual([]);
  });
});
