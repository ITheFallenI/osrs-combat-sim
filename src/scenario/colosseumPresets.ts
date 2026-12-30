import { COLOSSEUM_WAVE_START_TILE } from '../encounters/colosseum/waves/spawnLayout';
import type { ColosseumWaveSpecies } from '../encounters/colosseum/waves/waveTable';
import type { CustomScenarioConfig, ScenarioPlacement } from './customScenario';

export type ColosseumPresetCategory = 'double_south' | 'hard_waves' | 'pillar_stacks' | 'reinforcements';
export type ColosseumPresetDifficulty = 'Medium' | 'Hard' | 'Very Hard' | 'Extreme';

export interface ColosseumSpawnPreset {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly category: ColosseumPresetCategory;
  readonly difficulty: ColosseumPresetDifficulty;
  readonly wave: number;
  readonly summary: string;
  readonly tip: string;
  readonly scenario: CustomScenarioConfig;
}

export const COLOSSEUM_PRESET_CATEGORIES: readonly {
  readonly id: 'all' | ColosseumPresetCategory;
  readonly label: string;
}[] = [
  { id: 'all', label: 'All' },
  { id: 'double_south', label: 'Double S' },
  { id: 'hard_waves', label: 'W6–11' },
  { id: 'pillar_stacks', label: 'Stacks' },
  { id: 'reinforcements', label: 'Red Flag' },
];

/**
 * Standard Fremennik Warband trio centered at (33, 35) inside `WARBAND_BERSERKER_BOX`
 * (berserker N at (33, 36), archer W at (32, 35), seer E at (34, 35)).
 */
function warbandTrio(prefix: string, bx = 33, by = 36): readonly ScenarioPlacement[] {
  return [
    { id: `${prefix}_fb`, kind: 'fremennikBerserker', x: bx, y: by },
    { id: `${prefix}_fa`, kind: 'fremennikArcher', x: bx - 1, y: by - 1 },
    { id: `${prefix}_fs`, kind: 'fremennikSeer', x: bx + 1, y: by - 1 },
  ];
}

function fullWaveScenario(input: {
  readonly waveNumber: number;
  readonly placements: readonly ScenarioPlacement[];
  readonly reinforcements?: readonly ColosseumWaveSpecies[];
  readonly redFlag?: boolean;
  readonly playerTile?: readonly [number, number];
  readonly manticoreFirstStyle?: 'ranged' | 'magic' | 'random';
}): CustomScenarioConfig {
  return {
    version: 1,
    arena: 'colosseum',
    playerTile: input.playerTile ?? [COLOSSEUM_WAVE_START_TILE[0], COLOSSEUM_WAVE_START_TILE[1]],
    placements: input.placements,
    waveNumber: input.waveNumber,
    ...(input.reinforcements && input.reinforcements.length > 0 ? { reinforcements: input.reinforcements } : {}),
    manticoreFirstStyle: input.manticoreFirstStyle ?? 'random',
    redFlag: Boolean(input.redFlag),
    countdownSeconds: 3,
  };
}

/**
 * Curated Fortis Colosseum hard-spawn practice presets using official `COLOSSEUM_SPAWN_POINTS`,
 * authentic Warband trios, uncharged Manticores (spot -> +4 charge -> +6 throw + 5-tick pair delay),
 * and authentic `T0 + 66` gate reinforcements.
 *
 * Official spawn-point coordinates referenced below:
 *   Close South (29, 31) -> wraps to NW A-tile (23, 43) at T0+6
 *   Far South   (32, 27) -> wraps behind Close South to A-tile at T0+9
 *   Close East  (29, 37) -> 3x3 stacks behind NW pillar at (27, 40); 1x1 Shaman wraps south to (23, 40) at T0+7
 *   Mid-East    (35, 37) / East (40, 35) / Mid-South (35, 31) -> stack east behind NW pillar
 *   North       (33, 42) -> stacks east at (27, 43) and covers rotating north of NW pillar
 */
