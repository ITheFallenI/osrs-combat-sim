import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../core/constants';
import type { ObjTypeLoader } from '../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../test/helpers/real-cache';
import { FIGHT_LIMIT, type FightOptions } from '../colosseumCombat';
import { COLOSSEUM_SPAWN_PRESETS } from '../colosseumPresets';
import { recordSolve, simulateRoute } from '../colosseumSimulation';
import { afterTarget, moveAt, searchColosseumRoom } from '../colosseumSolver';
import type { CustomScenarioConfig } from '../customScenario';
import { nwFullL, nwReversedL } from './fixtures/nwFullL';
import { nwJavelinPull, nwRearShockwave } from './fixtures/nwJavelinPull';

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

  it.each([
    ['Shockwave', nwFullL],
    ['Javelin', nwReversedL],
  ] as const)(
    'finishes a full L with the rear %s first and replays every click',
    {
      timeout: REAL_CACHE_TEST_TIMEOUT_MS,
    },
    (rear, scenario) => {
      const search = searchColosseumRoom(scenario, loader);
      let result = search.next();
      while (!result.done) result = search.next();
      const easy = result.value.easiest!;
      expect(easy.name).toContain('Full L');
      expect(easy.waypoints.slice(0, 2).map((w) => w.tile)).toEqual([
        [23, 43],
        [26, 40],
      ]);
      expect(easy.fight).toMatchObject({ outcome: 'clear', kills: 2, offPrayer: 0, damage: 0 });
      expect(easy.clashCount + easy.hazardCount + easy.consecutiveSwitches).toBe(0);
      expect(easy.tightInputs).toBe(0);
      expect(easy.randomMovementTick).toBeUndefined();
      const first = easy.frames.find((f) => f.events.some((e) => e.kind === 'kill'))!;
      expect(first.events.find((e) => e.kind === 'kill')?.npcLabel).toBe(rear);
      const opening = easy.frames.slice(0, first.tickOffset);
      const launches = opening.flatMap((f) => f.events.filter((e) => e.kind === 'launch'));
      expect(launches.length).toBeGreaterThan(0);
      expect(launches.every((e) => e.npcLabel === rear && e.style === 'range')).toBe(true);
      const other = opening.filter((f) => f.events.some((e) => e.kind === 'attack' && e.npcLabel !== rear));
      if (rear === 'Shockwave') {
        expect(other).toEqual([]);
        expect(easy.switchCount).toBe(1);
        expect(opening.slice(4).every((f) => f.playerTile[0] === 26 && f.playerTile[1] === 40)).toBe(true);
      } else {
        const rotate = easy.waypoints[2]!;
        expect(rotate.tile).toEqual([24, 25]);
        const throws = opening.filter(
          (f) => f.tickOffset < rotate.tickOffset && f.events.some((e) => e.kind === 'attack'),
        );
        expect(throws).toHaveLength(4);
        const last = throws.at(-1)!.tickOffset;
        expect(rotate.tickOffset).toBe(last + 3);
        expect(easy.timeline.find((f) => f.tickOffset === last + 1)).toMatchObject({
          recommendedPrayer: 'magic',
          turn: { notes: ['Switch early'] },
        });
        expect(opening.some((f) => f.turn?.notes.includes('Bait artillery'))).toBe(false);
        expect(other.length).toBeGreaterThan(0);
        expect(other.every((f) => f.tickOffset > rotate.tickOffset && f.playerTile[1] > 25)).toBe(true);
        for (const depart of [last + 1, last + 2, last + 3]) {
          const route = { ...nw, waypoints: [...easy.waypoints.slice(0, 2), moveAt(depart, rotate.tile)] };
          const preview = simulateRoute(scenario, route, depart + 28);
          expect(preview.isolated?.kind).toBe('javelinColossus');
          expect(preview.randomMovementTick).toBeUndefined();
          expect(preview.clashCount + preview.hazardCount + preview.consecutiveSwitches).toBe(0);
          const variant = result.value.solutions.find(
            (p) => p.waypoints[2]?.tickOffset === depart && p.waypoints[2]?.tile.join() === rotate.tile.join(),
          );
          expect(variant?.fight).toMatchObject({ outcome: 'clear', kills: 2, offPrayer: 0, damage: 0 });
        }

        // Staying at NW and baiting each special is still available as a faster option.
        const trap = result.value.solutions.find(
          (p) =>
            p.fight?.outcome === 'clear' &&
            !p.fight.offPrayer &&
            p.timeline.some((f) => f.turn?.notes.includes('Bait artillery')),
        )!;
        const trapped = trap.frames.slice(
          0,
          trap.frames.findIndex((f) => f.events.some((e) => e.kind === 'kill')),
        );
        const baits = trapped.filter((f) => f.turn?.notes.includes('Bait artillery'));
        const exposed = trapped.filter((f) => f.events.some((e) => e.kind === 'attack' && e.npcLabel !== rear));
        expect(baits.length).toBeGreaterThan(0);
        expect(exposed.map((f) => f.tickOffset)).toEqual(baits.map((f) => f.tickOffset + 1));
        for (const f of baits) {
          expect(f.playerTile).toEqual([26, 39]);
          expect(trap.frames[f.tickOffset + 1]?.recommendedPrayer).toBe('magic');
          expect(trap.frames[f.tickOffset + 2]?.playerTile).toEqual([26, 40]);
        }
        expect(recordSolve(scenario, trap, undefined, undefined, loader).frames.at(-1)?.state.encounter).toMatchObject({
          state: { run: { stage: 'intermission' } },
        });
      }
      const replay = recordSolve(scenario, easy, undefined, undefined, loader);
      const prayerTicks = replay.frames.flatMap((f, index) =>
        f.actions.some((action) => action.type === 'protectionPrayer') ? [index - 1] : [],
      );
      const inputs = easy.frames.flatMap((f) => {
        const count = (f.turn?.clicks ?? 0) + Number(prayerTicks.includes(f.tickOffset));
        expect(count).toBeLessThanOrEqual(1);
        return count ? [f.tickOffset] : [];
      });
      expect(inputs).toHaveLength(easy.inputs);
      expect(inputs.every((tick, i) => !i || tick - inputs[i - 1]! >= 2)).toBe(true);
      if (rear === 'Javelin') expect(prayerTicks.slice(0, 3)).toEqual([4, 20, 40]);
      expect(replay.frames.at(-1)?.state.encounter).toMatchObject({ state: { run: { stage: 'intermission' } } });
    },
  );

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
      expect(plan.waypoints[0]?.tickOffset).toBe(0);
      expect(plan.frames.at(-1)!.npcs).toEqual([]);
      expect(afterTarget(report, plan, pull.pull!.actorId)).toBeNull();
      expect(recordSolve(scenario, plan, undefined, undefined, loader).frames.length).toBe(plan.frames.length + 1);
    }
  });

  it('clears the photographed double Manticore room without any underfoot rolls in the full fight', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    const search = searchColosseumRoom(nwJavelinPull, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const { solutions, easiest: easy } = result.value;
    expect(solutions.every((p) => p.randomMovementTick === undefined)).toBe(true);
    expect(easy).toBeDefined();
    expect(easy!.pull?.label).not.toBe('Javelin');
    expect(easy!.name).toContain('Rotate SE');
    expect(easy!.clashCount).toBe(0);
    expect(easy!.frames[0]?.moveNote).not.toBe('Shift-click run to (32, 44)');
    expect(easy!.fight).toMatchObject({ outcome: 'clear', kills: 3, offPrayer: 0, damage: 0 });
    const replay = recordSolve(nwJavelinPull, easy!, undefined, undefined, loader);
    expect(replay.frames.at(-1)?.state.encounter).toMatchObject({ state: { run: { stage: 'intermission' } } });
  });

  it('compares a rotation and a Shockwave-first flank that keeps the Manticore covered', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    const search = searchColosseumRoom(nwRearShockwave, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const { solutions } = result.value;
    const easy = result.value.easiest!;
    expect(solutions.every((p) => p.randomMovementTick === undefined)).toBe(true);
    expect(solutions.some((p) => p.name.includes('Rotate') && p.fight?.outcome === 'clear')).toBe(true);
    const side = solutions.find((p) => {
      const first = p.frames.find((f) => f.events.some((e) => e.kind === 'kill'));
      if (!first?.events.some((e) => e.kind === 'kill' && e.npcLabel === 'Shockwave')) return false;
      const threats = p.frames
        .slice(0, first.tickOffset + 1)
        .flatMap((f) => f.events.filter((e) => e.kind === 'attack').map((e) => e.npcLabel));
      return (
        p.fight?.outcome === 'clear' &&
        p.clashCount === 0 &&
        threats.includes('Javelin') &&
        threats.includes('Shockwave') &&
        !threats.includes('Manticore')
      );
    });
    expect(side).toBeDefined();
    expect(easy.fight).toMatchObject({ outcome: 'clear', kills: 3, offPrayer: 0, damage: 0 });
    expect(easy.clashCount).toBe(0);
    expect(easy).not.toBe(solutions[0]);
    expect(easy.consecutiveSwitches).toBeLessThan(solutions[0]!.consecutiveSwitches);
    expect(easy.fight?.policy.focus).toBe('shockwave');
    expect(easy.waypoints.slice(0, 3).map((w) => [w.tickOffset, ...w.tile])).toEqual([
      [0, 22, 40],
      [1, 23, 42],
      [2, 22, 40],
    ]);
    const kills = easy.timeline.flatMap((f) => f.events.filter((e) => e.kind === 'kill').map((e) => e.npcLabel));
    expect(kills).toEqual(['Shockwave', 'Javelin', 'Manticore']);
    const opening = easy.timeline.slice(
      0,
      easy.timeline.findIndex((f) => f.events.some((e) => e.kind === 'kill')),
    );
    const flicks = opening.filter((f) => f.events.some((e) => e.kind === 'attack'));
    expect(flicks.map((f) => f.recommendedPrayer)).toEqual([
      'range',
      'magic',
      'range',
      'magic',
      'range',
      'magic',
      'range',
    ]);
    expect(flicks.slice(1).every((f, i) => f.tickOffset - flicks[i]!.tickOffset >= 2)).toBe(true);
    const replay = recordSolve(nwRearShockwave, easy, undefined, undefined, loader);
    expect(replay.frames.at(-1)?.state.encounter).toMatchObject({ state: { run: { stage: 'intermission' } } });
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
      expect(plan.waypoints.slice(0, 3).map((w) => w.tickOffset)).toEqual([0, 3, 6]);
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
    expect(best.waypoints[0]?.tickOffset).toBe(0);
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
    expect(longPlan!.clashCount).toBe(0);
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

  it('rotates SW and isolates the final 2-stack with Full L on Shockwave + Javelin + 2x Manticore', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      waveNumber: 11,
      playerTile: [23, 42],
      manticoreFirstStyle: 'random',
      placements: [
        { id: 'shock1', kind: 'shockwaveColossus', x: 27, y: 41 },
        { id: 'jav1', kind: 'javelinColossus', x: 30, y: 41 },
        { id: 'mant1', kind: 'manticore', x: 33, y: 41, manticoreMode: 'uncharged' },
        { id: 'mant2', kind: 'manticore', x: 42, y: 41, manticoreMode: 'uncharged' },
      ],
    };
    const search = searchColosseumRoom(scenario, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const best = result.value.solutions[0]!;
    const easy = result.value.easiest!;
    expect(best.fight).toMatchObject({ outcome: 'clear', kills: 4, offPrayer: 0, damage: 0 });
    expect(easy).not.toBe(best);
    expect(easy.name).toContain('Rotate SW');
    expect(easy.name).toContain('Full L');
    expect(easy.fight).toMatchObject({ outcome: 'clear', kills: 4, offPrayer: 0, damage: 0 });
    expect(easy.clashCount + easy.hazardCount).toBe(0);
    expect(easy.switchCount).toBeLessThan(best.switchCount - 10);
    expect(easy.inputs).toBeLessThan(best.inputs - 10);
    const kills = easy.timeline.flatMap((f) => f.events.filter((e) => e.kind === 'kill').map((e) => e.npcLabel));
    expect(kills).toEqual(['Manticore 2', 'Shockwave', 'Manticore 1', 'Javelin']);
    expect(recordSolve(scenario, easy, undefined, undefined, loader).frames.at(-1)?.state.encounter).toMatchObject({
      state: { run: { stage: 'intermission' } },
    });
  });

  it('finds Full L isolation and post-artillery SE/SW 1-by-1 rotations when an out-of-range Manticore sits east of NE', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, () => {
    const base: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      waveNumber: 11,
      playerTile: [23, 42],
      manticoreFirstStyle: 'random',
      placements: [
        { id: 'shock1', kind: 'shockwaveColossus', x: 27, y: 41 },
        { id: 'jav1', kind: 'javelinColossus', x: 30, y: 41 },
        { id: 'mant1', kind: 'manticore', x: 42, y: 41, manticoreMode: 'uncharged' },
      ],
    };
    const search = searchColosseumRoom(base, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const { solutions, easiest } = result.value;
    const best = solutions[0]!;
    expect(solutions.every((p) => p.randomMovementTick === undefined)).toBe(true);
    expect(best.fight).toMatchObject({ outcome: 'clear', kills: 3, offPrayer: 0, damage: 0 });
    expect(easiest).toBeDefined();
    expect(easiest!.name).toContain('Full L');
    expect(easiest!.fight).toMatchObject({ outcome: 'clear', kills: 3, offPrayer: 0, damage: 0 });
    expect(easiest!.clashCount + easiest!.hazardCount).toBe(0);
    expect(easiest!.juggleAttacks).toBeLessThan(best.juggleAttacks);
    expect(easiest!.tightInputs).toBeLessThan(best.tightInputs);

    const rotateSE = solutions.find((p) => p.name === 'Full L · Rotate SE after spear');
    const rotateSW = solutions.find((p) => p.name === 'Full L · Rotate SW after spear');
    expect(rotateSE).toBeDefined();
    expect(rotateSW).toBeDefined();
    expect(rotateSE!.fight).toMatchObject({ outcome: 'clear', kills: 3, offPrayer: 0, damage: 0 });
    expect(rotateSE!.clashCount + rotateSE!.hazardCount).toBe(0);
    expect(rotateSE!.juggleAttacks).toBeLessThan(best.juggleAttacks);
    const seKills = rotateSE!.timeline.flatMap((f) => f.events.filter((e) => e.kind === 'kill').map((e) => e.npcLabel));
    const swKills = rotateSW!.timeline.flatMap((f) => f.events.filter((e) => e.kind === 'kill').map((e) => e.npcLabel));
    expect(seKills).toEqual(['Shockwave', 'Manticore', 'Javelin']);
    expect(swKills).toEqual(['Manticore', 'Shockwave', 'Javelin']);

    for (const manticoreFirstStyle of ['random', 'ranged', 'magic'] as const) {
      const styled: CustomScenarioConfig = { ...base, manticoreFirstStyle };
      const policy = rotateSE!.fight!.policy;
      const route = {
        id: rotateSE!.id,
        name: rotateSE!.name,
        waypoints: [moveAt(0, [23, 43]), moveAt(2, [26, 40])],
        fullL: rotateSE!.fullL,
      };
      const trial = simulateRoute(styled, route, FIGHT_LIMIT, 10, { loader, policy });
      const plan = simulateRoute(styled, route, FIGHT_LIMIT, 10, {
        loader,
        policy,
        prayers: trial.frames.map((f) => f.samplePrayer),
      });
      expect(plan.randomMovementTick).toBeUndefined();
      expect(plan.fight).toMatchObject({ outcome: 'clear', kills: 3, offPrayer: 0, damage: 0 });
      expect(recordSolve(styled, plan, undefined, undefined, loader).frames.at(-1)?.state.encounter).toMatchObject({
        state: { run: { stage: 'intermission' } },
      });
    }
  });

  it.each([
    1, 11,
  ])('prefers Full L for Least effort on Shockwave + Javelin even with T+66 Minotaur and Shaman (Wave %i)', {
    timeout: REAL_CACHE_TEST_TIMEOUT_MS,
  }, (waveNumber) => {
    const scenario: CustomScenarioConfig = {
      ...nwFullL,
      waveNumber,
      reinforcements: ['minotaur', 'serpentShaman'],
    };
    const search = searchColosseumRoom(scenario, loader);
    let result = search.next();
    while (!result.done) result = search.next();
    const easy = result.value.easiest!;
    expect(easy.name).toContain('Full L');
    expect(easy.fight).toMatchObject({ outcome: 'clear', kills: 4, offPrayer: 0, damage: 0 });
    expect(easy.consecutiveSwitches).toBe(0);
    expect(easy.switchCount).toBeLessThanOrEqual(4);
    expect(easy.randomMovementTick).toBeUndefined();
    expect(recordSolve(scenario, easy, undefined, undefined, loader).frames.at(-1)?.state.encounter).toMatchObject({
      state: { run: { stage: 'intermission' } },
    });
  });
});
