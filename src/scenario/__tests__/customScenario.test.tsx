// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveColosseumModifiersCard } from '../../components/RuneLiteShell/LiveColosseumModifiersCard';
import { ScenarioBuilderModal } from '../../components/ScenarioBuilder/ScenarioBuilderModal';
import { ScenarioSidebarPanel } from '../../components/ScenarioBuilder/ScenarioSidebarPanel';
import type { NpcActor } from '../../core/actors/NpcActor';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../core/constants';
import { isSolHereditSnapshot } from '../../core/encounters/snapshot';
import { isCoreEvent } from '../../core/events/types';
import { PlayerInputDriver } from '../../core/playerInput';
import { SimulationEngine } from '../../core/SimulationEngine';
import { beesDefinition } from '../../encounters/colosseum/modifiers/bees';
import { solarflareDefinition } from '../../encounters/colosseum/modifiers/solarflare';
import { colosseumWaveArenaPlaceholder } from '../../encounters/colosseum/waves/arena';
import { CUSTOM_SCENARIO_SPAWN_TICK } from '../../encounters/colosseum/waves/ColosseumWaveRun';
import { InfernoEncounter } from '../../encounters/inferno/InfernoEncounter';
import { encounterCountsDownFightStart, encounterOffersCountdownMovement } from '../../encounters/modules';
import { COLOSSEUM_START_WAVE_KEY } from '../../encounters/solHeredit/controls';
import { SolHereditEncounter } from '../../encounters/solHeredit/SolHereditEncounter';
import { manticoreDefinition, manticoreHeldOrbs } from '../../npcs/colosseum/manticore';
import { MINOTAUR_NPC_ID, MINOTAUR_ROUTEFIND_NPC_ID } from '../../npcs/colosseum/minotaur';
import { warbanderDefinition } from '../../npcs/colosseum/warband';
import { CollisionFlag } from '../../rs/collision/CollisionFlag';
import { COLOSSEUM_SPAWN_PRESETS } from '../colosseumPresets';
import { COLOSSEUM_SOLVER_SEED, recordSolve, simulateRoute } from '../colosseumSimulation';
import { moveAt, solveColosseumScenario } from '../colosseumSolver';
import {
  COLOSSEUM_CUSTOM_SCENARIO_KEY,
  COLOSSEUM_PILLARS,
  COLOSSEUM_SCENARIO_PALETTE,
  type CustomScenarioConfig,
  createDefaultScenario,
  hasScenarioLineOfSight,
  hasScenarioLineOfSightToNpc,
  INFERNO_CUSTOM_SCENARIO_KEY,
  isManticorePrecharged,
  isScenarioFootprintValid,
  isScenarioTileWalkable,
  parseCustomScenario,
  scenarioNpcSize,
  serializeCustomScenario,
  snapshotScenarioFromSimulation,
} from '../customScenario';
import { nwJavelinPull } from './fixtures/nwJavelinPull';

const originalArena = getArenaConfig();
const originalFallback = getArenaAllowUnboundedFallback();

afterEach(() => {
  cleanup();
  setArenaConfig(originalArena, originalFallback);
});

function installColosseumPillarArena(): void {
  const base = colosseumWaveArenaPlaceholder();
  const walkable = base.walkableTiles ?? new Set<string>();
  const flags = new Int32Array(64 * 64);
  for (let x = 0; x < 64; x++) {
    for (let y = 0; y < 64; y++) {
      if (!walkable.has(`${x},${y}`)) flags[x * 64 + y] = CollisionFlag.FLOOR;
    }
  }
  for (const pillar of COLOSSEUM_PILLARS) {
    for (let dx = 0; dx < pillar.size; dx++) {
      for (let dy = 0; dy < pillar.size; dy++) {
        flags[(pillar.x + dx) * 64 + (pillar.y + dy)] = CollisionFlag.OBJECT | CollisionFlag.OBJECT_PROJECTILE_BLOCKER;
      }
    }
  }
  const getFlag = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= 64 || y >= 64) return -1;
    return flags[x * 64 + y]!;
  };
  setArenaConfig(
    {
      ...base,
      collisionMap: {
        sizeX: 64,
        sizeY: 64,
        getFlag,
        hasFlag(x: number, y: number, mask: number) {
          const f = getFlag(x, y);
          return f === -1 || (f & mask) !== 0;
        },
      } as never,
    },
    false,
  );
}

function visualAnimationsOf(engine: SimulationEngine): { actorId: string; clipId: string | number }[] {
  return engine
    .getLastTickEvents()
    .filter((e) => e.type === 'encounter_visual')
    .flatMap((e) => (e as unknown as { animations?: { actorId: string; clipId: string | number }[] }).animations ?? []);
}

