import { afterEach, describe, expect, it } from 'vitest';
import { setCollisionMap } from '../../../core/constants';
import { CollisionFlag } from '../../../rs/collision/CollisionFlag';
import type { CollisionMap } from '../../../rs/collision/WalkabilityAnalyzer';
import type { SimulationState } from '../../../types/simulation';
import {
  buildLosRegionMeshes3D,
  computeNpcLosMask,
  computePlayerLosMask,
  resolveNpcLosRange,
  resolvePlayerDynamicLosProfile,
} from '../dynamicLineOfSight';

function createTestCollisionMap(walls: Map<string, number> = new Map()): CollisionMap {
  const sizeX = 64;
  const sizeY = 64;
  const flags = new Int32Array(sizeX * sizeY);
  return {
    sizeX,
    sizeY,
    flags,
    getFlag: (x: number, y: number) =>
      x < 0 || y < 0 || x >= sizeX || y >= sizeY ? -1 : flags[x + y * sizeX] | (walls.get(`${x},${y}`) ?? 0),
    hasFlag: (x: number, y: number, flag: number) =>
      x >= 0 && y >= 0 && x < sizeX && y < sizeY && ((flags[x + y * sizeX] | (walls.get(`${x},${y}`) ?? 0)) & flag) !== 0,
    flag(x: number, y: number, flag: number): void {
      if (x >= 0 && x < sizeX && y >= 0 && y < sizeY) {
        flags[x + y * sizeX] |= flag;
      }
    },
    unflag(x: number, y: number, flag: number): void {
      if (x >= 0 && x < sizeX && y >= 0 && y < sizeY) {
        flags[x + y * sizeX] &= ~flag;
      }
    },
  };
}

afterEach(() => {
  setCollisionMap(createTestCollisionMap());
});

function makeSimState(overrides?: {
  weapon?: number;
  attackRange?: number;
  attackSpeed?: number;
  selectedAttackStyleIndex?: number;
  selectedSpell?: string | null;
  spellbook?: 'standard' | 'ancient' | 'arceuus';
  myopia?: 1 | 2 | 3;
}): Pick<
  SimulationState,
  'equipmentStats' | 'playerEquipment' | 'selectedAttackStyleIndex' | 'playerCombatSupplies' | 'encounter'
> {
  return {
    equipmentStats: {
      attackStab: 0,
      attackSlash: 0,
      attackCrush: 0,
      attackMagic: 0,
      attackRanged: 100,
      defenceStab: 0,
      defenceSlash: 0,
      defenceCrush: 0,
      defenceMagic: 0,
      defenceRanged: 0,
      meleeStrength: 0,
      rangedStrength: 0,
      magicDamage: 0,
      prayer: 0,
      attackSpeed: overrides?.attackSpeed ?? 5,
      attackRange: overrides?.attackRange ?? 10,
    },
    playerEquipment: { weapon: overrides?.weapon ?? 20997 }, // Twisted bow
    selectedAttackStyleIndex: overrides?.selectedAttackStyleIndex ?? 1, // Rapid
    playerCombatSupplies: {
      spellbook: overrides?.spellbook ?? 'ancient',
      selectedSpell: overrides?.selectedSpell ?? null,
      equippedAmmo: null,
      quiverAmmo: null,
      blowpipe: null,
      runePouch: null,
    },
    encounter: overrides?.myopia
      ? ({
          kind: 'sol_heredit',
          state: { modifiers: { myopia: overrides.myopia } },
        } as unknown as SimulationState['encounter'])
      : ({ kind: 'inferno', state: {} } as unknown as SimulationState['encounter']),
  };
}

