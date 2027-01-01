import { z } from 'zod';
import type { EncounterModifierSelection } from '../core/encounters/encounterFactory';
import {
  type ColosseumModifierId,
  colosseumModifierTierCount,
  SIMULATED_COLOSSEUM_MODIFIER_IDS,
} from '../encounters/colosseum/modifiers/definitions';
import { colosseumWaveFloorTiles } from '../encounters/colosseum/waves/arena';
import { COLOSSEUM_SPAWN_POINTS, WARBAND_BERSERKER_BOX } from '../encounters/colosseum/waves/layout';
import { COLOSSEUM_WAVE_START_TILE } from '../encounters/colosseum/waves/spawnLayout';
import type { ColosseumWaveSpecies } from '../encounters/colosseum/waves/waveTable';
import {
  INFERNO_ARENA_BOUNDS,
  INFERNO_PRACTICE_START_TILE,
  INFERNO_SPAWN_SLOTS,
} from '../encounters/inferno/constants';
import { INFERNO_PILLARS, PILLAR_SIZE, type PillarKey } from '../encounters/inferno/pillars';
import { WARBAND_ARCHER_NPC_ID, WARBAND_BERSERKER_NPC_ID, WARBAND_SEER_NPC_ID } from '../npcs/colosseum/constants';
import { JAGUAR_WARRIOR_NPC_ID } from '../npcs/colosseum/jaguarWarrior';
import { JAVELIN_COLOSSUS_NPC_ID } from '../npcs/colosseum/javelinColossus';
import { MANTICORE_NPC_ID, MANTICORE_ORB_SPOTANIMS } from '../npcs/colosseum/manticore';
import { MINOTAUR_NPC_ID, MINOTAUR_ROUTEFIND_NPC_ID } from '../npcs/colosseum/minotaur';
import { SERPENT_SHAMAN_NPC_ID } from '../npcs/colosseum/serpentShaman';
import { SHOCKWAVE_COLOSSUS_NPC_ID } from '../npcs/colosseum/shockwaveColossus';
import { INFERNO_WAVE_NPC_IDS } from '../npcs/inferno/constants';
import type { SimulationState } from '../types/simulation';
import { loadSetting, saveSetting } from '../util/storage';

export type ScenarioArenaId = 'colosseum' | 'inferno';

export type ColosseumScenarioNpcKind =
  | 'fremennikBerserker'
  | 'fremennikArcher'
  | 'fremennikSeer'
  | 'serpentShaman'
  | 'jaguarWarrior'
  | 'javelinColossus'
  | 'manticore'
  | 'minotaur'
  | 'shockwaveColossus';

export type InfernoScenarioNpcKind = 'nibbler' | 'bat' | 'blob' | 'meleer' | 'ranger' | 'mager' | 'jad';

export type ScenarioNpcKind = ColosseumScenarioNpcKind | InfernoScenarioNpcKind;

export type ManticoreScenarioMode =
  | 'uncharged'
  | 'uncharged_ranged'
  | 'uncharged_magic'
  | 'charged_ranged'
  | 'charged_magic';
export type ManticoreWaveFirstStyle = 'ranged' | 'magic' | 'random';

export function isManticorePrecharged(mode?: ManticoreScenarioMode): boolean {
  return mode === 'charged_ranged' || mode === 'charged_magic';
}

export interface ScenarioPlacement {
  readonly id: string;
  readonly kind: ScenarioNpcKind;
  readonly x: number;
  readonly y: number;
  readonly manticoreMode?: ManticoreScenarioMode;
  /** Positive delays schedule a fresh spawn even when the initial group is already active. */
  readonly spawnDelayTicks?: number;
}

export interface CustomScenarioConfig {
  readonly version: 1;
  readonly arena: ScenarioArenaId;
  readonly playerTile: readonly [number, number];
  readonly placements: readonly ScenarioPlacement[];
  readonly destroyedPillars?: Readonly<Record<PillarKey, boolean>>;
  readonly redFlag?: boolean;
  readonly countdownSeconds?: number;
  /** Omit to follow the player start tile. Only the initial Colosseum placements use this. */
  readonly colosseumStart?: 'wave' | 'active';
  /** Preserved for reconstruction of older seeded practice recordings. */
  readonly colosseumPracticeSeed?: number;
  /** Optional Colosseum wave number (1-11) for authentic wave metadata. */
  readonly waveNumber?: number;
  /** Optional authentic T0+66 Colosseum gate reinforcements (e.g. ['minotaur', 'serpentShaman']). */
  readonly reinforcements?: readonly ColosseumWaveSpecies[];
  /** Shared first orb style for uncharged Manticores in the wave ('random' matches live Colosseum 50/50). */
  readonly manticoreFirstStyle?: ManticoreWaveFirstStyle;
  /** Optional Colosseum modifiers active from tick 0 on this custom scenario. */
  readonly modifiers?: EncounterModifierSelection;
}

