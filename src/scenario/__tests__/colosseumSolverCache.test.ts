import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { computeColosseumSolverFingerprint } from '../../../scripts/colosseumSolverFingerprint';
import { loadCacheLoaders, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../test/helpers/real-cache';
import { COLOSSEUM_SPAWN_PRESETS } from '../colosseumPresets';
import { recordSolve } from '../colosseumSimulation';
import { searchColosseumRoom, solveColosseumScenario } from '../colosseumSolver';
import {
  buildColosseumSolverKey,
  COLOSSEUM_SOLVER_CACHE_VERSION,
  clearColosseumSolverCache,
  compressColosseumSolveReport,
  getMemoryCachedSolveReport,
  hydrateCachedColosseumReport,
  loadPrecomputedSolverPack,
  lookupPersistedColosseumSolve,
  persistColosseumSolve,
  setMemoryCachedSolveReport,
} from '../colosseumSolverCache';
import type { CustomScenarioConfig } from '../customScenario';

afterEach(async () => {
  await clearColosseumSolverCache();
});

describe('Colosseum solver cache', () => {
  it('keeps COLOSSEUM_SOLVER_CACHE_VERSION in sync with solver/combat source fingerprint', () => {
    const fingerprint = computeColosseumSolverFingerprint(process.cwd());
    expect(
      COLOSSEUM_SOLVER_CACHE_VERSION,
      'Solver/combat/wave sources changed — run `npm run solver:cache` to refresh cached solves and version.',
    ).toBe(fingerprint);
  });

  it('builds canonical cache keys that ignore UI-only metadata and separate distinct setups', () => {
    const base: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 42],
      waveNumber: 11,
      manticoreFirstStyle: 'random',
      placements: [
        { id: 'shock1', kind: 'shockwaveColossus', x: 27, y: 41 },
        { id: 'jav1', kind: 'javelinColossus', x: 30, y: 41 },
        { id: 'mant1', kind: 'manticore', x: 42, y: 41, manticoreMode: 'uncharged' },
      ],
    };

    const equivalent: CustomScenarioConfig = {
      ...base,
      countdownSeconds: 0,
      colosseumStart: 'active',
      colosseumPracticeSeed: 999,
      placements: base.placements.map((p, i) => ({ ...p, id: `renamed_${i}` })),
    };

    expect(buildColosseumSolverKey(equivalent, 0, true, 10)).toBe(buildColosseumSolverKey(base, 0, true, 10));

    // Different placement order changes NPC turn/ID order and must get its own cache key.
    const reordered: CustomScenarioConfig = {
      ...base,
      placements: [base.placements[1]!, base.placements[0]!, base.placements[2]!],
    };
    expect(buildColosseumSolverKey(reordered, 0, true, 10)).not.toBe(buildColosseumSolverKey(base, 0, true, 10));

    // Different orb style, horizon, range, or warband setting must produce distinct keys.
    expect(buildColosseumSolverKey({ ...base, manticoreFirstStyle: 'ranged' }, 0, true, 10)).not.toBe(
      buildColosseumSolverKey(base, 0, true, 10),
    );
    expect(buildColosseumSolverKey(base, 28, true, 10)).not.toBe(buildColosseumSolverKey(base, 28, true, 5));
    expect(buildColosseumSolverKey(base, 28, true, 10)).not.toBe(buildColosseumSolverKey(base, 28, false, 10));
  });

  it('compresses and deterministically hydrates 28-tick movement drills with identical results', () => {
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 42],
      waveNumber: 11,
      placements: [
        { id: 's', kind: 'shockwaveColossus', x: 27, y: 41 },
        { id: 'j', kind: 'javelinColossus', x: 30, y: 41 },
      ],
    };
    const live = solveColosseumScenario(scenario, 28, true, 10);
    const compressed = compressColosseumSolveReport(live, 12);
    const gen = hydrateCachedColosseumReport(scenario, compressed, true, 10);
    let step = gen.next();
    while (!step.done) step = gen.next();
    const hydrated = step.value!;
    expect(hydrated).not.toBeNull();
    expect(hydrated.easiest?.id).toBe(live.easiest?.id);
    expect(hydrated.easiest?.name).toBe(live.easiest?.name);
    expect(hydrated.easiest?.waypoints).toEqual(live.easiest?.waypoints);
    expect(hydrated.solutions[0]?.id).toBe(live.solutions[0]?.id);
    expect(hydrated.solutions[0]?.frames.map((f) => f.playerTile)).toEqual(
      live.solutions[0]?.frames.map((f) => f.playerTile),
    );
  });

  it('rejects stale-version entries and persists valid entries through IndexedDB + LRU memory cache', async () => {
    const scenario = COLOSSEUM_SPAWN_PRESETS.find((p) => p.id === 'stack_nw_mant_jav')!.scenario;
    const live = solveColosseumScenario(scenario, 28, true, 10);
    const key = buildColosseumSolverKey(scenario, 28, true, 10);

    setMemoryCachedSolveReport(key, live);
    expect(getMemoryCachedSolveReport(key)).toBe(live);

    const compressed = compressColosseumSolveReport(live, 8);
    const staleGen = hydrateCachedColosseumReport(scenario, { ...compressed, v: 'stale-version' }, true, 10);
    expect(staleGen.next().value).toBeNull();

    const customScenario: CustomScenarioConfig = {
      ...scenario,
      playerTile: [22, 42],
    };
    const customKey = buildColosseumSolverKey(customScenario, 28, true, 10);
    const customReport = solveColosseumScenario(customScenario, 28, true, 10);
    await persistColosseumSolve(customKey, customReport);
    const loaded = await lookupPersistedColosseumSolve(customKey);
    expect(loaded?.v).toBe(COLOSSEUM_SOLVER_CACHE_VERSION);
    expect(loaded?.routes[0]?.id).toBe(customReport.solutions[0]?.id);
  });

  it('ships a precomputed pack containing all 15 built-in presets and common stack scenarios', async () => {
    const pack = await loadPrecomputedSolverPack();
    expect(pack).not.toBeNull();
    expect(pack!.version).toBe(COLOSSEUM_SOLVER_CACHE_VERSION);
    for (const preset of COLOSSEUM_SPAWN_PRESETS) {
      const key = buildColosseumSolverKey(preset.scenario, 0, true, 10);
      expect(pack!.entries[key], `missing precomputed entry for preset ${preset.id}`).toBeDefined();
    }
    const threeMobEast: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 42],
      waveNumber: 11,
      manticoreFirstStyle: 'random',
      placements: [
        { id: 's', kind: 'shockwaveColossus', x: 27, y: 41 },
        { id: 'j', kind: 'javelinColossus', x: 30, y: 41 },
        { id: 'm', kind: 'manticore', x: 42, y: 41, manticoreMode: 'uncharged' },
      ],
    };
    expect(pack!.entries[buildColosseumSolverKey(threeMobEast, 0, true, 10)]).toBeDefined();
  });

  it.skipIf(skipWithoutRealCache('pinned'))(
    'hydrates precomputed full-room solves identically to live search and replays cleanly in 3D',
    { timeout: REAL_CACHE_TEST_TIMEOUT_MS },
    async () => {
      const { objTypeLoader } = await loadCacheLoaders('pinned');
      const scenario: CustomScenarioConfig = {
        version: 1,
        arena: 'colosseum',
        playerTile: [23, 42],
        waveNumber: 11,
        manticoreFirstStyle: 'random',
        placements: [
          { id: 's', kind: 'shockwaveColossus', x: 27, y: 41 },
          { id: 'j', kind: 'javelinColossus', x: 30, y: 41 },
          { id: 'm', kind: 'manticore', x: 42, y: 41, manticoreMode: 'uncharged' },
        ],
      };
      const key = buildColosseumSolverKey(scenario, 0, true, 10);
      const cached = await lookupPersistedColosseumSolve(key);
      expect(cached).not.toBeNull();

      const hydrator = hydrateCachedColosseumReport(scenario, cached!, true, 10, objTypeLoader);
      let hStep = hydrator.next();
      while (!hStep.done) hStep = hydrator.next();
      const hydrated = hStep.value!;

      const search = searchColosseumRoom(scenario, objTypeLoader, true, 10);
      let lStep = search.next();
      while (!lStep.done) lStep = search.next();
      const live = lStep.value;

      expect(hydrated.solutions[0]?.id).toBe(live.solutions[0]?.id);
      expect(hydrated.easiest?.id).toBe(live.easiest?.id);
      expect(hydrated.easiest?.fight).toEqual(live.easiest?.fight);
      expect(hydrated.easiest?.juggleAttacks).toBe(live.easiest?.juggleAttacks);
      expect(hydrated.easiest?.switchCount).toBe(live.easiest?.switchCount);
      expect(hydrated.solutions.some((p) => p.name === 'Full L · Rotate SE after spear')).toBe(true);
      expect(
        recordSolve(scenario, hydrated.easiest!, undefined, undefined, objTypeLoader).frames.at(-1)?.state.encounter,
      ).toMatchObject({ state: { run: { stage: 'intermission' } } });
    },
  );
});
