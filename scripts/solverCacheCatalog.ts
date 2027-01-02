import { COLOSSEUM_WAVE_START_TILE } from '../src/encounters/colosseum/waves/spawnLayout';
import type { ColosseumWaveSpecies } from '../src/encounters/colosseum/waves/waveTable';
import { COLOSSEUM_SPAWN_PRESETS } from '../src/scenario/colosseumPresets';
import {
  type ColosseumScenarioNpcKind,
  type CustomScenarioConfig,
  type ManticoreScenarioMode,
  type ManticoreWaveFirstStyle,
  parseCustomScenario,
  type ScenarioPlacement,
  serializeCustomScenario,
} from '../src/scenario/customScenario';

export interface SolverCacheTarget {
  readonly label: string;
  readonly scenario: CustomScenarioConfig;
  readonly horizonTicks: number;
  readonly includeWarband: boolean;
  readonly range: number;
}

const START_TILE: readonly [number, number] = [COLOSSEUM_WAVE_START_TILE[0], COLOSSEUM_WAVE_START_TILE[1]];

function warbandTrio(prefix: string): readonly ScenarioPlacement[] {
  return [
    { id: `${prefix}_fb`, kind: 'fremennikBerserker', x: 33, y: 36 },
    { id: `${prefix}_fa`, kind: 'fremennikArcher', x: 32, y: 35 },
    { id: `${prefix}_fs`, kind: 'fremennikSeer', x: 34, y: 35 },
  ];
}

function makeWaveScenario(
  waveNumber: number,
  placements: readonly ScenarioPlacement[],
  reinforcements?: readonly ColosseumWaveSpecies[],
  manticoreFirstStyle: ManticoreWaveFirstStyle = 'random',
): CustomScenarioConfig {
  return {
    version: 1,
    arena: 'colosseum',
    playerTile: START_TILE,
    placements: [...warbandTrio(`w${waveNumber}`), ...placements],
    waveNumber,
    ...(reinforcements?.length ? { reinforcements } : {}),
    manticoreFirstStyle,
    redFlag: false,
    countdownSeconds: 3,
  };
}

function makeActiveStack(
  playerTile: readonly [number, number],
  placements: readonly {
    readonly kind: ColosseumScenarioNpcKind;
    readonly x: number;
    readonly y: number;
    readonly manticoreMode?: ManticoreScenarioMode;
  }[],
  manticoreFirstStyle: ManticoreWaveFirstStyle = 'random',
  waveNumber = 11,
): CustomScenarioConfig {
  return {
    version: 1,
    arena: 'colosseum',
    playerTile,
    waveNumber,
    manticoreFirstStyle,
    placements: placements.map((p, i) => ({
      id: `s_${i}`,
      kind: p.kind,
      x: p.x,
      y: p.y,
      ...(p.kind === 'manticore' ? { manticoreMode: p.manticoreMode ?? 'uncharged' } : {}),
    })),
  };
}