// Builder policy for hand-placed and imported drills. Moving the player off the
// wave start (e.g. behind a pillar) sets up a mid-wave position by default.
export function defaultColosseumStart([x, y]: CustomScenarioConfig['playerTile']): 'wave' | 'active' {
  return x === COLOSSEUM_WAVE_START_TILE[0] && y === COLOSSEUM_WAVE_START_TILE[1] ? 'wave' : 'active';
}

export interface SavedScenarioEntry {
  readonly id: string;
  readonly name: string;
  readonly createdAt: number;
  readonly scenario: CustomScenarioConfig;
}

export interface ScenarioNpcCatalogEntry {
  readonly kind: ScenarioNpcKind;
  readonly paletteId: string;
  readonly arena: ScenarioArenaId;
  readonly label: string;
  readonly shortLabel: string;
  readonly size: number;
  readonly color: string;
  readonly manticoreMode?: ManticoreScenarioMode;
  /** Colored orb preview dots for Manticore palette cards (top-to-bottom like los.colosim.com). */
  readonly orbs?: readonly ('melee' | 'magic' | 'ranged')[];
}

export const COLOSSEUM_SCENARIO_PALETTE: readonly ScenarioNpcCatalogEntry[] = [
  {
    paletteId: 'col_shaman',
    kind: 'serpentShaman',
    arena: 'colosseum',
    label: 'Serpent Shaman',
    shortLabel: 'Sham',
    size: 1,
    color: '#34d1d1',
  },
  {
    paletteId: 'col_jaguar',
    kind: 'jaguarWarrior',
    arena: 'colosseum',
    label: 'Jaguar Warrior',
    shortLabel: 'Jag',
    size: 2,
    color: '#e8a230',
  },
  {
    paletteId: 'col_javelin',
    kind: 'javelinColossus',
    arena: 'colosseum',
    label: 'Javelin Colossus',
    shortLabel: 'Jav',
    size: 3,
    color: '#4cd964',
  },
  {
    paletteId: 'col_manticore_u',
    kind: 'manticore',
    arena: 'colosseum',
    label: 'Manticore (Uncharged)',
    shortLabel: 'Mant',
    size: 3,
    color: '#b854ff',
    manticoreMode: 'uncharged',
  },
  {
    paletteId: 'col_manticore_r',
    kind: 'manticore',
    arena: 'colosseum',
    label: 'Manticore (Charged · Range → Mage → Melee)',
    shortLabel: 'Mant',
    size: 3,
    color: '#b854ff',
    manticoreMode: 'charged_ranged',
    orbs: ['melee', 'magic', 'ranged'],
  },
  {
    paletteId: 'col_manticore_m',
    kind: 'manticore',
    arena: 'colosseum',
    label: 'Manticore (Charged · Mage → Range → Melee)',
    shortLabel: 'Mant',
    size: 3,
    color: '#b854ff',
    manticoreMode: 'charged_magic',
    orbs: ['melee', 'ranged', 'magic'],
  },
  {
    paletteId: 'col_minotaur',
    kind: 'minotaur',
    arena: 'colosseum',
    label: 'Minotaur',
    shortLabel: 'Mino',
    size: 3,
    color: '#b56e45',
  },
  {
    paletteId: 'col_shockwave',
    kind: 'shockwaveColossus',
    arena: 'colosseum',
    label: 'Shockwave Colossus',
    shortLabel: 'Shock',
    size: 3,
    color: '#6ca0ff',
  },
  {
    paletteId: 'col_frem_melee',
    kind: 'fremennikBerserker',
    arena: 'colosseum',
    label: 'Fremennik Berserker',
    shortLabel: 'F-Mel',
    size: 1,
    color: '#e5534b',
  },
  {
    paletteId: 'col_frem_range',
    kind: 'fremennikArcher',
    arena: 'colosseum',
    label: 'Fremennik Archer',
    shortLabel: 'F-Rng',
    size: 1,
    color: '#57c878',
  },
  {
    paletteId: 'col_frem_mage',
    kind: 'fremennikSeer',
    arena: 'colosseum',
    label: 'Fremennik Seer',
    shortLabel: 'F-Mag',
    size: 1,
    color: '#58a6ff',
  },
];