describe('Dynamic Line of Sight', () => {
  it('resolves player weapon range, Myopia reduction, manual cast immunity, halberd diagonal reach, and manual override', () => {
    // Twisted bow (base 10) on Rapid, no Myopia
    expect(resolvePlayerDynamicLosProfile(makeSimState(), null, 0)).toEqual({
      range: 10,
      meleeReach: 'cardinal',
      myopiaTier: 0,
    });

    // Colosseum Myopia I/II/III reduces ranged weapon range by 2/4/6
    expect(resolvePlayerDynamicLosProfile(makeSimState({ myopia: 1 }), null, 0)).toEqual({
      range: 8,
      meleeReach: 'cardinal',
      myopiaTier: 1,
    });
    expect(resolvePlayerDynamicLosProfile(makeSimState({ myopia: 3 }), null, 0)).toEqual({
      range: 4,
      meleeReach: 'cardinal',
      myopiaTier: 3,
    });

    // Armed manual cast stays at 10 tiles even under Myopia III
    expect(resolvePlayerDynamicLosProfile(makeSimState({ myopia: 3 }), 'Ice Barrage', 0)).toEqual({
      range: 10,
      meleeReach: 'cardinal',
      myopiaTier: 3,
    });

    // Noxious halberd (29796, polearm range 2) under Myopia I drops to range 1 with diagonal reach
    expect(
      resolvePlayerDynamicLosProfile(
        makeSimState({ weapon: 29796, attackRange: 2, selectedAttackStyleIndex: 0, myopia: 1 }),
        null,
        0,
      ),
    ).toEqual({
      range: 1,
      meleeReach: 'diagonal',
      myopiaTier: 1,
    });

    // Manual override beats auto range
    expect(resolvePlayerDynamicLosProfile(makeSimState({ myopia: 3 }), null, 7)).toEqual({
      range: 7,
      meleeReach: 'cardinal',
      myopiaTier: 3,
    });
  });

  it('resolves authentic Colosseum and Inferno NPC attack ranges and ignores inert actors', () => {
    expect(resolveNpcLosRange({ npcTypeId: 12817, alive: true })).toBe(15); // Javelin Colossus
    expect(resolveNpcLosRange({ npcTypeId: 12818, alive: true })).toBe(15); // Manticore
    expect(resolveNpcLosRange({ npcTypeId: 12811, alive: true })).toBe(10); // Serpent Shaman
    expect(resolveNpcLosRange({ npcTypeId: 12814, alive: true })).toBe(1); // Warband Archer
    expect(resolveNpcLosRange({ npcTypeId: 7692, alive: true })).toBe(4); // Inferno Bat
    expect(resolveNpcLosRange({ npcTypeId: 7698, alive: true })).toBe(15); // Inferno Ranger
    expect(resolveNpcLosRange({ npcTypeId: 7709, alive: true })).toBeNull(); // Inferno Pillar
    expect(resolveNpcLosRange({ npcTypeId: 12826, alive: true })).toBeNull(); // Solarflare
    expect(resolveNpcLosRange({ npcTypeId: 12818, alive: false })).toBeNull(); // Dead NPC
    expect(resolveNpcLosRange({ npcTypeId: 12818, alive: true, untargetable: true })).toBeNull();
  });

  it('blocks player and NPC line of sight behind a pillar and builds outer-perimeter boundary meshes', () => {
    const walls = new Map<string, number>();
    // Place a 2x2 projectile-blocking pillar at (10, 10)..(11, 11)
    for (let x = 10; x <= 11; x++) {
      for (let y = 10; y <= 11; y++) {
        walls.set(`${x},${y}`, CollisionFlag.OBJECT | CollisionFlag.OBJECT_PROJECTILE_BLOCKER);
      }
    }
    const map = createTestCollisionMap(walls);
    setCollisionMap(map);

    const bounds = { minX: 0, maxX: 19, minY: 0, maxY: 19 };
    const drawable = (x: number, y: number) => (map.getFlag(x, y) & CollisionFlag.OBJECT_PROJECTILE_BLOCKER) === 0;

    // Player west of pillar at (8, 10) with range 6 cannot see tile (13, 10) directly behind the pillar
    const playerMask = computePlayerLosMask(8, 10, 6, 'cardinal', bounds, drawable);
    const hasPlayerTile = (x: number, y: number) => playerMask.cells[(y - bounds.minY) * playerMask.width + (x - bounds.minX)] === 1;
    expect(hasPlayerTile(8, 10)).toBe(true);
    expect(hasPlayerTile(9, 10)).toBe(true);
    expect(hasPlayerTile(10, 10)).toBe(false); // pillar itself
    expect(hasPlayerTile(13, 10)).toBe(false); // occluded behind pillar

    // 3x3 Manticore east of pillar at (12, 9) with range 15 cannot see tile (8, 10) directly behind the pillar
    const npcMask = computeNpcLosMask([{ x: 12, y: 9, size: 3, range: 15 }], bounds, drawable);
    const hasNpcTile = (x: number, y: number) => npcMask.cells[(y - bounds.minY) * npcMask.width + (x - bounds.minX)] === 1;
    expect(hasNpcTile(12, 9)).toBe(false); // under NPC footprint
    expect(hasNpcTile(8, 10)).toBe(false); // safespotted behind pillar
    expect(hasNpcTile(8, 14)).toBe(true); // exposed clearly north of pillar

    // Build 3D meshes for a simple 2x2 mask -> 4 fill tiles (24 verts) and 8 outer perimeter edges (48 verts)
    const boxCells = new Uint8Array(16);
    boxCells[1 * 4 + 1] = 1;
    boxCells[1 * 4 + 2] = 1;
    boxCells[2 * 4 + 1] = 1;
    boxCells[2 * 4 + 2] = 1;
    const meshes = buildLosRegionMeshes3D({
      meshIdPrefix: 'dlos-player',
      mask: { bounds: { minX: 0, maxX: 3, minY: 0, maxY: 3 }, width: 4, height: 4, cells: boxCells, count: 4 },
      cornerHeight: () => 0,
      edgeHeights: () => [0, 0],
      hslColor: 1234,
      fillOpacity: 0.12,
      outlineOpacity: 0.85,
      lineWidth: 0.04,
      zIndex: 11,
    });
    expect(meshes).toHaveLength(2);
    expect(meshes[0].meshId).toBe('dlos-player-fill');
    expect(meshes[0].animated).toBe(true);
    expect(meshes[0].contentsRevision).toBeGreaterThan(0);
    expect(meshes[0].positions.length).toBe(4 * 6 * 3);
    expect(meshes[1].meshId).toBe('dlos-player-outline');
    expect(meshes[1].positions.length).toBe(8 * 6 * 3); // 8 outer edges only, no interior seams
  });
});