function buildCandidates(): SolverCacheTarget[] {
  const targets: SolverCacheTarget[] = [];
  const add = (label: string, scenario: CustomScenarioConfig, horizonTicks = 0, includeWarband = true, range = 10) => {
    if (!parseCustomScenario(serializeCustomScenario(scenario), 'colosseum')) return;
    targets.push({ label, scenario, horizonTicks, includeWarband, range });
  };

  // 1. All 15 built-in Hard-Spawn Presets (full room) + key 28-tick opener drills.
  for (const preset of COLOSSEUM_SPAWN_PRESETS) {
    add(`preset:${preset.id}`, preset.scenario, 0, true, 10);
    if (preset.category === 'pillar_stacks' || preset.category === 'reinforcements' || preset.id.startsWith('ds_')) {
      add(`preset_28:${preset.id}`, preset.scenario, 28, true, 10);
    }
    if (preset.category === 'double_south') {
      add(`preset_28_nowb:${preset.id}`, preset.scenario, 28, false, 10);
    }
  }

  // 2. Common Wave 5-11 Double South & Triple South spawns from official spawn points.
  const dsWaves: readonly {
    wave: number;
    reins?: readonly ColosseumWaveSpecies[];
    south: readonly [ColosseumScenarioNpcKind, ColosseumScenarioNpcKind];
    east: readonly { kind: ColosseumScenarioNpcKind; x: number; y: number }[];
  }[] = [
    {
      wave: 5,
      reins: ['jaguarWarrior', 'serpentShaman'],
      south: ['javelinColossus', 'manticore'],
      east: [{ kind: 'serpentShaman', x: 40, y: 35 }],
    },
    {
      wave: 5,
      reins: ['jaguarWarrior', 'serpentShaman'],
      south: ['manticore', 'javelinColossus'],
      east: [{ kind: 'serpentShaman', x: 40, y: 35 }],
    },
    {
      wave: 5,
      reins: ['jaguarWarrior', 'serpentShaman'],
      south: ['serpentShaman', 'manticore'],
      east: [{ kind: 'javelinColossus', x: 40, y: 35 }],
    },
    {
      wave: 7,
      reins: ['minotaur'],
      south: ['javelinColossus', 'shockwaveColossus'],
      east: [{ kind: 'manticore', x: 40, y: 35 }],
    },
    {
      wave: 7,
      reins: ['minotaur'],
      south: ['shockwaveColossus', 'javelinColossus'],
      east: [{ kind: 'manticore', x: 40, y: 35 }],
    },
    {
      wave: 7,
      reins: ['minotaur'],
      south: ['manticore', 'shockwaveColossus'],
      east: [{ kind: 'javelinColossus', x: 35, y: 31 }],
    },
    {
      wave: 8,
      reins: ['minotaur'],
      south: ['javelinColossus', 'manticore'],
      east: [
        { kind: 'shockwaveColossus', x: 40, y: 35 },
        { kind: 'javelinColossus', x: 35, y: 37 },
      ],
    },
    {
      wave: 8,
      reins: ['minotaur'],
      south: ['manticore', 'javelinColossus'],
      east: [
        { kind: 'shockwaveColossus', x: 40, y: 35 },
        { kind: 'javelinColossus', x: 35, y: 37 },
      ],
    },
    {
      wave: 8,
      reins: ['minotaur'],
      south: ['javelinColossus', 'javelinColossus'],
      east: [
        { kind: 'manticore', x: 40, y: 35 },
        { kind: 'shockwaveColossus', x: 35, y: 31 },
      ],
    },
    {
      wave: 9,
      reins: ['minotaur'],
      south: ['manticore', 'manticore'],
      east: [{ kind: 'javelinColossus', x: 40, y: 35 }],
    },
    {
      wave: 9,
      reins: ['minotaur'],
      south: ['javelinColossus', 'manticore'],
      east: [{ kind: 'manticore', x: 40, y: 35 }],
    },
    {
      wave: 10,
      reins: ['minotaur', 'serpentShaman'],
      south: ['manticore', 'manticore'],
      east: [
        { kind: 'javelinColossus', x: 40, y: 35 },
        { kind: 'javelinColossus', x: 35, y: 31 },
      ],
    },
    {
      wave: 10,
      reins: ['minotaur', 'serpentShaman'],
      south: ['javelinColossus', 'javelinColossus'],
      east: [
        { kind: 'manticore', x: 40, y: 35 },
        { kind: 'manticore', x: 35, y: 31 },
      ],
    },
    {
      wave: 11,
      reins: ['minotaur', 'serpentShaman'],
      south: ['javelinColossus', 'manticore'],
      east: [
        { kind: 'manticore', x: 40, y: 35 },
        { kind: 'shockwaveColossus', x: 35, y: 31 },
      ],
    },
    {
      wave: 11,
      reins: ['minotaur', 'serpentShaman'],
      south: ['manticore', 'javelinColossus'],
      east: [
        { kind: 'manticore', x: 40, y: 35 },
        { kind: 'shockwaveColossus', x: 35, y: 31 },
      ],
    },
    {
      wave: 11,
      reins: ['minotaur', 'serpentShaman'],
      south: ['javelinColossus', 'shockwaveColossus'],
      east: [
        { kind: 'manticore', x: 40, y: 35 },
        { kind: 'manticore', x: 35, y: 31 },
      ],
    },
    {
      wave: 11,
      reins: ['minotaur', 'serpentShaman'],
      south: ['shockwaveColossus', 'javelinColossus'],
      east: [
        { kind: 'manticore', x: 40, y: 35 },
        { kind: 'manticore', x: 35, y: 31 },
      ],
    },
    {
      wave: 11,
      reins: ['minotaur', 'serpentShaman'],
      south: ['shockwaveColossus', 'manticore'],
      east: [
        { kind: 'javelinColossus', x: 40, y: 35 },
        { kind: 'manticore', x: 35, y: 31 },
      ],
    },
  ];
  for (const [idx, entry] of dsWaves.entries()) {
    const placements: ScenarioPlacement[] = [
      { id: `dsw_${idx}_s1`, kind: entry.south[0], x: 29, y: 31 },
      { id: `dsw_${idx}_s2`, kind: entry.south[1], x: 32, y: 27 },
      ...entry.east.map((e, ei) => ({ id: `dsw_${idx}_e${ei}`, kind: e.kind, x: e.x, y: e.y })),
    ];
    add(`ds_wave_${entry.wave}_${idx}`, makeWaveScenario(entry.wave, placements, entry.reins));
  }

  // 3. Common NW pillar 2-mob stacks from both B (23,42) and A (23,43), plus 28-tick drills.
  const nwSpecies: readonly ColosseumScenarioNpcKind[] = [
    'shockwaveColossus',
    'javelinColossus',
    'manticore',
    'serpentShaman',
  ];
  for (const playerTile of [
    [23, 42],
    [23, 43],
  ] as const) {
    for (const front of nwSpecies) {
      for (const back of nwSpecies) {
        if (front === back) continue;
        const sc = makeActiveStack(playerTile, [
          { kind: front, x: 27, y: 41 },
          { kind: back, x: 30, y: 41 },
        ]);
        add(`nw2_${playerTile.join('_')}_${front}_${back}`, sc, 0, true, 10);
        add(`nw2_28_${playerTile.join('_')}_${front}_${back}`, sc, 28, false, 10);
      }
    }
  }

  // Pre-charged Manticore variants and fixed orb styles for pure NW 2-mob stacks.
  for (const mode of ['charged_ranged', 'charged_magic'] as const) {
    add(
      `nw2_chg_jav_mant_${mode}`,
      makeActiveStack(
        [23, 42],
        [
          { kind: 'javelinColossus', x: 27, y: 41 },
          { kind: 'manticore', x: 30, y: 41, manticoreMode: mode },
        ],
      ),
    );
    add(
      `nw2_chg_mant_jav_${mode}`,
      makeActiveStack(
        [23, 42],
        [
          { kind: 'manticore', x: 27, y: 41, manticoreMode: mode },
          { kind: 'javelinColossus', x: 30, y: 41 },
        ],
      ),
    );
    add(
      `nw2_chg_shock_mant_${mode}`,
      makeActiveStack(
        [23, 42],
        [
          { kind: 'shockwaveColossus', x: 27, y: 41 },
          { kind: 'manticore', x: 30, y: 41, manticoreMode: mode },
        ],
      ),
    );
  }
  for (const firstStyle of ['ranged', 'magic'] as const) {
    for (const [f, b] of [
      ['javelinColossus', 'manticore'],
      ['manticore', 'javelinColossus'],
    ] as const) {
      add(
        `nw2_style_${firstStyle}_${f}_${b}`,
        makeActiveStack(
          [23, 42],
          [
            { kind: f, x: 27, y: 41 },
            { kind: b, x: 30, y: 41 },
          ],
          firstStyle,
        ),
      );
    }
  }

  // 4. Common NW pillar 3-mob & flanking east-NE stacks.
  const nw3Stacks: readonly (readonly ColosseumScenarioNpcKind[])[] = [
    ['shockwaveColossus', 'javelinColossus', 'manticore'],
    ['javelinColossus', 'shockwaveColossus', 'manticore'],
    ['manticore', 'javelinColossus', 'shockwaveColossus'],
    ['javelinColossus', 'manticore', 'shockwaveColossus'],
    ['shockwaveColossus', 'manticore', 'javelinColossus'],
    ['manticore', 'shockwaveColossus', 'javelinColossus'],
    ['javelinColossus', 'javelinColossus', 'shockwaveColossus'],
    ['javelinColossus', 'shockwaveColossus', 'javelinColossus'],
    ['javelinColossus', 'javelinColossus', 'manticore'],
    ['manticore', 'javelinColossus', 'javelinColossus'],
    ['manticore', 'manticore', 'javelinColossus'],
    ['javelinColossus', 'manticore', 'manticore'],
    ['shockwaveColossus', 'manticore', 'manticore'],
    ['manticore', 'manticore', 'shockwaveColossus'],
    ['serpentShaman', 'javelinColossus', 'manticore'],
    ['javelinColossus', 'serpentShaman', 'manticore'],
    ['manticore', 'javelinColossus', 'serpentShaman'],
  ];
  for (const stack of nw3Stacks) {
    const scB = makeActiveStack(
      [23, 42],
      stack.map((kind, i) => ({ kind, x: 27 + i * 3, y: 41 })),
    );
    add(`nw3_42_${stack.join('_')}`, scB, 0, true, 10);
    add(`nw3_28_${stack.join('_')}`, scB, 28, false, 10);
  }
  for (const stack of nw3Stacks.slice(0, 6)) {
    add(
      `nw3_43_${stack.join('_')}`,
      makeActiveStack(
        [23, 43],
        stack.map((kind, i) => ({ kind, x: 27 + i * 3, y: 41 })),
      ),
    );
  }

  // East-of-NE Manticore flanking stacks (Full L + post-artillery SE/SW rotations).
  for (const [f, b] of [
    ['shockwaveColossus', 'javelinColossus'],
    ['javelinColossus', 'shockwaveColossus'],
    ['manticore', 'javelinColossus'],
    ['javelinColossus', 'manticore'],
  ] as const) {
    for (const firstStyle of ['random', 'ranged', 'magic'] as const) {
      if (firstStyle !== 'random' && f !== 'shockwaveColossus') continue;
      add(
        `nw_ne_flank_${f}_${b}_${firstStyle}`,
        makeActiveStack(
          [23, 42],
          [
            { kind: f, x: 27, y: 41 },
            { kind: b, x: 30, y: 41 },
            { kind: 'manticore', x: 42, y: 41 },
          ],
          firstStyle,
        ),
      );
    }
  }
  add(
    'nw_ne_4mob_shock_jav_2mant',
    makeActiveStack(
      [23, 42],
      [
        { kind: 'shockwaveColossus', x: 27, y: 41 },
        { kind: 'javelinColossus', x: 30, y: 41 },
        { kind: 'manticore', x: 33, y: 41 },
        { kind: 'manticore', x: 42, y: 41 },
      ],
    ),
  );

  // Common Minotaur NW stacks.
  for (const partner of ['javelinColossus', 'shockwaveColossus', 'manticore'] as const) {
    add(
      `nw_mino_${partner}`,
      makeActiveStack(
        [23, 42],
        [
          { kind: 'minotaur', x: 27, y: 44 },
          { kind: partner, x: 27, y: 41 },
        ],
      ),
    );
  }

  // 5. Common SW & SE 2-mob stacks.
  for (const [f, b] of [
    ['javelinColossus', 'manticore'],
    ['manticore', 'javelinColossus'],
    ['shockwaveColossus', 'javelinColossus'],
    ['javelinColossus', 'shockwaveColossus'],
    ['manticore', 'shockwaveColossus'],
    ['shockwaveColossus', 'manticore'],
  ] as const) {
    add(
      `sw2_${f}_${b}`,
      makeActiveStack(
        [23, 27],
        [
          { kind: f, x: 27, y: 26 },
          { kind: b, x: 30, y: 26 },
        ],
      ),
    );
    add(
      `se2_${f}_${b}`,
      makeActiveStack(
        [41, 25],
        [
          { kind: f, x: 39, y: 29 },
          { kind: b, x: 39, y: 32 },
        ],
      ),
    );
  }

  return targets;
}

export const SOLVER_CACHE_CATALOG: readonly SolverCacheTarget[] = buildCandidates();