export const INFERNO_SCENARIO_PALETTE: readonly ScenarioNpcCatalogEntry[] = [
  {
    paletteId: 'inf_nibbler',
    kind: 'nibbler',
    arena: 'inferno',
    label: 'Jal-Nib (Nibbler)',
    shortLabel: 'Nib',
    size: 1,
    color: '#a9a9b3',
  },
  {
    paletteId: 'inf_bat',
    kind: 'bat',
    arena: 'inferno',
    label: 'Jal-MejRah (Bat)',
    shortLabel: 'Bat',
    size: 2,
    color: '#d9a441',
  },
  {
    paletteId: 'inf_blob',
    kind: 'blob',
    arena: 'inferno',
    label: 'Jal-Ak (Blob)',
    shortLabel: 'Blob',
    size: 3,
    color: '#f2c94c',
  },
  {
    paletteId: 'inf_meleer',
    kind: 'meleer',
    arena: 'inferno',
    label: 'Jal-ImKot (Meleer)',
    shortLabel: 'Mel',
    size: 4,
    color: '#e07a3d',
  },
  {
    paletteId: 'inf_ranger',
    kind: 'ranger',
    arena: 'inferno',
    label: 'Jal-Xil (Ranger)',
    shortLabel: 'Rng',
    size: 3,
    color: '#4cd964',
  },
  {
    paletteId: 'inf_mager',
    kind: 'mager',
    arena: 'inferno',
    label: 'Jal-Zek (Mager)',
    shortLabel: 'Mag',
    size: 4,
    color: '#e65050',
  },
  {
    paletteId: 'inf_jad',
    kind: 'jad',
    arena: 'inferno',
    label: 'JalTok-Jad',
    shortLabel: 'Jad',
    size: 5,
    color: '#ff6b9d',
  },
];

const NPC_SIZES: Readonly<Record<ScenarioNpcKind, number>> = {
  fremennikBerserker: 1,
  fremennikArcher: 1,
  fremennikSeer: 1,
  serpentShaman: 1,
  jaguarWarrior: 2,
  javelinColossus: 3,
  manticore: 3,
  minotaur: 3,
  shockwaveColossus: 3,
  nibbler: 1,
  bat: 2,
  blob: 3,
  meleer: 4,
  ranger: 3,
  mager: 4,
  jad: 5,
};

export function scenarioNpcSize(kind: ScenarioNpcKind): number {
  return NPC_SIZES[kind];
}

export function scenarioNpcCatalogEntry(
  kind: ScenarioNpcKind,
  manticoreMode?: ManticoreScenarioMode,
): ScenarioNpcCatalogEntry {
  const all = [...COLOSSEUM_SCENARIO_PALETTE, ...INFERNO_SCENARIO_PALETTE];
  if (kind === 'manticore' && manticoreMode) {
    const exact = all.find((e) => e.kind === kind && e.manticoreMode === manticoreMode);
    if (exact) return exact;
    if (manticoreMode === 'uncharged_ranged') {
      const base = all.find((e) => e.paletteId === 'col_manticore_r')!;
      return { ...base, label: 'Manticore (Uncharged · Range → Mage)', manticoreMode: 'uncharged_ranged' };
    }
    if (manticoreMode === 'uncharged_magic') {
      const base = all.find((e) => e.paletteId === 'col_manticore_m')!;
      return { ...base, label: 'Manticore (Uncharged · Mage → Range)', manticoreMode: 'uncharged_magic' };
    }
  }
  return all.find((e) => e.kind === kind) ?? COLOSSEUM_SCENARIO_PALETTE[0]!;
}

/* ============================================================================
   Arena Geometry & Exact OSRS Line of Sight
   ============================================================================ */