export const COLOSSEUM_SPAWN_PRESETS: readonly ColosseumSpawnPreset[] = [
  // ── Double South Spawns ──────────────────────────────────────────────────
  {
    id: 'ds_w10_jav_mant',
    name: 'Double South: Javelin + Manticore',
    shortName: 'DS: Jav + Mant (W10)',
    category: 'double_south',
    difficulty: 'Hard',
    wave: 10,
    summary: 'Jav (29,31) + Mant (32,27) South · Mant + Jav East · Warband · T+66 Mino+Sham',
    tip: 'Run NW on tick 1. Close Jav attacks T+6/+11/+16/+21; Far Mant charges T+13 and throws T+19/+20/+21 (clashes on +21 unless you A/B off-tick or rotate).',
    scenario: fullWaveScenario({
      waveNumber: 10,
      reinforcements: ['minotaur', 'serpentShaman'],
      placements: [
        ...warbandTrio('ds1'),
        { id: 'ds1_j1', kind: 'javelinColossus', x: 29, y: 31 },
        { id: 'ds1_m1', kind: 'manticore', x: 32, y: 27, manticoreMode: 'uncharged' },
        { id: 'ds1_m2', kind: 'manticore', x: 40, y: 35, manticoreMode: 'uncharged' },
        { id: 'ds1_j2', kind: 'javelinColossus', x: 35, y: 31 },
      ],
    }),
  },
  {
    id: 'ds_w10_mant_jav',
    name: 'Double South: Manticore + Javelin',
    shortName: 'DS: Mant + Jav (W10)',
    category: 'double_south',
    difficulty: 'Hard',
    wave: 10,
    summary: 'Mant (29,31) + Jav (32,27) South · Mant + Jav East · Warband · T+66 Mino+Sham',
    tip: 'Front Mant charges T+10 and throws T+16/+17/+18 right into Far Jav at T+9/+14/+19 (clean 4-tick flick cycle into Range).',
    scenario: fullWaveScenario({
      waveNumber: 10,
      reinforcements: ['minotaur', 'serpentShaman'],
      placements: [
        ...warbandTrio('ds2'),
        { id: 'ds2_m1', kind: 'manticore', x: 29, y: 31, manticoreMode: 'uncharged' },
        { id: 'ds2_j1', kind: 'javelinColossus', x: 32, y: 27 },
        { id: 'ds2_m2', kind: 'manticore', x: 40, y: 35, manticoreMode: 'uncharged' },
        { id: 'ds2_j2', kind: 'javelinColossus', x: 35, y: 31 },
      ],
    }),
  },
  {
    id: 'ds_w11_mant_shock',
    name: 'Double South: Manticore + Shockwave',
    shortName: 'DS: Mant + Shock (W11)',
    category: 'double_south',
    difficulty: 'Very Hard',
    wave: 11,
    summary: 'Mant (29,31) + Shock (32,27) South · Mant + Jav East · Warband · T+66 Mino+Sham',
    tip: 'Front Mant throws T+16/+17/+18 while Far Shockwave casts Magic on T+9/+14/+19. Switch to Mage after the Melee orb or A/B tile to off-tick.',
    scenario: fullWaveScenario({
      waveNumber: 11,
      reinforcements: ['minotaur', 'serpentShaman'],
      placements: [
        ...warbandTrio('ds3'),
        { id: 'ds3_m1', kind: 'manticore', x: 29, y: 31, manticoreMode: 'uncharged' },
        { id: 'ds3_w1', kind: 'shockwaveColossus', x: 32, y: 27 },
        { id: 'ds3_m2', kind: 'manticore', x: 35, y: 37, manticoreMode: 'uncharged' },
        { id: 'ds3_j1', kind: 'javelinColossus', x: 40, y: 35 },
      ],
    }),
  },
  {
    id: 'ds_w11_double_mant',
    name: 'Double South: Dual Manticore',
    shortName: 'DS: 2× Manticore (W11)',
    category: 'double_south',
    difficulty: 'Extreme',
    wave: 11,
    summary: '2× Mant (29,31 + 32,27) South · Jav East · Shock North · Warband · T+66 Mino+Sham',
    tip: 'Front Mant throws T+16/+17/+18 straight into Back Mant at T+19/+20/+21 (6 consecutive orb ticks). North Shockwave punishes blind north rotations.',
    scenario: fullWaveScenario({
      waveNumber: 11,
      reinforcements: ['minotaur', 'serpentShaman'],
      placements: [
        ...warbandTrio('ds4'),
        { id: 'ds4_m1', kind: 'manticore', x: 29, y: 31, manticoreMode: 'uncharged' },
        { id: 'ds4_m2', kind: 'manticore', x: 32, y: 27, manticoreMode: 'uncharged' },
        { id: 'ds4_j1', kind: 'javelinColossus', x: 35, y: 37 },
        { id: 'ds4_w1', kind: 'shockwaveColossus', x: 33, y: 42 },
      ],
    }),
  },
  {
    id: 'ds_w8_jav_shock',
    name: 'Double South: Javelin + Shockwave',
    shortName: 'DS: Jav + Shock (W8)',
    category: 'double_south',
    difficulty: 'Medium',
    wave: 8,
    summary: 'Jav (29,31) + Shock (32,27) South · Mant + Jav East · Warband · T+66 Minotaur',
    tip: 'Clean natural 3-tick Range/Mage off-tick (Jav T+6/+11/+16, Shock T+9/+14/+19). Ideal warm-up for juggling Double South while clearing Warband.',
    scenario: fullWaveScenario({
      waveNumber: 8,
      reinforcements: ['minotaur'],
      placements: [
        ...warbandTrio('ds5'),
        { id: 'ds5_j1', kind: 'javelinColossus', x: 29, y: 31 },
        { id: 'ds5_w1', kind: 'shockwaveColossus', x: 32, y: 27 },
        { id: 'ds5_m1', kind: 'manticore', x: 40, y: 35, manticoreMode: 'uncharged' },
        { id: 'ds5_j2', kind: 'javelinColossus', x: 35, y: 31 },
      ],
    }),
  },
  {
    id: 'ds_w6_sham_mant',
    name: 'Double South: Shaman + Manticore',
    shortName: 'DS: Sham + Mant (W6)',
    category: 'double_south',
    difficulty: 'Medium',
    wave: 6,
    summary: 'Shaman (29,31) + Mant (32,27) South · 2× Jav East · Warband · T+66 Jag+Sham',
    tip: 'Early-wave killer: 1×1 Shaman casts Magic at T+3/+8/+13/+18 while Manticore walks behind it to charge T+16 and throw T+22.',
    scenario: fullWaveScenario({
      waveNumber: 6,
      reinforcements: ['jaguarWarrior', 'serpentShaman'],
      placements: [
        ...warbandTrio('ds6'),
        { id: 'ds6_s1', kind: 'serpentShaman', x: 29, y: 31 },
        { id: 'ds6_m1', kind: 'manticore', x: 32, y: 27, manticoreMode: 'uncharged' },
        { id: 'ds6_j1', kind: 'javelinColossus', x: 35, y: 37 },
        { id: 'ds6_j2', kind: 'javelinColossus', x: 35, y: 31 },
      ],
    }),
  },

  // ── Nightmare Waves (Triple South / Wave 10–11 Max Pressure / Dynamic Duo) ─
  {
    id: 'ts_w6_sham_jav_mant',
    name: 'Triple South: Shaman + Jav + Manticore',
    shortName: 'Triple South (W6)',
    category: 'hard_waves',
    difficulty: 'Extreme',
    wave: 6,
    summary: 'Shaman (29,37) wraps S + Jav (29,31) + Mant (32,27) · Jav East · Warband · T+66 Jag+Sham',
    tip: '1×1 Shaman at (29,37) wraps under NW pillar at T+7 (1 tick after Jav at T+6), with Manticore right behind at T+19 — kill Shaman fast or rotate!',
    scenario: fullWaveScenario({
      waveNumber: 6,
      reinforcements: ['jaguarWarrior', 'serpentShaman'],
      placements: [
        ...warbandTrio('hw1'),
        { id: 'hw1_s1', kind: 'serpentShaman', x: 29, y: 37 },
        { id: 'hw1_j1', kind: 'javelinColossus', x: 29, y: 31 },
        { id: 'hw1_m1', kind: 'manticore', x: 32, y: 27, manticoreMode: 'uncharged' },
        { id: 'hw1_j2', kind: 'javelinColossus', x: 40, y: 35 },
      ],
    }),
  },
  {
    id: 'w11_max_pressure',
    name: 'Wave 11: Double South + North Shockwave',
    shortName: 'W11 Max Pressure',
    category: 'hard_waves',
    difficulty: 'Extreme',
    wave: 11,
    summary: 'Jav (29,31) + Mant (32,27) S · Close Mant (29,37) E · Shock (33,42) N · T+66 Mino+Sham',
    tip: 'Classic Wave 11 pinch: Double South hits A-tile while Close East Manticore pins (27,40) and North Shockwave guards the north rotation.',
    scenario: fullWaveScenario({
      waveNumber: 11,
      reinforcements: ['minotaur', 'serpentShaman'],
      placements: [
        ...warbandTrio('hw2'),
        { id: 'hw2_j1', kind: 'javelinColossus', x: 29, y: 31 },
        { id: 'hw2_m1', kind: 'manticore', x: 32, y: 27, manticoreMode: 'uncharged' },
        { id: 'hw2_m2', kind: 'manticore', x: 29, y: 37, manticoreMode: 'uncharged' },
        { id: 'hw2_w1', kind: 'shockwaveColossus', x: 33, y: 42 },
      ],
    }),
  },
  {
    id: 'w11_duo_double_south',
    name: 'Wave 11: Dynamic Duo Double South',
    shortName: 'W11 Dynamic Duo DS',
    category: 'hard_waves',
    difficulty: 'Extreme',
    wave: 11,
    summary: 'Mant (29,31) + 2× Shockwave (32,27 + 32,24) S · Mant + Jav E · Warband · T+66 Mino+Sham',
    tip: 'Dynamic Duo pairs a second Shockwave south of (32,27): Duo casts T+8, main Shock T+9, and Front Manticore throws T+16 — rotate or B-tile destack!',
    scenario: fullWaveScenario({
      waveNumber: 11,
      reinforcements: ['minotaur', 'serpentShaman'],
      placements: [
        ...warbandTrio('hw3'),
        { id: 'hw3_m1', kind: 'manticore', x: 29, y: 31, manticoreMode: 'uncharged' },
        { id: 'hw3_w1', kind: 'shockwaveColossus', x: 32, y: 27 },
        { id: 'hw3_w2', kind: 'shockwaveColossus', x: 32, y: 24 },
        { id: 'hw3_m2', kind: 'manticore', x: 35, y: 37, manticoreMode: 'uncharged' },
        { id: 'hw3_j1', kind: 'javelinColossus', x: 40, y: 35 },
      ],
    }),
  },
  {
    id: 'w10_double_jav_dual_mant',
    name: 'Wave 10: 2× Jav South + 2× Mant East',
    shortName: 'W10 2×Jav S + 2×Mant E',
    category: 'hard_waves',
    difficulty: 'Hard',
    wave: 10,
    summary: '2× Jav (29,31 + 32,27) South · 2× Mant (35,37 + 35,31) East · Warband · T+66 Mino+Sham',
    tip: 'Pray Range against both South Javelins (T+6 & T+9) while clearing Warband, then step out to solve the stacked Dual Manticores east of NW pillar.',
    scenario: fullWaveScenario({
      waveNumber: 10,
      reinforcements: ['minotaur', 'serpentShaman'],
      placements: [
        ...warbandTrio('hw4'),
        { id: 'hw4_j1', kind: 'javelinColossus', x: 29, y: 31 },
        { id: 'hw4_j2', kind: 'javelinColossus', x: 32, y: 27 },
        { id: 'hw4_m1', kind: 'manticore', x: 35, y: 37, manticoreMode: 'uncharged' },
        { id: 'hw4_m2', kind: 'manticore', x: 35, y: 31, manticoreMode: 'uncharged' },
      ],
    }),
  },

  // ── Pillar Stacks & Off-Tick Drills (Instant Solve at NW Pillar, No Warband)
  {
    id: 'stack_nw_mino_pull',
    name: 'NW Pillar: Pull the Minotaur',
    shortName: 'Pull the Minotaur',
    category: 'pillar_stacks',
    difficulty: 'Hard',
    wave: 11,
    summary: 'NW west face (23,42) - Minotaur over a Manticore, Shockwave and two Javelins',
    tip: 'Step out past the north corner and draw the Minotaur west. Return behind the pillar before the stack follows.',
    // User-supplied grid, brave-2026-12-29 (4).png. Positions are relative to the NW pillar.
    scenario: fullWaveScenario({
      waveNumber: 11,
      playerTile: [23, 42],
      placements: [
        { id: 'pull_mino', kind: 'minotaur', x: 30, y: 45 },
        { id: 'pull_shock', kind: 'shockwaveColossus', x: 27, y: 43 },
        { id: 'pull_jav1', kind: 'javelinColossus', x: 27, y: 40 },
        { id: 'pull_mant', kind: 'manticore', x: 30, y: 42, manticoreMode: 'uncharged' },
        { id: 'pull_jav2', kind: 'javelinColossus', x: 33, y: 43 },
      ],
    }),
  },
  {
    id: 'stack_nw_mant_jav',
    name: 'NW Pillar Stack: Manticore + Javelin',
    shortName: 'Stack: Mant + Jav',
    category: 'pillar_stacks',
    difficulty: 'Medium',
    wave: 10,
    summary: 'Start on A-tile (23,43) · Mant (27,43) + Jav (27,40) safespotted East · No Warband',
    tip: 'Pure stack-solve drill: both mobs sit safespotted behind NW pillar. Step north to (24,44) or out to B/off-tick tiles to charge and off-tick them.',
    scenario: fullWaveScenario({
      waveNumber: 10,
      playerTile: [23, 43],
      placements: [
        { id: 'st1_m1', kind: 'manticore', x: 27, y: 43, manticoreMode: 'uncharged' },
        { id: 'st1_j1', kind: 'javelinColossus', x: 27, y: 40 },
      ],
    }),
  },
  {
    id: 'stack_nw_triple',
    name: 'NW Pillar Triple Stack: Mant + Jav + Shock',
    shortName: 'Stack: Mant+Jav+Shock',
    category: 'pillar_stacks',
    difficulty: 'Hard',
    wave: 11,
    summary: 'Start on A-tile (23,43) · Mant (27,43) + Jav (30,43) + Shock (27,40) East · No Warband',
    tip: 'Classic Wave 11 triple east stack. Practice stepping out to destack/off-tick all three styles without getting stacked on the same tick.',
    scenario: fullWaveScenario({
      waveNumber: 11,
      playerTile: [23, 43],
      placements: [
        { id: 'st2_m1', kind: 'manticore', x: 27, y: 43, manticoreMode: 'uncharged' },
        { id: 'st2_j1', kind: 'javelinColossus', x: 30, y: 43 },
        { id: 'st2_w1', kind: 'shockwaveColossus', x: 27, y: 40 },
      ],
    }),
  },
  {
    id: 'stack_dual_mant_south',
    name: 'Dual Manticore Pair-Delay Flick Drill',
    shortName: 'Drill: 2× Manticore',
    category: 'pillar_stacks',
    difficulty: 'Hard',
    wave: 10,
    summary: 'Start on A-tile (23,43) · 2× Uncharged Mant South (24,36 + 24,33) · No Warband',
    tip: 'Both Manticores spot at T+3, charge at T+7, and automatically stagger by 5 ticks (T+13 vs T+18) via authentic Manticore pair delay.',
    scenario: fullWaveScenario({
      waveNumber: 10,
      playerTile: [23, 43],
      placements: [
        { id: 'st3_m1', kind: 'manticore', x: 24, y: 36, manticoreMode: 'uncharged' },
        { id: 'st3_m2', kind: 'manticore', x: 24, y: 33, manticoreMode: 'uncharged' },
      ],
    }),
  },

  // ── Reinforcements & Red Flag Drills ─────────────────────────────────────
  {
    id: 'rf_w10_mino_south',
    name: 'Red Flag Minotaur + South Stack',
    shortName: 'Red Flag Mino + S Stack',
    category: 'reinforcements',
    difficulty: 'Extreme',
    wave: 10,
    summary: 'Start A-tile (23,43) · Jav S + Mant E · Red Flag Mino + Shaman at North Gate (T+6)',
    tip: 'Accelerated reinforcement panic: Red Flag Minotaur + Shaman enter North Gate at T+6 and routefind around NW pillar while South Javelin fires.',
    scenario: fullWaveScenario({
      waveNumber: 10,
      playerTile: [23, 43],
      redFlag: true,
      placements: [
        { id: 'rf1_j1', kind: 'javelinColossus', x: 24, y: 36 },
        { id: 'rf1_m1', kind: 'manticore', x: 27, y: 43, manticoreMode: 'uncharged' },
        { id: 'rf1_mn', kind: 'minotaur', x: 32, y: 48, spawnDelayTicks: 6 },
        { id: 'rf1_s1', kind: 'serpentShaman', x: 33, y: 48, spawnDelayTicks: 6 },
      ],
    }),
  },
];
