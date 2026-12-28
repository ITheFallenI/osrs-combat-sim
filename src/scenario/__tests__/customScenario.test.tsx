// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScenarioBuilderModal } from '../../components/ScenarioBuilder/ScenarioBuilderModal';
import { ScenarioSidebarPanel } from '../../components/ScenarioBuilder/ScenarioSidebarPanel';
import { SimulationEngine } from '../../core/SimulationEngine';
import { InfernoEncounter } from '../../encounters/inferno/InfernoEncounter';
import { encounterCountsDownFightStart, encounterOffersCountdownMovement } from '../../encounters/modules';
import { COLOSSEUM_START_WAVE_KEY } from '../../encounters/solHeredit/controls';
import { SolHereditEncounter } from '../../encounters/solHeredit/SolHereditEncounter';
import { manticoreDefinition, manticoreHeldOrbs } from '../../npcs/colosseum/manticore';
import {
  COLOSSEUM_CUSTOM_SCENARIO_KEY,
  type CustomScenarioConfig,
  createDefaultScenario,
  hasScenarioLineOfSight,
  hasScenarioLineOfSightToNpc,
  INFERNO_CUSTOM_SCENARIO_KEY,
  parseCustomScenario,
  serializeCustomScenario,
  snapshotScenarioFromSimulation,
} from '../customScenario';

afterEach(cleanup);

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

  it('spawns exact Colosseum scenario NPCs at tick 0 with pre-charged 3-orb Manticore and custom player tile', () => {
    const scenario: CustomScenarioConfig = {
      version: 1,
      arena: 'colosseum',
      playerTile: [25, 25],
      placements: [
        { id: 'm1', kind: 'manticore', x: 24, y: 29, manticoreMode: 'charged_ranged' },
        { id: 'j1', kind: 'javelinColossus', x: 24, y: 32 },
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
    expect(actors[0]!.position).toEqual([24, 29]);
    expect(actors[1]!.position).toEqual([24, 32]);
    expect(actors[2]!.position).toEqual([28, 25]);

    // Pre-charged Manticore immediately holds all 3 orbs at tick 0 (visible during 3s countdown!)
    const manticore = actors[0]!;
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

    // Select the placed Manticore from the Placed Mobs list
    fireEvent.click(screen.getByTitle('Select Manticore (Uncharged)'));
    expect(screen.getByText(/Selected: Mant \(30, 30\)/)).toBeTruthy();

    // Nudge East (+1 X)
    fireEvent.click(screen.getByRole('button', { name: 'Nudge east' }));
    expect(latest.value.placements[0]).toMatchObject({ x: 31, y: 30 });

    // Cycle Manticore orbs (uncharged -> charged_ranged -> charged_magic)
    fireEvent.click(screen.getByRole('button', { name: 'Cycle Orbs' }));
    expect(latest.value.placements[0]?.manticoreMode).toBe('charged_ranged');
    fireEvent.click(screen.getByRole('button', { name: 'Cycle Orbs' }));
    expect(latest.value.placements[0]?.manticoreMode).toBe('charged_magic');

    // Duplicate the Manticore
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(latest.value.placements).toHaveLength(2);

    // Undo duplicate -> back to 1 placement; Redo -> back to 2 placements
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    expect(latest.value.placements).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Redo/ }));
    expect(latest.value.placements).toHaveLength(2);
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
    expect(captured.playerTile).toEqual([25, 25]);
    expect(captured.placements).toHaveLength(11);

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
});