export interface ScenarioPillar {
  readonly key: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

export const COLOSSEUM_PILLARS: readonly ScenarioPillar[] = [
  { key: 'sw', label: 'SW Pillar', x: 24, y: 26, size: 3 },
  { key: 'se', label: 'SE Pillar', x: 39, y: 26, size: 3 },
  { key: 'nw', label: 'NW Pillar', x: 24, y: 41, size: 3 },
  { key: 'ne', label: 'NE Pillar', x: 39, y: 41, size: 3 },
];

export const INFERNO_SCENARIO_PILLARS: readonly ScenarioPillar[] = INFERNO_PILLARS.map((p) => ({
  key: p.key,
  label: p.key === 'west' ? 'West Pillar' : p.key === 'south' ? 'South Pillar' : 'NE Pillar',
  x: p.position[0],
  y: p.position[1],
  size: PILLAR_SIZE,
}));

export interface ScenarioArenaSpec {
  readonly arena: ScenarioArenaId;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly defaultPlayerTile: readonly [number, number];
  readonly baseFloor: ReadonlySet<string>;
  readonly pillars: readonly ScenarioPillar[];
  readonly spawnSpots: readonly (readonly [number, number])[];
  readonly spawnSpotSize: number;
}

const COLOSSEUM_FLOOR = colosseumWaveFloorTiles();
const INFERNO_FLOOR = (() => {
  const set = new Set<string>();
  for (let x = INFERNO_ARENA_BOUNDS.minX; x <= INFERNO_ARENA_BOUNDS.maxX; x++) {
    for (let y = INFERNO_ARENA_BOUNDS.minY; y <= INFERNO_ARENA_BOUNDS.maxY; y++) {
      set.add(`${x},${y}`);
    }
  }
  return set;
})();

export const SCENARIO_ARENA_SPECS: Readonly<Record<ScenarioArenaId, ScenarioArenaSpec>> = {
  colosseum: {
    arena: 'colosseum',
    minX: 16,
    maxX: 48,
    minY: 18,
    maxY: 51,
    defaultPlayerTile: [COLOSSEUM_WAVE_START_TILE[0], COLOSSEUM_WAVE_START_TILE[1]],
    baseFloor: COLOSSEUM_FLOOR,
    pillars: COLOSSEUM_PILLARS,
    spawnSpots: COLOSSEUM_SPAWN_POINTS,
    spawnSpotSize: 3,
  },
  inferno: {
    arena: 'inferno',
    minX: INFERNO_ARENA_BOUNDS.minX,
    maxX: INFERNO_ARENA_BOUNDS.maxX,
    minY: INFERNO_ARENA_BOUNDS.minY,
    maxY: INFERNO_ARENA_BOUNDS.maxY,
    defaultPlayerTile: [INFERNO_PRACTICE_START_TILE[0], INFERNO_PRACTICE_START_TILE[1]],
    baseFloor: INFERNO_FLOOR,
    pillars: INFERNO_SCENARIO_PILLARS,
    spawnSpots: INFERNO_SPAWN_SLOTS,
    spawnSpotSize: 4,
  },
};

export function isScenarioPillarIntact(
  arena: ScenarioArenaId,
  pillarKey: string,
  destroyedPillars?: Readonly<Record<PillarKey, boolean>>,
): boolean {
  if (arena === 'colosseum') return true;
  if (!destroyedPillars) return true;
  return !destroyedPillars[pillarKey as PillarKey];
}

export function isTileBlockedByPillar(
  arena: ScenarioArenaId,
  x: number,
  y: number,
  destroyedPillars?: Readonly<Record<PillarKey, boolean>>,
): boolean {
  const spec = SCENARIO_ARENA_SPECS[arena];
  for (const pillar of spec.pillars) {
    if (!isScenarioPillarIntact(arena, pillar.key, destroyedPillars)) continue;
    if (x >= pillar.x && x < pillar.x + pillar.size && y >= pillar.y && y < pillar.y + pillar.size) {
      return true;
    }
  }
  return false;
}

export function isScenarioTileWalkable(
  arena: ScenarioArenaId,
  x: number,
  y: number,
  destroyedPillars?: Readonly<Record<PillarKey, boolean>>,
): boolean {
  const spec = SCENARIO_ARENA_SPECS[arena];
  if (!spec.baseFloor.has(`${x},${y}`)) return false;
  return !isTileBlockedByPillar(arena, x, y, destroyedPillars);
}

export function isScenarioFootprintValid(
  arena: ScenarioArenaId,
  x: number,
  y: number,
  size: number,
  destroyedPillars?: Readonly<Record<PillarKey, boolean>>,
): boolean {
  for (let dx = 0; dx < size; dx++) {
    for (let dy = 0; dy < size; dy++) {
      if (!isScenarioTileWalkable(arena, x + dx, y + dy, destroyedPillars)) return false;
    }
  }
  return true;
}

/**
 * Pure OSRS fixed-point Bresenham Line-of-Sight against the scenario arena's walls and intact pillars.
 * Mirrors `hasLineOfSight` in `src/core/combat/distance.ts`.
 */
export function hasScenarioLineOfSight(
  arena: ScenarioArenaId,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  destroyedPillars?: Readonly<Record<PillarKey, boolean>>,
): boolean {
  if (fromX === toX && fromY === toY) return true;
  const open = (x: number, y: number) => isScenarioTileWalkable(arena, x, y, destroyedPillars);

  const dx = toX - fromX;
  const dy = toY - fromY;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);