describe('Custom Scenario Builder (Colosseum & Inferno)', () => {
  it('computes OSRS pillar-blocked Line of Sight accurately in Colosseum and Inferno', () => {
    // SW pillar in Colosseum covers x 24..26, y 26..28.
    // Player directly south at (25, 25) should NOT see directly north behind pillar at (25, 30).
    expect(hasScenarioLineOfSight('colosseum', 25, 25, 25, 30)).toBe(false);
    // Open diagonal clear of pillars should have LoS.
    expect(hasScenarioLineOfSight('colosseum', 25, 25, 30, 25)).toBe(true);

    // Inferno NE pillar covers x 34..36, y 39..41.
    // Player at (35, 42) cannot see (35, 36) while NE pillar is intact, but CAN see it when destroyed.
    expect(hasScenarioLineOfSight('inferno', 35, 42, 35, 36, { west: false, south: false, northEast: false })).toBe(
      false,
    );
    expect(hasScenarioLineOfSight('inferno', 35, 42, 35, 36, { west: false, south: false, northEast: true })).toBe(
      true,
    );
    // 3x3 mob whose footprint pokes east past the pillar at x=37 has LoS from (37, 42).
    expect(
      hasScenarioLineOfSightToNpc('inferno', 37, 42, 35, 35, 3, { west: false, south: false, northEast: false }),
    ).toBe(true);
  });

  it('spawns exact Colosseum scenario NPCs in authentic turn order with pre-charged 3-orb Manticore and custom player tile', () => {
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      colosseumStart: 'wave',
      playerTile: [25, 25],
      placements: [
        { id: 'j1', kind: 'javelinColossus', x: 24, y: 32 },
        { id: 'm1', kind: 'manticore', x: 24, y: 29, manticoreMode: 'charged_ranged' },
        { id: 'f1', kind: 'fremennikBerserker', x: 28, y: 25 },
      ],
      redFlag: true,
      countdownSeconds: 3,
    };
    const serialized = serializeCustomScenario(scenario);
    expect(parseCustomScenario(serialized, 'colosseum')?.placements).toHaveLength(3);

    const enc = new SolHereditEncounter(12345);
    const mechanics = { [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serialized };
    enc.configureRunStart(mechanics);

    expect(enc.getDefaultPlayerStart(mechanics)).toEqual([25, 25]);
    const actors = enc.createNpcs();
    expect(actors).toHaveLength(3);
    // Authentic COLOSSEUM_INITIAL_TURN_ORDER: Warband -> Manticore -> Javelin
    expect(actors[0]!.position).toEqual([28, 25]);
    expect(actors[1]!.position).toEqual([24, 29]);
    expect(actors[2]!.position).toEqual([24, 32]);
    expect(actors.every((a) => a.spawnTick === CUSTOM_SCENARIO_SPAWN_TICK)).toBe(true);

    // Pre-charged Manticore immediately holds all 3 orbs at tick 0 (visible during 3s countdown!)
    const manticore = actors[1]!;
    expect(manticoreDefinition.isActor(manticore)).toBe(true);
    if (manticoreDefinition.isActor(manticore)) {
      const orbs = manticoreHeldOrbs(manticore, 0);
      expect(orbs).toHaveLength(3);
    }
  });

  it('spawns exact Inferno scenario NPCs and intact pillars at tick 0 with custom player tile', () => {
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'inferno',
      playerTile: [34, 42],
      destroyedPillars: { west: true, south: false, northEast: false },
      placements: [
        { id: 'mag1', kind: 'mager', x: 33, y: 34 },
        { id: 'rng1', kind: 'ranger', x: 38, y: 34 },
        { id: 'blob1', kind: 'blob', x: 29, y: 34 },
      ],
      countdownSeconds: 3,
    };
    const serialized = serializeCustomScenario(scenario);

    const enc = new InfernoEncounter(42);
    const mechanics = { [INFERNO_CUSTOM_SCENARIO_KEY]: serialized };
    enc.configureRunStart(mechanics);

    expect(enc.getDefaultPlayerStart(mechanics)).toEqual([34, 42]);
    const actors = enc.createNpcs();
    // 2 intact pillars (south + northEast; west is destroyed) + 3 placed mobs = 5 actors at tick 0!
    expect(actors).toHaveLength(5);
    const mobPositions = actors.slice(2).map((a) => a.position);
    expect(mobPositions).toEqual([
      [33, 34],
      [38, 34],
      [29, 34],
    ]);
  });

  it('renders ScenarioBuilderModal and invokes onPlay with the current scenario', () => {
    const scenario = createDefaultScenario('colosseum');
    const onPlay = vi.fn();
    const onChange = vi.fn();

    render(
      <ScenarioBuilderModal
        open
        scenario={scenario}
        onChange={onChange}
        onClose={vi.fn()}
        onPlay={onPlay}
        onSaveScenario={vi.fn()}
        canLoadCurrentFight={false}
        onLoadCurrentFight={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    expect(screen.getByText('Scenario Builder')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Fortis Colosseum' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'The Inferno' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Play Scenario/ }));
    expect(onPlay).toHaveBeenCalledWith(scenario);
  });

  it('enables fight-start countdown for custom Colosseum & Inferno scenarios so Manticores cannot fire before GO', () => {
    const coloWithCountdown = serializeCustomScenario({
      version: 1,
      arena: 'colosseum',
      playerTile: [25, 25],
      placements: [{ id: 'm1', kind: 'manticore', x: 28, y: 25, manticoreMode: 'charged_ranged' }],
      countdownSeconds: 3,
    });
    const coloNoCountdown = serializeCustomScenario({
      version: 1,
      arena: 'colosseum',
      playerTile: [25, 25],
      placements: [{ id: 'm1', kind: 'manticore', x: 28, y: 25, manticoreMode: 'charged_ranged' }],
      countdownSeconds: 0,
    });
    // Ordinary wave 11 opens on modifier choice (no countdown); custom wave 11 MUST count down on entry & restart.
    expect(encounterCountsDownFightStart('sol_heredit', { [COLOSSEUM_START_WAVE_KEY]: '11' }, 'entry')).toBe(false);
    expect(
      encounterCountsDownFightStart(
        'sol_heredit',
        { [COLOSSEUM_START_WAVE_KEY]: '11', [COLOSSEUM_CUSTOM_SCENARIO_KEY]: coloWithCountdown },
        'entry',
      ),
    ).toBe(true);
    expect(
      encounterCountsDownFightStart(
        'sol_heredit',
        { [COLOSSEUM_START_WAVE_KEY]: '11', [COLOSSEUM_CUSTOM_SCENARIO_KEY]: coloWithCountdown },
        'restart',
      ),
    ).toBe(true);
    expect(
      encounterCountsDownFightStart(
        'sol_heredit',
        { [COLOSSEUM_START_WAVE_KEY]: '11', [COLOSSEUM_CUSTOM_SCENARIO_KEY]: coloNoCountdown },
        'entry',
      ),
    ).toBe(false);

    const infernoWithCountdown = serializeCustomScenario({
      version: 1,
      arena: 'inferno',
      playerTile: [34, 42],
      placements: [{ id: 'r1', kind: 'ranger', x: 38, y: 34 }],
      countdownSeconds: 3,
    });
    const infernoNoCountdown = serializeCustomScenario({
      version: 1,
      arena: 'inferno',
      playerTile: [34, 42],
      placements: [{ id: 'r1', kind: 'ranger', x: 38, y: 34 }],
      countdownSeconds: 0,
    });
    expect(
      encounterCountsDownFightStart('inferno', { [INFERNO_CUSTOM_SCENARIO_KEY]: infernoWithCountdown }, 'entry'),
    ).toBe(true);
    expect(
      encounterCountsDownFightStart('inferno', { [INFERNO_CUSTOM_SCENARIO_KEY]: infernoNoCountdown }, 'entry'),
    ).toBe(false);
    expect(encounterOffersCountdownMovement('inferno', { [INFERNO_CUSTOM_SCENARIO_KEY]: infernoWithCountdown })).toBe(
      false,
    );
  });

  it('supports selecting, nudging, cycling Manticore orbs, duplicating, and undo/redo in ScenarioBuilderModal', () => {
    const initial: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [25, 25],
      placements: [{ id: 'm1', kind: 'manticore', x: 30, y: 30, manticoreMode: 'uncharged' }],
      countdownSeconds: 3,
    };
    const latest: { value: CustomScenarioConfig } = { value: initial };

    function Harness() {
      const [s, setS] = useState(initial);
      return (
        <ScenarioBuilderModal
          open
          scenario={s}
          onChange={(next) => {
            latest.value = next;
            setS(next);
          }}
          onClose={vi.fn()}
          onPlay={vi.fn()}
          onSaveScenario={vi.fn()}
          canLoadCurrentFight={false}
          onLoadCurrentFight={vi.fn()}
          onNotify={vi.fn()}
        />
      );
    }

    render(<Harness />);

    const start = screen.getByRole('combobox', { name: 'Colosseum NPC start' });
    expect(start).toHaveDisplayValue('Auto (active)');
    for (const mode of ['wave', 'active']) {
      fireEvent.change(start, { target: { value: mode } });
      expect(parseCustomScenario(serializeCustomScenario(latest.value))?.colosseumStart).toBe(mode);
    }
    fireEvent.change(start, { target: { value: 'auto' } });
    expect(latest.value.colosseumStart).toBeUndefined();

    // Select the placed Manticore from the Placed Mobs list
    fireEvent.click(screen.getByTitle('Select Manticore (Uncharged)'));
    expect(screen.getByText(/Selected: Mant \(30, 30\)/)).toBeTruthy();

    // Nudge East (+1 X)
    fireEvent.click(screen.getByRole('button', { name: 'Nudge east' }));
    expect(latest.value.placements[0]).toMatchObject({ x: 31, y: 30 });

    // Cycle Manticore orbs moves uncharged -> charged_ranged -> charged_magic -> uncharged
    fireEvent.click(screen.getByRole('button', { name: 'Cycle Orbs' }));
    expect(latest.value.placements[0]?.manticoreMode).toBe('charged_ranged');
    fireEvent.click(screen.getByRole('button', { name: 'Cycle Orbs' }));
    expect(latest.value.placements[0]?.manticoreMode).toBe('charged_magic');

    // Unchecking Pre-charged opts into uncharged fixed-order mode while preserving orb order, and back on
    const prechargeBox = screen.getByLabelText(/Pre-charged/);
    fireEvent.click(prechargeBox);
    expect(latest.value.placements[0]?.manticoreMode).toBe('uncharged_magic');
    fireEvent.click(screen.getByRole('button', { name: 'Cycle Orbs' }));
    expect(latest.value.placements[0]?.manticoreMode).toBe('uncharged_ranged');
    fireEvent.click(screen.getByLabelText(/Pre-charged/));
    expect(latest.value.placements[0]?.manticoreMode).toBe('charged_ranged');

    // Fine-grained ±1 spawn delay steppers adjust by 1 tick
    fireEvent.click(screen.getByRole('button', { name: 'Increase spawn delay by 1 tick' }));
    expect(latest.value.placements[0]?.spawnDelayTicks).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Decrease spawn delay by 1 tick' }));
    expect(latest.value.placements[0]?.spawnDelayTicks).toBeUndefined();

    // Duplicate the Manticore
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(latest.value.placements).toHaveLength(2);

    // Undo duplicate -> back to 1 placement; Redo -> back to 2 placements
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    expect(latest.value.placements).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Redo/ }));
    expect(latest.value.placements).toHaveLength(2);
  });

  it('spawns orb-bearing palette Manticores pre-charged with 3 orbs loaded at tick 0, while uncharged fixed-order modes still charge naturally', () => {
    const paletteR = COLOSSEUM_SCENARIO_PALETTE.find((e) => e.paletteId === 'col_manticore_r')!;
    const paletteM = COLOSSEUM_SCENARIO_PALETTE.find((e) => e.paletteId === 'col_manticore_m')!;
    expect(paletteR.manticoreMode).toBe('charged_ranged');
    expect(paletteM.manticoreMode).toBe('charged_magic');
    expect(isManticorePrecharged(paletteR.manticoreMode)).toBe(true);
    expect(isManticorePrecharged(paletteM.manticoreMode)).toBe(true);

    // 1. Placing the orb-bearing Range-first palette card spawns PRE-CHARGED with all 3 orbs hovering at tick 0
    // and throws Range -> Mage -> Melee immediately once T0+3 (tick 4) arrives without a 10-tick charge wait.
    const chargedScenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      colosseumStart: 'wave',
      playerTile: [23, 43],
      placements: [{ id: 'm1', kind: 'manticore', x: 24, y: 36, manticoreMode: paletteR.manticoreMode }],
      countdownSeconds: 3,
    };
    const chargedSerialized = serializeCustomScenario(chargedScenario);
    expect(parseCustomScenario(chargedSerialized, 'colosseum')?.placements[0]?.manticoreMode).toBe('charged_ranged');

    const chargedEngine = new SimulationEngine({
      encounter: new SolHereditEncounter(42),
      mechanics: {
        infiniteHealth: true,
        [COLOSSEUM_START_WAVE_KEY]: '10',
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: chargedSerialized,
      },
    });
    installColosseumPillarArena();
    const chargedSnap0 = chargedEngine.getState();
    expect(chargedSnap0.encounter.kind).toBe('sol_heredit');
    if (chargedSnap0.encounter.kind === 'sol_heredit') {
      expect(chargedSnap0.encounter.visuals.heldOrbs?.map((o) => o.spotAnimId)).toEqual([2683, 2681, 2685]);
    }
    const chargedAttacks = new Map<number, string[]>();
    for (let tick = 1; tick <= 7; tick++) {
      chargedEngine.advanceTick([23, 43]);
      const attacks = chargedEngine
        .getLastTickEvents()
        .filter((e) => e.type === 'attack_started' && e.sourceId !== 'player')
        .map((e) => (e as { style: string }).style);
      if (attacks.length > 0) chargedAttacks.set(tick, attacks);
    }
    expect(chargedAttacks.get(4)).toEqual(['range']);
    expect(chargedAttacks.get(5)).toEqual(['magic']);
    expect(chargedAttacks.get(6)).toEqual(['melee']);

    // 2. Uncharged fixed-order mode (uncharged_ranged / uncharged_magic) still spawns uncharged (0 held orbs at tick 0)
    // so Ranger + Lion Double South naturally off-ticks at T0+16/+17/+18 (ticks 17/18/19).
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 36],
      placements: [
        { id: 'm1', kind: 'manticore', x: 29, y: 31, manticoreMode: 'uncharged_ranged' },
        { id: 'j1', kind: 'javelinColossus', x: 32, y: 27 },
      ],
      countdownSeconds: 3,
    };
    const serialized = serializeCustomScenario(scenario);
    expect(parseCustomScenario(serialized, 'colosseum')?.placements[0]?.manticoreMode).toBe('uncharged_ranged');

    const engine = new SimulationEngine({
      encounter: new SolHereditEncounter(42),
      mechanics: {
        infiniteHealth: true,
        [COLOSSEUM_START_WAVE_KEY]: '10',
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serialized,
      },
    });
    installColosseumPillarArena();

    // Uncharged at tick 0 -> zero hovering orbs
    const snap0 = engine.getState();
    expect(snap0.encounter.kind).toBe('sol_heredit');
    if (snap0.encounter.kind === 'sol_heredit') {
      expect(snap0.encounter.visuals.heldOrbs ?? []).toHaveLength(0);
    }

    const attackLog = new Map<number, string[]>();
    const animLog = new Map<number, string[]>();
    for (let tick = 1; tick <= 22; tick++) {
      engine.advanceTick([23, 43]);
      const evs = engine.getLastTickEvents();
      const attacks = evs
        .filter((e) => e.type === 'attack_started' && e.sourceId !== 'player')
        .map((e) => {
          const a = e as { sourceId: string; style: string };
          return `${a.sourceId.includes('manticore') ? 'mant' : 'jav'}:${a.style}`;
        });
      if (attacks.length > 0) attackLog.set(tick, attacks);
      const anims = visualAnimationsOf(engine).map(
        (a) => `${a.actorId.includes('manticore') ? 'mant' : 'jav'}:${a.clipId}`,
      );
      if (anims.length > 0) animLog.set(tick, anims);
    }

    // Never attacks early on T0+3..T0+8 (ticks 4..9); Javelin opens at T0+9 (tick 10)
    expect(attackLog.get(4)).toBeUndefined();
    expect(attackLog.get(7)).toBeUndefined();
    expect(attackLog.get(10)).toEqual(['jav:range']);
    expect(animLog.get(11)).toEqual(['mant:charge']);
    expect(attackLog.get(15)).toEqual(['jav:range']);
    // Deterministic Range -> Mage -> Melee throw on ticks 17, 18, 19 — completely off-tick from Javelin on 15 and 20!
    expect(attackLog.get(17)).toEqual(['mant:range']);
    expect(attackLog.get(18)).toEqual(['mant:magic']);
    expect(attackLog.get(19)).toEqual(['mant:melee']);
    expect(attackLog.get(20)).toEqual(['jav:range']);

    // Verify uncharged_magic also spawns uncharged and throws Mage -> Range -> Melee
    const magicEngine = new SimulationEngine({
      encounter: new SolHereditEncounter(42),
      mechanics: {
        infiniteHealth: true,
        [COLOSSEUM_START_WAVE_KEY]: '10',
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serializeCustomScenario({
          version: 1,
          arena: 'colosseum',
          playerTile: [23, 36],
          placements: [
            { id: 'm1', kind: 'manticore', x: 29, y: 31, manticoreMode: 'uncharged_magic' },
            { id: 'j1', kind: 'javelinColossus', x: 32, y: 27 },
          ],
          countdownSeconds: 3,
        }),
      },
    });
    installColosseumPillarArena();
    const magicAttacks = new Map<number, string[]>();
    for (let tick = 1; tick <= 20; tick++) {
      magicEngine.advanceTick([23, 43]);
      const attacks = magicEngine
        .getLastTickEvents()
        .filter((e) => e.type === 'attack_started' && e.sourceId !== 'player')
        .map((e) => {
          const a = e as { sourceId: string; style: string };
          return `${a.sourceId.includes('manticore') ? 'mant' : 'jav'}:${a.style}`;
        });
      if (attacks.length > 0) magicAttacks.set(tick, attacks);
    }
    expect(magicAttacks.get(17)).toEqual(['mant:magic']);
    expect(magicAttacks.get(18)).toEqual(['mant:range']);
    expect(magicAttacks.get(19)).toEqual(['mant:melee']);
    expect(magicAttacks.get(20)).toEqual(['jav:range']);
  });

  it('re-applies setMechanicsConfig at tick 0 on SimulationEngine without duplicate pillar/NPC errors (Inferno & Colosseum)', () => {
    const infScenario = serializeCustomScenario({
      version: 1,
      arena: 'inferno',
      playerTile: [34, 42],
      destroyedPillars: { west: false, south: false, northEast: false },
      placements: [
        { id: 'mag1', kind: 'mager', x: 33, y: 34 },
        { id: 'rng1', kind: 'ranger', x: 38, y: 34 },
      ],
      countdownSeconds: 3,
    });
    const infMechanics = { infernoStartWave: '50', [INFERNO_CUSTOM_SCENARIO_KEY]: infScenario };
    const infEngine = new SimulationEngine({ encounter: new InfernoEncounter(42), mechanics: infMechanics });
    // Exact call sequence buildEngineForScene + useSimulationWiring runs on encounter entry:
    expect(() => infEngine.setMechanicsConfig(infMechanics)).not.toThrow();
    expect(infEngine.getState().playerPosition).toEqual([34, 42]);
    // 3 intact pillars + 2 placed mobs = 5 NPCs, zero duplicates.
    expect(infEngine.getState().npcs).toHaveLength(5);
    expect(() => infEngine.advanceTick([34, 42])).not.toThrow();

    // Clearing custom scenario at tick 0 cleanly removes custom opening actors.
    const infEngine2 = new SimulationEngine({ encounter: new InfernoEncounter(42), mechanics: infMechanics });
    expect(() =>
      infEngine2.setMechanicsConfig({ infernoStartWave: '1', [INFERNO_CUSTOM_SCENARIO_KEY]: '' }),
    ).not.toThrow();
    expect(infEngine2.getState().npcs).toHaveLength(0);

    // Colosseum tick-0 custom scenario swap also rebuilds opening actors cleanly.
    const colScenario1 = serializeCustomScenario({
      version: 1,
      arena: 'colosseum',
      playerTile: [25, 25],
      placements: [{ id: 'm1', kind: 'manticore', x: 30, y: 26, manticoreMode: 'charged_ranged' }],
      countdownSeconds: 3,
    });
    const colScenario2 = serializeCustomScenario({
      version: 1,
      arena: 'colosseum',
      playerTile: [28, 25],
      placements: [
        { id: 'm1', kind: 'manticore', x: 30, y: 26, manticoreMode: 'charged_magic' },
        { id: 'j1', kind: 'javelinColossus', x: 34, y: 26 },
      ],
      countdownSeconds: 3,
    });
    const colEngine = new SimulationEngine({
      encounter: new SolHereditEncounter(99),
      mechanics: { [COLOSSEUM_START_WAVE_KEY]: '11', [COLOSSEUM_CUSTOM_SCENARIO_KEY]: colScenario1 },
    });
    expect(colEngine.getState().npcs).toHaveLength(1);
    expect(() =>
      colEngine.setMechanicsConfig({
        [COLOSSEUM_START_WAVE_KEY]: '11',
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: colScenario2,
      }),
    ).not.toThrow();
    expect(colEngine.getState().npcs).toHaveLength(2);
    expect(colEngine.getState().playerPosition).toEqual([28, 25]);
  });

  it('runs full Inferno custom scenarios (0 mobs, all 7 species, destroyed pillars, Zuk transition, and retry-wave)', () => {
    // 1. Empty 0-mob Inferno scenario ticks cleanly without crashing or advancing into wave 51
    const emptyScenario = serializeCustomScenario({
      version: 1,
      arena: 'inferno',
      playerTile: [34, 42],
      destroyedPillars: { west: false, south: false, northEast: false },
      placements: [],
      countdownSeconds: 3,
    });
    const emptyMechanics = { infernoStartWave: '50', [INFERNO_CUSTOM_SCENARIO_KEY]: emptyScenario };
    const emptyEngine = new SimulationEngine({ encounter: new InfernoEncounter(11), mechanics: emptyMechanics });
    expect(() => emptyEngine.setMechanicsConfig(emptyMechanics)).not.toThrow();
    expect(emptyEngine.getState().npcs).toHaveLength(3); // 3 intact pillar proxies
    for (let i = 0; i < 5; i++) emptyEngine.advanceTick([34, 42]);
    const emptySnap = emptyEngine.getState().encounter;
    expect(emptySnap.kind).toBe('inferno');
    if (emptySnap.kind === 'inferno') expect(emptySnap.state.wave).toBe(50);

    // 2. All 7 Inferno species with mixed destroyed pillars run 10 ticks cleanly
    const allSpeciesScenario = serializeCustomScenario({
      version: 1,
      arena: 'inferno',
      playerTile: [34, 42],
      destroyedPillars: { west: true, south: false, northEast: true },
      placements: [
        { id: 'n1', kind: 'nibbler', x: 25, y: 38 },
        { id: 'b1', kind: 'bat', x: 27, y: 38 },
        { id: 'bl1', kind: 'blob', x: 30, y: 34 },
        { id: 'me1', kind: 'meleer', x: 20, y: 30 },
        { id: 'r1', kind: 'ranger', x: 38, y: 34 },
        { id: 'm1', kind: 'mager', x: 22, y: 20 },
        { id: 'j1', kind: 'jad', x: 36, y: 20 },
      ],
      countdownSeconds: 3,
    });
    const allMechanics = { infernoStartWave: '50', [INFERNO_CUSTOM_SCENARIO_KEY]: allSpeciesScenario };
    const allEngine = new SimulationEngine({ encounter: new InfernoEncounter(22), mechanics: allMechanics });
    expect(() => allEngine.setMechanicsConfig(allMechanics)).not.toThrow();
    expect(allEngine.getState().npcs).toHaveLength(8); // 1 intact south pillar + 7 mobs
    for (let i = 0; i < 10; i++) allEngine.advanceTick([34, 42]);

    // 3. Retry-wave restarts cleanly back on the placed playerTile with zero duplicate IDs
    const retryPlan = allEngine.planPracticeRestart({ encounter: 'inferno', type: 'retry-wave' });
    expect(retryPlan).not.toBeNull();
    const mergedRetry = { ...allMechanics, ...(retryPlan?.runMechanics ?? {}) };
    const retried = new SimulationEngine({ encounter: new InfernoEncounter(23), mechanics: mergedRetry });
    expect(() => retried.setMechanicsConfig(mergedRetry)).not.toThrow();
    expect(retried.getState().playerPosition).toEqual([34, 42]);
    expect(retried.getState().npcs).toHaveLength(8);

    // 4. Wave 69 (Zuk) -> Custom Inferno scenario at tick 0 despawns Zuk + glyph cleanly
    const zukEngine = new SimulationEngine({
      encounter: new InfernoEncounter(33),
      mechanics: { infernoStartWave: '69' },
    });
    expect(zukEngine.getState().npcs.length).toBeGreaterThan(0);
    expect(() => zukEngine.setMechanicsConfig(allMechanics)).not.toThrow();
    expect(zukEngine.getState().npcs).toHaveLength(8);
    expect(zukEngine.getState().playerPosition).toEqual([34, 42]);
  });

  it('runs all Colosseum species + Manticore orb modes, Sol->Custom transition, retry-wave, and live snapshotting', () => {
    const fullColConfig: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [25, 25],
      placements: [
        { id: 's1', kind: 'serpentShaman', x: 20, y: 28 },
        { id: 'jg1', kind: 'jaguarWarrior', x: 21, y: 31 },
        { id: 'jv1', kind: 'javelinColossus', x: 30, y: 31 },
        { id: 'm_u', kind: 'manticore', x: 34, y: 31, manticoreMode: 'uncharged' },
        { id: 'm_r', kind: 'manticore', x: 38, y: 31, manticoreMode: 'charged_ranged' },
        { id: 'm_m', kind: 'manticore', x: 42, y: 31, manticoreMode: 'charged_magic' },
        { id: 'mn1', kind: 'minotaur', x: 30, y: 36 },
        { id: 'sh1', kind: 'shockwaveColossus', x: 36, y: 36 },
        { id: 'fb1', kind: 'fremennikBerserker', x: 28, y: 25 },
        { id: 'fa1', kind: 'fremennikArcher', x: 29, y: 25 },
        { id: 'fs1', kind: 'fremennikSeer', x: 30, y: 25 },
      ],
      redFlag: true,
      countdownSeconds: 3,
    };
    const colMechanics = {
      [COLOSSEUM_START_WAVE_KEY]: '11',
      [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serializeCustomScenario(fullColConfig),
    };

    // Wave 12 (Sol) -> Wave 11 Custom Colosseum at tick 0 despawns Sol and installs all 11 placed mobs
    const engine = new SimulationEngine({
      encounter: new SolHereditEncounter(55),
      mechanics: { [COLOSSEUM_START_WAVE_KEY]: '12' },
    });
    expect(engine.getState().npcs).toHaveLength(1); // Sol
    expect(() => engine.setMechanicsConfig(colMechanics)).not.toThrow();
    expect(engine.getState().npcs).toHaveLength(11);
    expect(engine.getState().playerPosition).toEqual([25, 25]);

    // Pre-charged Manticores (2 of 3) immediately hold 3 orbs each at tick 0 -> 6 total held orbs
    const snap0 = engine.getState();
    expect(snap0.encounter.kind).toBe('sol_heredit');
    if (snap0.encounter.kind === 'sol_heredit') {
      expect(snap0.encounter.visuals.heldOrbs).toHaveLength(6);
    }

    // Snapshot back from live simulation reproduces living actors + player position
    const captured = snapshotScenarioFromSimulation('colosseum', snap0);
    expect(captured.arena).toBe('colosseum');
    expect(captured.colosseumStart).toBe('active');
    expect(captured.playerTile).toEqual([25, 25]);
    expect(captured.placements).toHaveLength(11);
    expect(captured.placements.filter((n) => n.kind === 'manticore').map((n) => n.manticoreMode)).toEqual([
      'uncharged',
      'charged_ranged',
      'charged_magic',
    ]);

    // Advance 8 ticks with all 11 mobs active
    for (let i = 0; i < 8; i++) engine.advanceTick([25, 25]);

    // Retry wave keeps custom scenario and countdown enabled
    const retryPlan = engine.planPracticeRestart({ encounter: 'sol_heredit', type: 'retry-wave' });
    expect(retryPlan).not.toBeNull();
    const mergedRetry = { ...colMechanics, ...(retryPlan?.runMechanics ?? {}) };
    expect(encounterCountsDownFightStart('sol_heredit', mergedRetry, 'restart')).toBe(true);
    const retried = new SimulationEngine({ encounter: new SolHereditEncounter(56), mechanics: mergedRetry });
    expect(() => retried.setMechanicsConfig(mergedRetry)).not.toThrow();
    expect(retried.getState().npcs).toHaveLength(11);
    expect(retried.getState().playerPosition).toEqual([25, 25]);
  });

  it('handles keyboard shortcuts, input-focus protection, pillar toggle, and ScenarioSidebarPanel saved scenarios', () => {
    const initial: CustomScenarioConfig = {
      version: 1,
      arena: 'inferno',
      playerTile: [34, 42],
      destroyedPillars: { west: false, south: false, northEast: false },
      placements: [{ id: 'r1', kind: 'ranger', x: 30, y: 34 }],
      countdownSeconds: 3,
    };
    const latest: { value: CustomScenarioConfig } = { value: initial };
    const onSaveScenario = vi.fn();

    function ModalHarness() {
      const [s, setS] = useState(initial);
      return (
        <ScenarioBuilderModal
          open
          scenario={s}
          onChange={(next) => {
            latest.value = next;
            setS(next);
          }}
          onClose={vi.fn()}
          onPlay={vi.fn()}
          onSaveScenario={onSaveScenario}
          canLoadCurrentFight={false}
          onLoadCurrentFight={vi.fn()}
          onNotify={vi.fn()}
        />
      );
    }

    render(<ModalHarness />);

    // Select ranger, nudge north via keyboard ArrowUp
    fireEvent.click(screen.getByTitle('Select Jal-Xil (Ranger)'));
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(latest.value.placements[0]).toMatchObject({ x: 30, y: 35 });

    // Typing Delete/Arrow inside Scenario Name input must NOT delete or move the selected mob!
    const nameInput = screen.getByPlaceholderText('Scenario name...');
    fireEvent.keyDown(nameInput, { key: 'Delete' });
    fireEvent.keyDown(nameInput, { key: 'ArrowUp' });
    expect(latest.value.placements).toHaveLength(1);
    expect(latest.value.placements[0]).toMatchObject({ x: 30, y: 35 });

    // Toggle West Inferno pillar Down -> Intact
    const intactBtns = screen.getAllByRole('button', { name: 'Intact' });
    fireEvent.click(intactBtns[0]!);
    expect(latest.value.destroyedPillars?.west).toBe(true);

    // Ctrl+Z undoes pillar toggle; Ctrl+Y redoes it
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(latest.value.destroyedPillars?.west).toBe(false);
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(latest.value.destroyedPillars?.west).toBe(true);

    // Delete key on window removes selected mob
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(latest.value.placements).toHaveLength(0);

    cleanup();

    // ScenarioSidebarPanel: switching arena, playing saved scenario, deleting saved scenario
    const onChangeScenario = vi.fn();
    const onPlayScenario = vi.fn();
    const onDeleteSaved = vi.fn();
    const saved = { id: 's1', name: 'My Wave 50', createdAt: 1, scenario: initial };
    render(
      <ScenarioSidebarPanel
        scenario={createDefaultScenario('colosseum')}
        activeCustomScenario={false}
        savedScenarios={[saved]}
        canLoadCurrentFight={false}
        onChangeScenario={onChangeScenario}
        onOpenModal={vi.fn()}
        onPlayScenario={onPlayScenario}
        onExitCustomScenario={vi.fn()}
        onLoadCurrentFight={vi.fn()}
        onDeleteSaved={onDeleteSaved}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Inferno' }));
    expect(onChangeScenario).toHaveBeenCalledWith(expect.objectContaining({ arena: 'inferno' }));

    fireEvent.click(screen.getByTitle('Play scenario'));
    expect(onPlayScenario).toHaveBeenCalledWith(initial);

    fireEvent.click(screen.getByTitle('Delete saved scenario'));
    expect(onDeleteSaved).toHaveBeenCalledWith('s1');
  });

  it('preserves earlier seeded Javelin replays even when the pull depends on an escape roll', () => {
    const scenario = nwJavelinPull;
    const route = { id: 'pull', name: 'Pull Javelin', waypoints: [moveAt(0, [32, 44]), moveAt(7, [23, 42])] };
    const plan = simulateRoute(scenario, route, 17);
    expect(plan.randomMovementTick).toBe(3);
    const replay = recordSolve(scenario, plan);
    expect(plan.start.playerTile).toEqual(replay.frames[0]!.state.playerPosition);
    expect(plan.start.npcs.map((n) => [n.x, n.y])).toEqual(replay.frames[0]!.state.npcs.map((n) => n.position));
    expect(plan.frames[0]?.moveNote).toBe('Shift-click run to (32, 44)');
    expect(plan.frames[7]?.moveNote).toBe('Move to (23, 42)');
    expect(
      plan.frames
        .filter((f) => f.events.some((e) => e.kind === 'attack' && e.npcLabel === 'Javelin'))
        .map((f) => f.tickOffset),
    ).toEqual([1, 6, 13]);
    for (const wait of [0, 3, 10]) {
      const engine = new SimulationEngine({
        encounter: new SolHereditEncounter(123 + wait),
        mechanics: {
          infiniteHealth: true,
          [COLOSSEUM_START_WAVE_KEY]: '10',
          [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serializeCustomScenario({
            ...scenario,
            colosseumPracticeSeed: COLOSSEUM_SOLVER_SEED,
          }),
        },
      });
      installColosseumPillarArena();
      const player = new PlayerInputDriver(engine);
      for (let i = 0; i < wait; i++) player.advance(scenario.playerTile);
      for (const frame of plan.frames) {
        const t = frame.tickOffset;
        if (t === 0) player.apply({ kind: 'walk', to: [32, 44] });
        if (t === 7) player.apply({ kind: 'walk', to: [23, 42] });
        player.advance(engine.getState().playerPosition);
        const actual = engine.getState();
        const recorded = replay.frames[t + 1]!.state;
        expect(actual.playerPosition).toEqual(recorded.playerPosition);
        expect(actual.npcs.map((n) => n.position)).toEqual(recorded.npcs.map((n) => n.position));
        const attacks = engine
          .getLastTickEvents()
          .flatMap((e) => (isCoreEvent(e, 'attack_started') ? [e.sourceId] : []));
        expect(attacks).toEqual(frame.events.filter((e) => e.kind === 'attack').map((e) => e.actorId));
        if (actual.encounter.kind === 'sol_heredit' && recorded.encounter.kind === 'sol_heredit') {
          expect(actual.encounter.visuals.heldOrbs?.map((o) => o.spotAnimId)).toEqual(
            recorded.encounter.visuals.heldOrbs?.map((o) => o.spotAnimId),
          );
        }
      }
    }
  });

  it('starts visible mobs ready, preserves Manticore staggering and delays only the scheduled adds', () => {
    const scenario: CustomScenarioConfig = {
      ...createDefaultScenario('colosseum'),
      colosseumStart: 'active',
      placements: [
        { id: 'm1', kind: 'manticore', x: 29, y: 37, manticoreMode: 'charged_ranged' },
        { id: 'm2', kind: 'manticore', x: 29, y: 31, manticoreMode: 'charged_magic' },
        { id: 'j', kind: 'javelinColossus', x: 35, y: 37 },
        { id: 's', kind: 'serpentShaman', x: 25, y: 39, spawnDelayTicks: 6 },
      ],
      reinforcements: ['minotaur'],
    };
    const plan = simulateRoute(scenario, { id: 'hold', name: 'Hold', waypoints: [] }, 67);
    expect(plan.start.npcs).toHaveLength(3);
    const attacks = (t: number) => plan.frames[t]!.events.filter((e) => e.kind === 'attack').map((e) => e.npcLabel);
    expect(attacks(0)).toEqual(['Manticore', 'Javelin']);
    expect(plan.frames[1]!.npcs.map((n) => [n.x, n.y])).toEqual([
      [29, 37],
      [29, 31],
      [35, 37],
    ]);
    expect(attacks(5)).toContain('Manticore');
    expect(plan.frames[5]?.npcs).toHaveLength(3);
    expect(plan.frames[6]?.events).toContainEqual(expect.objectContaining({ kind: 'arrival', npcLabel: 'Shaman' }));
    expect(plan.frames.find((f) => attacks(f.tickOffset).includes('Shaman'))?.tickOffset).toBe(9);
    expect(plan.frames[66]?.events).toContainEqual(expect.objectContaining({ kind: 'arrival', npcLabel: 'Minotaur' }));
  });

  it('respects authentic Colosseum T0 spawn ticks, staggered warband/Manticore attacks, pair delay, and delayed spawns', () => {
    // 1. Pre-charged dual Manticores + Javelin in LoS: NO move/attack on T0 (tick 1), walk-in on T0+1 (tick 2),
    // earliest attacks at T0+3 (tick 4), and 2nd pre-charged Manticore staggered +5 ticks to T0+8 (tick 9)!
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 36],
      placements: [
        { id: 'm1', kind: 'manticore', x: 29, y: 37, manticoreMode: 'charged_ranged' },
        { id: 'm2', kind: 'manticore', x: 29, y: 31, manticoreMode: 'charged_ranged' },
        { id: 'j1', kind: 'javelinColossus', x: 35, y: 37 },
        { id: 'delayed_s', kind: 'serpentShaman', x: 32, y: 48, spawnDelayTicks: 6 },
      ],
      countdownSeconds: 3,
    };
    const engine = new SimulationEngine({
      encounter: new SolHereditEncounter(12345),
      mechanics: {
        infiniteHealth: true,
        [COLOSSEUM_START_WAVE_KEY]: '10',
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serializeCustomScenario(scenario),
      },
    });
    installColosseumPillarArena();

    // Delayed placement (spawnDelayTicks: 6) is NOT present at tick 0; only the 3 initial mobs are.
    expect(engine.getState().npcs).toHaveLength(3);

    const log = new Map<number, string[]>();
    let positionsAtT0: [number, number][] = [];
    let positionsAtT1: [number, number][] = [];
    for (let tick = 1; tick <= 12; tick++) {
      engine.advanceTick([23, 36]);
      const anims = visualAnimationsOf(engine).map((a) => `${a.actorId}:${a.clipId}`);
      if (anims.length > 0) log.set(tick, anims);
      if (tick === 1) positionsAtT0 = engine.getState().npcs.map((n) => [n.position[0], n.position[1]]);
      if (tick === 2) positionsAtT1 = engine.getState().npcs.map((n) => [n.position[0], n.position[1]]);
    }

    // T0 (tick 1): zero movement, zero attacks.
    expect(positionsAtT0).toEqual([
      [29, 37],
      [29, 31],
      [35, 37],
    ]);
    expect(log.get(1)).toBeUndefined();
    // T0+1 (tick 2): authentic 1-tile walk-in step, zero attacks.
    expect(positionsAtT1).not.toEqual(positionsAtT0);
    expect(log.get(2)).toBeUndefined();
    expect(log.get(3)).toBeUndefined();
    // T0+3 (tick 4): Javelin attacks AND only the FIRST pre-charged Manticore throws!
    const t3 = log.get(4) ?? [];
    expect(t3.some((entry) => entry.includes('javelinColossus') && entry.endsWith(':attack'))).toBe(true);
    expect(t3.filter((entry) => entry.includes('manticore') && entry.endsWith(':throw'))).toHaveLength(1);
    // T0+8 (tick 9): Second Manticore throws exactly MANTICORE_PAIR_DELAY_TICKS (5) after first!
    const t8 = log.get(9) ?? [];
    expect(t8.filter((entry) => entry.includes('manticore') && entry.endsWith(':throw'))).toHaveLength(1);
    // Delayed shaman spawned at T0+6 (tick 7) so 4 total NPCs now live.
    expect(engine.getState().npcs).toHaveLength(4);
  });

  it('validates and simulates all 15 Fortis Colosseum hard-spawn presets with authentic tick timing', () => {
    expect(COLOSSEUM_SPAWN_PRESETS.length).toBeGreaterThanOrEqual(15);
    const seenIds = new Set<string>();

    for (const preset of COLOSSEUM_SPAWN_PRESETS) {
      expect(seenIds.has(preset.id)).toBe(false);
      seenIds.add(preset.id);

      const s = preset.scenario;
      expect(s.arena).toBe('colosseum');
      expect(isScenarioTileWalkable('colosseum', s.playerTile[0], s.playerTile[1])).toBe(true);
      for (const p of s.placements) {
        expect(isScenarioFootprintValid('colosseum', p.x, p.y, scenarioNpcSize(p.kind))).toBe(true);
      }

      // Round-trip serialization preserves waveNumber, reinforcements, manticoreFirstStyle, and spawnDelayTicks
      const roundTripped = parseCustomScenario(serializeCustomScenario(s), 'colosseum');
      expect(roundTripped).not.toBeNull();
      expect(roundTripped?.placements).toHaveLength(s.placements.length);
      expect(roundTripped?.reinforcements).toEqual(s.reinforcements);
    }

    // Verify iconic Double South (W10 Javelin + Manticore) running NW on tick 1 matches real Colosseum tick-for-tick:
    // Jav attacks T0+6 (tick 7), Warband staggered T0+9/+10/+11 (ticks 10/11/12), Far Mant charges T0+13 (tick 14)
    // and throws T0+19 (tick 20), and Minotaur + Shaman reinforcements arrive at T0+66 (tick 67).
    const dsJavMant = COLOSSEUM_SPAWN_PRESETS.find((p) => p.id === 'ds_w10_jav_mant')!;
    const dsEngine = new SimulationEngine({
      encounter: new SolHereditEncounter(12345),
      mechanics: {
        infiniteHealth: true,
        [COLOSSEUM_START_WAVE_KEY]: String(dsJavMant.scenario.waveNumber ?? 10),
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serializeCustomScenario(dsJavMant.scenario),
      },
    });
    installColosseumPillarArena();
    expect(dsEngine.getState().npcs).toHaveLength(7);

    const dsTicks = new Map<number, string[]>();
    let reinforcedAtTick: number | null = null;
    for (let tick = 1; tick <= 68; tick++) {
      dsEngine.advanceTick([23, 43]);
      const anims = visualAnimationsOf(dsEngine).map((a) => `${a.actorId}:${a.clipId}`);
      if (anims.length > 0 && tick <= 22) dsTicks.set(tick, anims);
      if (reinforcedAtTick === null && dsEngine.getState().npcs.length > 7) reinforcedAtTick = tick;
    }
    // No non-warband barrage at tick 4 (T0+3) because player reached NW pillar on T0+2!
    expect(dsTicks.get(4)).toBeUndefined();
    // Close South Javelin first hits at T0+6 (tick 7)
    expect((dsTicks.get(7) ?? []).some((a) => a.includes('javelinColossus') && a.endsWith(':attack'))).toBe(true);
    // Warband staggered T0+9 Berserker (tick 10), T0+10 Seer (tick 11), T0+11 Archer (tick 12)
    expect((dsTicks.get(10) ?? []).some((a) => a.includes('berserker') && a.endsWith(':attack'))).toBe(true);
    expect((dsTicks.get(11) ?? []).some((a) => a.includes('seer') && a.endsWith(':attack'))).toBe(true);
    expect((dsTicks.get(12) ?? []).some((a) => a.includes('archer') && a.endsWith(':attack'))).toBe(true);
    // Far South Manticore charges T0+13 (tick 14) and throws T0+19 (tick 20)
    expect((dsTicks.get(14) ?? []).some((a) => a.includes('manticore') && a.endsWith(':charge'))).toBe(true);
    expect((dsTicks.get(20) ?? []).some((a) => a.includes('manticore') && a.endsWith(':throw'))).toBe(true);
    // Authentic T0+66 reinforcements (tick 67)
    expect(reinforcedAtTick).toBe(67);
    expect(dsEngine.getState().npcs).toHaveLength(9);

    // Verify Red Flag Minotaur reinforcement preset spawns Red Flag routefinding Minotaur (12813) at T0+6 (tick 7)
    const rfPreset = COLOSSEUM_SPAWN_PRESETS.find((p) => p.id === 'rf_w10_mino_south')!;
    const rfEngine = new SimulationEngine({
      encounter: new SolHereditEncounter(12345),
      mechanics: {
        infiniteHealth: true,
        [COLOSSEUM_START_WAVE_KEY]: '10',
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serializeCustomScenario(rfPreset.scenario),
      },
    });
    installColosseumPillarArena();
    expect(rfEngine.getState().npcs).toHaveLength(2);
    for (let tick = 1; tick <= 8; tick++) rfEngine.advanceTick([23, 43]);
    expect(rfEngine.getState().npcs).toHaveLength(4);
    const mino = rfEngine.getState().npcs.find((n) => n.id.includes('minotaur'));
    expect(mino?.npcTypeId).toBe(MINOTAUR_ROUTEFIND_NPC_ID);
  });

  it('browses, filters, loads, and plays Colosseum hard-spawn presets in ScenarioSidebarPanel and ScenarioBuilderModal', {
    timeout: 15000,
  }, async () => {
    const onChange = vi.fn();
    const onOpenModal = vi.fn();
    const onPlay = vi.fn();

    render(
      <ScenarioSidebarPanel
        scenario={createDefaultScenario('colosseum')}
        activeCustomScenario={false}
        savedScenarios={[]}
        canLoadCurrentFight={false}
        onChangeScenario={onChange}
        onOpenModal={onOpenModal}
        onPlayScenario={onPlay}
        onExitCustomScenario={vi.fn()}
        onLoadCurrentFight={vi.fn()}
        onDeleteSaved={vi.fn()}
      />,
    );

    expect(screen.getByText(/Colosseum Hard Spawns/)).toBeTruthy();
    // Filter to Red Flag category -> shows Red Flag Minotaur + South Stack preset
    fireEvent.click(screen.getByRole('button', { name: 'Red Flag' }));
    expect(screen.getByText('Red Flag Mino + S Stack')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Play Red Flag Minotaur + South Stack'));
    expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({ redFlag: true }));

    cleanup();

    // Modal: switch to Hard Presets tab, load a preset, switch back to Inspector, adjust spawn delay & T+66 select
    const latest: { value: CustomScenarioConfig } = { value: createDefaultScenario('colosseum') };
    function ModalPresetHarness() {
      const [s, setS] = useState(latest.value);
      return (
        <ScenarioBuilderModal
          open
          scenario={s}
          onChange={(next) => {
            latest.value = next;
            setS(next);
          }}
          onClose={vi.fn()}
          onPlay={onPlay}
          onSaveScenario={vi.fn()}
          canLoadCurrentFight={false}
          onLoadCurrentFight={vi.fn()}
          onNotify={vi.fn()}
        />
      );
    }

    render(<ModalPresetHarness />);
    expect(screen.getByRole('combobox', { name: 'Colosseum NPC start' })).toHaveDisplayValue('Auto (fresh wave)');
    fireEvent.click(screen.getByRole('tab', { name: /Presets/ }));
    fireEvent.click(screen.getByText('DS: Jav + Mant (W10)'));
    expect(latest.value.placements).toHaveLength(7);
    expect(latest.value.reinforcements).toEqual(['minotaur', 'serpentShaman']);

    fireEvent.click(screen.getByRole('tab', { name: 'Solver' }));
    expect(screen.getByText('Wave Auto-Solver')).toBeTruthy();
    expect(await screen.findByText(/Tick-by-Tick Plan/, {}, { timeout: 10000 })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /solsurvivor/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Least effort/ }));
    expect(screen.getByRole('button', { name: /Least effort/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Least effort/ }).className).toContain('rl-solver-plan-btn--active');
    expect(screen.getByRole('button', { name: /Best solve/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /Best solve/ }).className).not.toContain('rl-solver-plan-btn--active');
    expect(screen.getByRole('slider', { name: 'Plan tick' })).toHaveAttribute('aria-valuetext', 'Start');
    fireEvent.click(screen.getByRole('button', { name: 'Next plan tick' }));
    expect(screen.getByRole('slider', { name: 'Plan tick' })).toHaveAttribute('aria-valuetext', 'T+0');
    fireEvent.click(screen.getByRole('button', { name: 'Next plan tick' }));
    expect(screen.getByRole('button', { name: 'Try move at T+1' })).toBeTruthy();
    expect(latest.value.placements).toHaveLength(7);

    // Switch back to Inspector, select Javelin, set custom spawn delay +6 ticks, change T+66 reinforcements to Off
    fireEvent.click(screen.getByRole('tab', { name: 'Inspector' }));
    fireEvent.click(screen.getAllByTitle('Select Javelin Colossus')[0]!);
    fireEvent.click(screen.getByTitle('Spawn at T0+6 ticks'));
    expect(latest.value.placements.some((p) => p.spawnDelayTicks === 6)).toBe(true);

    const reinfSelect = screen.getByLabelText('Colosseum T+66 reinforcements');
    fireEvent.change(reinfSelect, { target: { value: 'none' } });
    expect(latest.value.reinforcements).toBeUndefined();
  });

  it('applies live Colosseum modifier edits mid-fight without restarting (Waves/Custom Scenario AND Sol Heredit)', () => {
    // 1. Custom Colosseum wave with a Minotaur + Manticore: live edit Frailty, Solarflare, Bees!, Red Flag, Relentless, Doom
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 43],
      placements: [
        { id: 'mn1', kind: 'minotaur', x: 30, y: 36 },
        { id: 'm1', kind: 'manticore', x: 27, y: 43, manticoreMode: 'uncharged' },
      ],
      modifiers: { blasphemy: 2 },
      countdownSeconds: 3,
    };
    const serialized = serializeCustomScenario(scenario);
    expect(parseCustomScenario(serialized, 'colosseum')?.modifiers).toEqual({ blasphemy: 2 });

    const waveEngine = new SimulationEngine({
      encounter: new SolHereditEncounter(777),
      mechanics: {
        infiniteHealth: true,
        [COLOSSEUM_START_WAVE_KEY]: '10',
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serialized,
      },
    });
    installColosseumPillarArena();

    // Starts with blasphemy: 2 from custom scenario config and normal Minotaur 12812
    const initSnap = waveEngine.getEncounterSnapshot();
    expect(isSolHereditSnapshot(initSnap) && initSnap.state.modifiers).toEqual({ blasphemy: 2 });
    expect(waveEngine.getState().maxHP).toBe(99);
    expect(waveEngine.getState().npcs.find((n) => n.id.includes('minotaur'))?.npcTypeId).toBe(MINOTAUR_NPC_ID);

    // Queue live modifier edit mid-fight (Frailty III, Solarflare III, Bees! II, Red Flag, Relentless III, Doom III)
    expect(
      waveEngine.queueEncounterCommand({
        encounter: 'sol_heredit',
        type: 'set-live-modifiers',
        modifiers: { frailty: 3, solarflare: 3, bees: 2, redFlag: 1, relentless: 3, doom: 3 },
      }),
    ).toBe(true);
    waveEngine.advanceTick([23, 43]);

    const afterWaveEdit = waveEngine.getState();
    expect(afterWaveEdit.maxHP).toBe(60); // Frailty III: 99 - floor(99 * 0.4) = 60
    const worldNpcs = (Reflect.get(waveEngine, 'worldState') as { getNpcs(): readonly NpcActor[] }).getNpcs();
    expect(worldNpcs.filter(solarflareDefinition.isActor)).toHaveLength(4);
    expect(worldNpcs.filter(beesDefinition.isActor)).toHaveLength(2);
    expect(afterWaveEdit.npcs.find((n) => n.id.includes('minotaur'))?.npcTypeId).toBe(MINOTAUR_ROUTEFIND_NPC_ID);
    const mant = worldNpcs.find(manticoreDefinition.isActor);
    expect(mant?.state.relentless).toBe(3);

    // Raise Bees to III (2 -> 3 swarms), then turn everything OFF live -> despawns orbs/bees, restores maxHp & Minotaur 12812
    waveEngine.executeEncounterCommand({
      encounter: 'sol_heredit',
      type: 'set-live-modifiers',
      modifiers: { bees: 3 },
    });
    expect(
      (Reflect.get(waveEngine, 'worldState') as { getNpcs(): readonly NpcActor[] })
        .getNpcs()
        .filter(beesDefinition.isActor),
    ).toHaveLength(3);

    waveEngine.executeEncounterCommand({
      encounter: 'sol_heredit',
      type: 'set-live-modifiers',
      modifiers: {},
    });
    expect(waveEngine.getState().maxHP).toBe(99);
    expect(waveEngine.getState().npcs.find((n) => n.id.includes('minotaur'))?.npcTypeId).toBe(MINOTAUR_NPC_ID);
    const clearedNpcs = (Reflect.get(waveEngine, 'worldState') as { getNpcs(): readonly NpcActor[] }).getNpcs();
    expect(clearedNpcs.filter(solarflareDefinition.isActor)).toHaveLength(0);
    expect(clearedNpcs.filter(beesDefinition.isActor)).toHaveLength(0);

    // 2. Direct Sol Heredit (Wave 12): live edit Frailty II, Solarflare II, Bees! II, Quartet, Relentless II -> Clear All
    const solEngine = new SimulationEngine({
      encounter: new SolHereditEncounter(888, {}),
      mechanics: { infiniteHealth: true, [COLOSSEUM_START_WAVE_KEY]: '12' },
    });
    solEngine.advanceTick(solEngine.getState().playerPosition);
    expect(solEngine.getState().maxHP).toBe(99);

    solEngine.executeEncounterCommand({
      encounter: 'sol_heredit',
      type: 'set-live-modifiers',
      modifiers: { frailty: 2, solarflare: 2, bees: 2, quartet: 1, relentless: 2 },
    });
    expect(solEngine.getState().maxHP).toBe(80);
    const solNpcs = (Reflect.get(solEngine, 'worldState') as { getNpcs(): readonly NpcActor[] }).getNpcs();
    expect(solNpcs.filter(solarflareDefinition.isActor)).toHaveLength(4);
    expect(solNpcs.filter(beesDefinition.isActor)).toHaveLength(2);
    expect(solNpcs.filter(warbanderDefinition.isActor)).toHaveLength(1);

    solEngine.executeEncounterCommand({
      encounter: 'sol_heredit',
      type: 'set-live-modifiers',
      modifiers: {},
    });
    expect(solEngine.getState().maxHP).toBe(99);
    const solCleared = (Reflect.get(solEngine, 'worldState') as { getNpcs(): readonly NpcActor[] }).getNpcs();
    expect(solCleared.filter(solarflareDefinition.isActor)).toHaveLength(0);
    expect(solCleared.filter(beesDefinition.isActor)).toHaveLength(0);
    expect(solCleared.filter(warbanderDefinition.isActor)).toHaveLength(0);

    // 3. LiveColosseumModifiersCard UI interactions (tier toggle, Doom reset, Clear)
    const onChange = vi.fn();
    const onResetDoom = vi.fn();
    render(
      <LiveColosseumModifiersCard
        mode="live"
        modifiers={{ doom: 2, frailty: 1 }}
        doomStacks={4}
        onChange={onChange}
        onResetDoom={onResetDoom}
      />,
    );
    expect(screen.getByText('4 / 10')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(onResetDoom).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Solarflare III' }));
    expect(onChange).toHaveBeenCalledWith({ doom: 2, frailty: 1, solarflare: 3 });

    fireEvent.click(screen.getByTitle('Turn off all modifiers'));
    expect(onChange).toHaveBeenCalledWith({});
  });

  it('auto-solves Colosseum Ranger + Lion Double South and East Stacks cleanly without leaking global arena config', () => {
    const beforeArena = getArenaConfig();
    const beforeFallback = getArenaAllowUnboundedFallback();

    // 1. Double South Mant(29,31, uncharged_ranged) + Jav(32,27):
    // Solver discovers north rotation safespots both (0 hits), AND keeps NW A-Tile (23,43) with exact 0-clash off-tick!
    const cleanReport = solveColosseumScenario({
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 36],
      placements: [
        { id: 'm1', kind: 'manticore', x: 29, y: 31, manticoreMode: 'uncharged_ranged' },
        { id: 'j1', kind: 'javelinColossus', x: 32, y: 27 },
      ],
      countdownSeconds: 3,
    });
    expect(cleanReport.solutions.length).toBeGreaterThanOrEqual(2);
    expect(cleanReport.solutions[0]?.clashCount).toBe(0);
    expect(cleanReport.solutions[0]?.verdict).toBe('safespotted');
    const nwAPlan = cleanReport.solutions.find((p) => p.id === 'nw_a');
    expect(nwAPlan).toBeDefined();
    expect(nwAPlan?.verdict).toBe('clean_offtick');
    expect(nwAPlan?.clashCount).toBe(0);
    // Verifies exact prayer schedule on NW A-Tile: Jav Range T+9/T+14/T+19, Mant Range/Mage/Melee T+16/T+17/T+18
    expect(nwAPlan?.timeline.find((r) => r.tickOffset === 9)?.recommendedPrayer).toBe('range');
    expect(nwAPlan?.timeline.find((r) => r.tickOffset === 16)?.recommendedPrayer).toBe('range');
    expect(nwAPlan?.timeline.find((r) => r.tickOffset === 17)?.recommendedPrayer).toBe('magic');
    expect(nwAPlan?.timeline.find((r) => r.tickOffset === 18)?.recommendedPrayer).toBe('melee');
    expect(nwAPlan?.timeline.find((r) => r.tickOffset === 19)?.recommendedPrayer).toBe('range');

    // 2. Double South Jav(29,31) + Mant(32,27) (clashes on NW A-tile T+21) -> finds a 0-clash alternative!
    const clashPreset = COLOSSEUM_SPAWN_PRESETS.find((p) => p.id === 'ds_w10_jav_mant')!;
    const clashReport = solveColosseumScenario(clashPreset.scenario);
    expect(clashReport.solutions[0]?.clashCount).toBe(0);
    expect(clashReport.solutions.some((p) => p.id === 'nw_a' && p.clashCount > 0)).toBe(true);

    // 3. Global arena config was restored identically
    expect(getArenaConfig()).toEqual(beforeArena);
    expect(getArenaAllowUnboundedFallback()).toBe(beforeFallback);
  });

  it('lets the user select Least effort even when Best solve and Least effort share the same route', async () => {
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [23, 43],
      placements: [{ id: 'j1', kind: 'javelinColossus', x: 29, y: 31 }],
      countdownSeconds: 3,
    };
    render(
      <ScenarioBuilderModal
        open
        initialTab="solver"
        scenario={scenario}
        onChange={vi.fn()}
        onClose={vi.fn()}
        onPlay={vi.fn()}
        onSaveScenario={vi.fn()}
        canLoadCurrentFight={false}
        onLoadCurrentFight={vi.fn()}
        onNotify={vi.fn()}
      />,
    );

    const easyBtn = await screen.findByRole('button', { name: /Least effort · Same route/ }, { timeout: 10000 });
    const bestBtn = screen.getByRole('button', { name: /Best solve/ });
    expect(bestBtn).toHaveAttribute('aria-pressed', 'true');
    expect(bestBtn.className).toContain('rl-solver-plan-btn--active');
    expect(easyBtn).toHaveAttribute('aria-pressed', 'false');
    expect(easyBtn.className).not.toContain('rl-solver-plan-btn--active');

    // Stepping forward and toggling to Least effort on the same route preserves the scrubbed tick and moves selection.
    fireEvent.click(screen.getByRole('button', { name: 'Next plan tick' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next plan tick' }));
    expect(screen.getByRole('button', { name: 'Try move at T+1' })).toBeTruthy();
    fireEvent.click(easyBtn);
    expect(easyBtn).toHaveAttribute('aria-pressed', 'true');
    expect(easyBtn.className).toContain('rl-solver-plan-btn--active');
    expect(bestBtn).toHaveAttribute('aria-pressed', 'false');
    expect(bestBtn.className).not.toContain('rl-solver-plan-btn--active');
    expect(screen.getByRole('button', { name: 'Try move at T+1' })).toBeTruthy();

    // Selecting another route in Compare routes clears both cards, and clicking Least effort highlights Least effort again.
    const compare = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Compare routes' });
    expect(compare.options.length).toBeGreaterThan(1);
    fireEvent.change(compare, { target: { value: '1' } });
    expect(bestBtn).toHaveAttribute('aria-pressed', 'false');
    expect(easyBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Try move at T+0' })).toBeTruthy();

    fireEvent.click(easyBtn);
    expect(easyBtn).toHaveAttribute('aria-pressed', 'true');
    expect(easyBtn.className).toContain('rl-solver-plan-btn--active');
    expect(bestBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(bestBtn);
    expect(bestBtn).toHaveAttribute('aria-pressed', 'true');
    expect(bestBtn.className).toContain('rl-solver-plan-btn--active');
    expect(easyBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('despawnNpc and killNpc remove Colosseum wave mobs and complete the wave cleanly', () => {
    const engine = new SimulationEngine({
      encounter: new SolHereditEncounter(42),
      mechanics: {
        infiniteHealth: true,
        [COLOSSEUM_START_WAVE_KEY]: '10',
        [COLOSSEUM_CUSTOM_SCENARIO_KEY]: serializeCustomScenario({
          version: 1,
          arena: 'colosseum',
          playerTile: [23, 43],
          placements: [
            { id: 'j1', kind: 'javelinColossus', x: 27, y: 41 },
            { id: 'm1', kind: 'manticore', x: 30, y: 41 },
          ],
          countdownSeconds: 3,
        }),
      },
    });
    const npcs = engine.getState().npcs;
    expect(npcs).toHaveLength(2);
    const jav = npcs.find((n) => n.archetypeId === 'colosseum_javelin_colossus');
    const mant = npcs.find((n) => n.archetypeId === 'colosseum_manticore');
    expect(jav).toBeDefined();
    expect(mant).toBeDefined();

    // Despawn removes Javelin immediately with zero delay.
    engine.applyAction({ type: 'despawnNpc', targetId: jav!.id });
    expect(engine.getState().npcs.map((n) => n.id)).toEqual([mant!.id]);

    // Instant kill drops Manticore to 0 HP; advancing past its removal delay clears the wave.
    engine.applyAction({ type: 'killNpc', targetId: mant!.id });
    expect(engine.getState().npcs.find((n) => n.id === mant!.id)?.alive).toBe(false);
    for (let i = 0; i < 6; i++) engine.advanceTick([23, 43]);
    expect(engine.getState().npcs).toHaveLength(0);
    const snap = engine.getState().encounter;
    expect(snap.kind === 'sol_heredit' && snap.state.run?.stage).toBe('intermission');
  });
});