  if (absDx > absDy) {
    let yScaled = (fromY << 16) + 0x8000;
    const yStepScaled = absDx === 0 ? 0 : Math.floor((absDy << 16) / absDx);
    if (stepY < 0) yScaled -= 1;
    let x = fromX;
    while (x !== toX) {
      x += stepX;
      const y = yScaled >> 16;
      if (!open(x, y)) return false;
      yScaled += yStepScaled * stepY;
      const nextY = yScaled >> 16;
      if (nextY !== y && !open(x, nextY)) return false;
    }
    return true;
  }

  let xScaled = (fromX << 16) + 0x8000;
  const xStepScaled = Math.floor((absDx << 16) / absDy);
  if (stepX < 0) xScaled -= 1;
  let y = fromY;
  while (y !== toY) {
    y += stepY;
    const x = xScaled >> 16;
    if (!open(x, y)) return false;
    xScaled += xStepScaled * stepX;
    const nextX = xScaled >> 16;
    if (nextX !== x && !open(nextX, y)) return false;
  }
  return true;
}

/** OSRS multi-tile NPC LoS: ray from player to player clamped into NPC footprint rectangle. */
export function hasScenarioLineOfSightToNpc(
  arena: ScenarioArenaId,
  playerX: number,
  playerY: number,
  npcX: number,
  npcY: number,
  npcSize: number,
  destroyedPillars?: Readonly<Record<PillarKey, boolean>>,
): boolean {
  const clampedX = Math.max(npcX, Math.min(playerX, npcX + npcSize - 1));
  const clampedY = Math.max(npcY, Math.min(playerY, npcY + npcSize - 1));
  return hasScenarioLineOfSight(arena, playerX, playerY, clampedX, clampedY, destroyedPillars);
}

/* ============================================================================
   Serialization, Validation & Persistence
   ============================================================================ */

export const COLOSSEUM_CUSTOM_SCENARIO_KEY = 'colosseumCustomScenario' as const;
export const INFERNO_CUSTOM_SCENARIO_KEY = 'infernoCustomScenario' as const;

const COLOSSEUM_KIND_SET = new Set<string>(COLOSSEUM_SCENARIO_PALETTE.map((e) => e.kind));
const INFERNO_KIND_SET = new Set<string>(INFERNO_SCENARIO_PALETTE.map((e) => e.kind));

const COLOSSEUM_REINFORCEMENT_SPECIES = z.enum([
  'serpentShaman',
  'jaguarWarrior',
  'javelinColossus',
  'manticore',
  'minotaur',
  'shockwaveColossus',
]);

const placementSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.string(),
  x: z.number().int(),
  y: z.number().int(),
  manticoreMode: z
    .enum(['uncharged', 'uncharged_ranged', 'uncharged_magic', 'charged_ranged', 'charged_magic'])
    .optional(),
  spawnDelayTicks: z.number().int().min(0).max(200).optional(),
});

const scenarioSchema = z.object({
  version: z.literal(1),
  arena: z.enum(['colosseum', 'inferno']),
  playerTile: z.tuple([z.number().int(), z.number().int()]),
  placements: z.array(placementSchema).max(64),
  destroyedPillars: z
    .object({
      west: z.boolean(),
      south: z.boolean(),
      northEast: z.boolean(),
    })
    .optional(),
  redFlag: z.boolean().optional(),
  countdownSeconds: z.number().int().min(0).max(5).optional(),
  colosseumStart: z.enum(['wave', 'active']).optional(),
  colosseumPracticeSeed: z.number().int().min(0).max(0xffffffff).optional(),
  waveNumber: z.number().int().min(1).max(11).optional(),
  reinforcements: z.array(COLOSSEUM_REINFORCEMENT_SPECIES).max(4).optional(),
  manticoreFirstStyle: z.enum(['ranged', 'magic', 'random']).optional(),
  modifiers: z.record(z.string(), z.union([z.literal(1), z.literal(2), z.literal(3)])).optional(),
});

function sanitizeCustomModifiers(raw?: Readonly<Record<string, 1 | 2 | 3>>): EncounterModifierSelection | undefined {
  if (!raw) return undefined;
  const cleaned: Record<string, 1 | 2 | 3> = {};
  for (const [id, tier] of Object.entries(raw)) {
    if (!SIMULATED_COLOSSEUM_MODIFIER_IDS.includes(id as ColosseumModifierId)) continue;
    const maxTier = colosseumModifierTierCount(id as ColosseumModifierId);
    if (tier >= 1 && tier <= maxTier) cleaned[id] = tier;
  }
  return Object.keys(cleaned).length > 0 ? (cleaned as EncounterModifierSelection) : undefined;
}

export function serializeCustomScenario(config: CustomScenarioConfig): string {
  return JSON.stringify(config);
}

export function parseCustomScenario(raw: unknown, expectedArena?: ScenarioArenaId): CustomScenarioConfig | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  try {
    const parsed = scenarioSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    const data = parsed.data;
    if (expectedArena && data.arena !== expectedArena) return null;
    const allowedKinds = data.arena === 'colosseum' ? COLOSSEUM_KIND_SET : INFERNO_KIND_SET;
    const validPlacements: ScenarioPlacement[] = [];
    for (const p of data.placements) {
      if (!allowedKinds.has(p.kind)) continue;
      validPlacements.push({
        id: p.id,
        kind: p.kind as ScenarioNpcKind,
        x: p.x,
        y: p.y,
        ...(p.manticoreMode ? { manticoreMode: p.manticoreMode } : {}),
        ...(p.spawnDelayTicks !== undefined && p.spawnDelayTicks > 0 ? { spawnDelayTicks: p.spawnDelayTicks } : {}),
      });
    }
    const cleanModifiers = sanitizeCustomModifiers(data.modifiers);
    return {
      version: 1,
      arena: data.arena,
      playerTile: data.playerTile,
      placements: validPlacements,
      ...(data.destroyedPillars ? { destroyedPillars: data.destroyedPillars } : {}),
      ...(data.redFlag !== undefined ? { redFlag: data.redFlag } : {}),
      ...(data.countdownSeconds !== undefined ? { countdownSeconds: data.countdownSeconds } : {}),
      ...(data.arena === 'colosseum' && data.colosseumStart ? { colosseumStart: data.colosseumStart } : {}),
      ...(data.arena === 'colosseum' && data.colosseumPracticeSeed !== undefined
        ? { colosseumPracticeSeed: data.colosseumPracticeSeed }
        : {}),
      ...(data.waveNumber !== undefined ? { waveNumber: data.waveNumber } : {}),
      ...(data.reinforcements && data.reinforcements.length > 0 ? { reinforcements: data.reinforcements } : {}),
      ...(data.manticoreFirstStyle ? { manticoreFirstStyle: data.manticoreFirstStyle } : {}),
      ...(cleanModifiers ? { modifiers: cleanModifiers } : {}),
    };
  } catch {
    return null;
  }
}

export function createDefaultScenario(arena: ScenarioArenaId): CustomScenarioConfig {
  const spec = SCENARIO_ARENA_SPECS[arena];
  return {
    version: 1,
    arena,
    playerTile: [spec.defaultPlayerTile[0], spec.defaultPlayerTile[1]],
    placements: [],
    ...(arena === 'inferno'
      ? { destroyedPillars: { west: false, south: false, northEast: false } }
      : { redFlag: false, waveNumber: 10 }),
    countdownSeconds: 3,
  };
}

/** Generate a randomized realistic wave-start scenario to tweak or drill immediately. */
export function generateRandomScenario(arena: ScenarioArenaId): CustomScenarioConfig {
  const spec = SCENARIO_ARENA_SPECS[arena];
  const destroyedPillars = arena === 'inferno' ? { west: false, south: false, northEast: false } : undefined;
  const now = Date.now();

  const placements: ScenarioPlacement[] = [];
  if (arena === 'colosseum') {
    // Use the 9 standard spawn points clear of start NW (23, 36), plus an authentic Warband trio
    // and uncharged Manticores so spawn ticks, movement, and attack delays match real waves 10-11.
    const standardSpots = [...COLOSSEUM_SPAWN_POINTS.slice(0, 9)].sort(() => Math.random() - 0.5);
    const waveNumber = Math.random() < 0.5 ? 10 : 11;
    const composition: readonly ColosseumScenarioNpcKind[] =
      waveNumber === 10
        ? ['javelinColossus', 'javelinColossus', 'manticore', 'manticore']
        : ['javelinColossus', 'manticore', 'manticore', 'shockwaveColossus'];

    const bx =
      WARBAND_BERSERKER_BOX.minX +
      Math.floor(Math.random() * (WARBAND_BERSERKER_BOX.maxX - WARBAND_BERSERKER_BOX.minX + 1));
    const by =
      WARBAND_BERSERKER_BOX.minY +
      Math.floor(Math.random() * (WARBAND_BERSERKER_BOX.maxY - WARBAND_BERSERKER_BOX.minY + 1));
    placements.push(
      { id: `rand_fb_${now}`, kind: 'fremennikBerserker', x: bx, y: by },
      { id: `rand_fa_${now}`, kind: 'fremennikArcher', x: bx - 1, y: by - 1 },
      { id: `rand_fs_${now}`, kind: 'fremennikSeer', x: bx + 1, y: by - 1 },
    );

    for (let i = 0; i < composition.length; i++) {
      const kind = composition[i]!;
      const [x, y] = standardSpots[i]!;
      if (isScenarioFootprintValid(arena, x, y, scenarioNpcSize(kind))) {
        placements.push({
          id: `rand_${i}_${now}`,
          kind,
          x,
          y,
          ...(kind === 'manticore' ? { manticoreMode: 'uncharged' as const } : {}),
        });
      }
    }
    return {
      version: 1,
      arena: 'colosseum',
      playerTile: [COLOSSEUM_WAVE_START_TILE[0], COLOSSEUM_WAVE_START_TILE[1]],
      placements,
      waveNumber,
      reinforcements: ['minotaur', 'serpentShaman'],
      manticoreFirstStyle: 'random',
      redFlag: false,
      countdownSeconds: 3,
    };
  }

  const spots = [...spec.spawnSpots].sort(() => Math.random() - 0.5);
  const infernoPool: readonly InfernoScenarioNpcKind[] = ['mager', 'ranger', 'blob', 'meleer', 'bat'];
  for (let i = 0; i < Math.min(infernoPool.length, spots.length); i++) {
    const kind = infernoPool[i]!;
    const [x, y] = spots[i]!;
    if (isScenarioFootprintValid('inferno', x, y, scenarioNpcSize(kind), destroyedPillars)) {
      placements.push({
        id: `rand_inf_${i}_${now}`,
        kind,
        x,
        y,
      });
    }
  }
  return {
    version: 1,
    arena: 'inferno',
    playerTile: [34, 42], // North side of NE pillar — classic Inferno solve start!
    placements,
    destroyedPillars,
    countdownSeconds: 3,
  };
}

// manticoreHeldOrbs returns the currently held slots bottom first. Only a full
// set can be represented by a pre-charged starting scenario.
export function heldManticoreMode(state: SimulationState, actorId: string): ManticoreScenarioMode {
  const held =
    state.encounter.kind === 'sol_heredit'
      ? state.encounter.visuals.heldOrbs?.filter((o) => o.actorId === actorId)
      : undefined;
  if (held?.length === 3) {
    if (held[0]?.spotAnimId === MANTICORE_ORB_SPOTANIMS.ranged) return 'charged_ranged';
    if (held[0]?.spotAnimId === MANTICORE_ORB_SPOTANIMS.magic) return 'charged_magic';
  }
  return 'uncharged';
}

/** Snapshot live player + NPCs from the currently running Colosseum or Inferno fight. */
export function snapshotScenarioFromSimulation(arena: ScenarioArenaId, state: SimulationState): CustomScenarioConfig {
  const placements: ScenarioPlacement[] = [];
  let idx = 0;

  for (const npc of state.npcs) {
    if (!npc.alive) continue;
    const x = Math.round(npc.position[0]);
    const y = Math.round(npc.position[1]);
    if (arena === 'colosseum') {
      const kind = colosseumKindFromNpcType(npc.npcTypeId);
      if (kind) {
        placements.push({
          id: `live_${idx++}`,
          kind,
          x,
          y,
          ...(kind === 'manticore' ? { manticoreMode: heldManticoreMode(state, npc.id) } : {}),
        });
      }
    } else {
      const kind = infernoKindFromNpcType(npc.npcTypeId);
      if (kind) {
        placements.push({ id: `live_${idx++}`, kind, x, y });
      }
    }
  }

  const wave = arena === 'colosseum' && state.encounter.kind === 'sol_heredit' ? state.encounter.state : null;
  const destroyedPillars =
    arena === 'inferno' && state.encounter.kind === 'inferno'
      ? {
          west: !state.encounter.state.pillars.find((p) => p.key === 'west')?.intact,
          south: !state.encounter.state.pillars.find((p) => p.key === 'south')?.intact,
          northEast: !state.encounter.state.pillars.find((p) => p.key === 'northEast')?.intact,
        }
      : undefined;

  return {
    version: 1,
    arena,
    playerTile: [Math.round(state.playerPosition[0]), Math.round(state.playerPosition[1])],
    placements,
    ...(arena === 'colosseum' ? { colosseumStart: 'active' as const } : {}),
    ...(wave?.run && wave.run.wave <= 11 ? { waveNumber: wave.run.wave } : {}),
    ...(wave ? { modifiers: { ...wave.modifiers } } : {}),
    ...(destroyedPillars ? { destroyedPillars } : {}),
    countdownSeconds: 3,
  };
}

export function colosseumKindFromNpcType(npcTypeId: number | undefined): ColosseumScenarioNpcKind | null {
  switch (npcTypeId) {
    case WARBAND_BERSERKER_NPC_ID:
      return 'fremennikBerserker';
    case WARBAND_ARCHER_NPC_ID:
      return 'fremennikArcher';
    case WARBAND_SEER_NPC_ID:
      return 'fremennikSeer';
    case MINOTAUR_NPC_ID:
    case MINOTAUR_ROUTEFIND_NPC_ID:
      return 'minotaur';
    case SERPENT_SHAMAN_NPC_ID:
      return 'serpentShaman';
    case JAGUAR_WARRIOR_NPC_ID:
      return 'jaguarWarrior';
    case JAVELIN_COLOSSUS_NPC_ID:
      return 'javelinColossus';
    case SHOCKWAVE_COLOSSUS_NPC_ID:
      return 'shockwaveColossus';
    case MANTICORE_NPC_ID:
      return 'manticore';
    default:
      return null;
  }
}

function infernoKindFromNpcType(npcTypeId: number | undefined): InfernoScenarioNpcKind | null {
  switch (npcTypeId) {
    case INFERNO_WAVE_NPC_IDS.nibbler:
      return 'nibbler';
    case INFERNO_WAVE_NPC_IDS.bat:
      return 'bat';
    case INFERNO_WAVE_NPC_IDS.blob:
      return 'blob';
    case INFERNO_WAVE_NPC_IDS.meleer:
      return 'meleer';
    case INFERNO_WAVE_NPC_IDS.ranger:
      return 'ranger';
    case INFERNO_WAVE_NPC_IDS.mager:
      return 'mager';
    case INFERNO_WAVE_NPC_IDS.jad:
      return 'jad';
    default:
      return null;
  }
}

const SAVED_SCENARIOS_KEY = 'runelite-saved-scenarios:v1';

export function loadSavedScenarios(): SavedScenarioEntry[] {
  const stored = loadSetting<unknown>(SAVED_SCENARIOS_KEY);
  if (!Array.isArray(stored)) return [];
  const valid: SavedScenarioEntry[] = [];
  for (const item of stored) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<SavedScenarioEntry>;
    if (typeof rec.id !== 'string' || typeof rec.name !== 'string') continue;
    const parsed = parseCustomScenario(JSON.stringify(rec.scenario));
    if (parsed) {
      valid.push({
        id: rec.id,
        name: rec.name,
        createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
        scenario: parsed,
      });
    }
  }
  return valid;
}

export function saveSavedScenarios(entries: readonly SavedScenarioEntry[]): void {
  saveSetting(SAVED_SCENARIOS_KEY, entries);
}
