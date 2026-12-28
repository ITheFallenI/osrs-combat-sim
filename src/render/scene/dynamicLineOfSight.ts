import type { MeleeReach } from '../../core/combat/attackTypes';
import { hasAttackReach, isUnderNpcRaw } from '../../core/combat/distance';
import { getFormulaStyle, getPlayerEffectiveCombatParams } from '../../core/combat/weaponCombatData';
import { DEFAULT_SPELL_ATTACK_RANGE } from '../../data/spellCatalog';
import { findWeaponCategoryKey, resolveActiveSpell } from '../../types/attackStyles';
import type { NpcSnapshot, SimulationState } from '../../types/simulation';
import { type NpcMesh3DCommand, nextContentsRevision } from '../core/commands';
import { GROUND_DECAL_DEPTH_BIAS } from '../graphics/sceneObjectTypes';
import type { TileGridBounds } from './tileGridMesh';

const LOS_FILL_HEIGHT_OFFSET = 0.008;
const LOS_OUTLINE_HEIGHT_OFFSET = 0.013;

export interface PlayerDynamicLosProfile {
  readonly range: number;
  readonly meleeReach: MeleeReach;
  readonly myopiaTier: number;
}

/**
 * Resolves the player's live attack range and melee reach from equipped weapon, attack style,
 * active autocast / manual spell, and Fortis Colosseum Myopia tier — matching
 * `resolvePlayerAttackParams` and `ColosseumModifierRules`.
 */
export function resolvePlayerDynamicLosProfile(
  simulationState: Pick<
    SimulationState,
    'equipmentStats' | 'playerEquipment' | 'selectedAttackStyleIndex' | 'playerCombatSupplies' | 'encounter'
  >,
  manualCastSpell: string | null | undefined,
  rangeOverride: number,
): PlayerDynamicLosProfile {
  const myopiaTier =
    simulationState.encounter.kind === 'sol_heredit' ? (simulationState.encounter.state.modifiers.myopia ?? 0) : 0;

  if (rangeOverride > 0) {
    return { range: Math.max(1, Math.min(15, Math.round(rangeOverride))), meleeReach: 'cardinal', myopiaTier };
  }

  // Manual casts use the 10-tile spell reach and are unaffected by Myopia (OSRS Wiki / ColosseumModifierRules).
  if (manualCastSpell) {
    return { range: DEFAULT_SPELL_ATTACK_RANGE, meleeReach: 'cardinal', myopiaTier };
  }

  const params = getPlayerEffectiveCombatParams({
    equipmentStats: simulationState.equipmentStats,
    equipment: simulationState.playerEquipment,
    selectedAttackStyleIndex: simulationState.selectedAttackStyleIndex,
    combatSupplies: simulationState.playerCombatSupplies,
  });

  if (myopiaTier > 0) {
    const weapon = simulationState.playerEquipment.weapon;
    const style = getFormulaStyle(weapon, simulationState.selectedAttackStyleIndex);
    const spell = resolveActiveSpell({
      weaponId: weapon,
      selectedStyleIndex: simulationState.selectedAttackStyleIndex,
      selectedSpell: simulationState.playerCombatSupplies.selectedSpell,
      spellbook: simulationState.playerCombatSupplies.spellbook,
    });
    const reduced = Math.max(1, params.attackRange - 2 * myopiaTier);
    if (style === 'ranged' || style === 'magic' || spell) {
      return { range: reduced, meleeReach: 'cardinal', myopiaTier };
    }
    if (findWeaponCategoryKey(weapon) === 'polearm') {
      return { range: reduced, meleeReach: 'diagonal', myopiaTier };
    }
  }

  return { range: params.attackRange, meleeReach: 'cardinal', myopiaTier };
}

/**
 * Authoritative NPC attack ranges by OSRS NPC type ID.
 * `null` marks non-combat scenery / modifier actors that never have a combat line of sight.
 */
const NPC_LOS_RANGE_BY_TYPE_ID: Readonly<Record<number, number | null>> = {
  // Fortis Colosseum
  12817: 15, // Javelin Colossus
  12818: 15, // Manticore
  12819: 15, // Shockwave Colossus
  12811: 10, // Serpent Shaman
  12810: 1, // Jaguar Warrior
  12812: 1, // Minotaur
  12813: 1, // Minotaur (Red Flag)
  12814: 1, // Fremennik Warband Archer
  12815: 1, // Fremennik Warband Seer
  12816: 1, // Fremennik Warband Berserker
  12821: 1, // Sol Heredit
  12823: null, // Bees!
  12824: null, // Beam crystal
  12825: null, // Healing totem
  12826: null, // Solarflare
  12827: null, // Seated Sol
  // The Inferno & Fight Caves
  7698: 15, // Jal-Xil (Inferno Ranger)
  7702: 16, // Jal-Xil (Zuk set Ranger)
  7699: 15, // Jal-Zek (Inferno Mager)
  7703: 15, // Jal-Zek (Zuk set Mager)
  7693: 15, // Jal-Ak (Blob)
  7694: 15, // Jal-AkRek-Ket (Mage bloblet)
  7695: 15, // Jal-AkRek-Xil (Range bloblet)
  7696: 1, // Jal-AkRek-Mej (Melee bloblet)
  7692: 4, // Jal-MejRah (Bat)
  7697: 1, // Jal-ImKot (Meleer)
  7691: 1, // Jal-Nib (Nibbler)
  7700: 15, // JalTok-Jad (Inferno)
  7704: 15, // JalTok-Jad (Zuk)
  7706: 15, // TzKal-Zuk
  7701: 1, // Yt-HurKot (Jad healer)
  7705: 1, // Yt-HurKot (Zuk Jad healer)
  7708: 1, // Jal-MejJak (Zuk healer)
  7709: null, // Inferno rocky pillar
  7707: null, // Ancestral Glyph shield
  3127: 15, // TzTok-Jad (Fight Caves)
  // Other ranged bosses
  2042: 15, // Zulrah (Ranged)
  2043: 15, // Zulrah (Melee)
  2044: 15, // Zulrah (Magic)
};

/**
 * Resolves an NPC's attack range for LoS visualization.
 * Returns `null` for dead, hidden, untargetable, or inert non-combat actors.
 */
export function resolveNpcLosRange(
  npc: Pick<NpcSnapshot, 'npcTypeId' | 'alive' | 'hidden' | 'untargetable'>,
  fallbackRange: number | null = 10,
): number | null {
  if (!npc.alive || npc.hidden || npc.untargetable) return null;
  if (Object.hasOwn(NPC_LOS_RANGE_BY_TYPE_ID, npc.npcTypeId)) {
    return NPC_LOS_RANGE_BY_TYPE_ID[npc.npcTypeId] ?? null;
  }
  return fallbackRange;
}

export interface LosTileMask {
  readonly bounds: TileGridBounds;
  readonly width: number;
  readonly height: number;
  /** Row-major `(y - bounds.minY) * width + (x - bounds.minX)`, `1` = tile is in LoS. */
  readonly cells: Uint8Array;
  readonly count: number;
}

/**
 * Computes every arena tile within `bounds` that the player standing at `(originX, originY)`
 * can attack with `range` and `meleeReach` under OSRS collision rules.
 */
export function computePlayerLosMask(
  originX: number,
  originY: number,
  range: number,
  meleeReach: MeleeReach,
  bounds: TileGridBounds,
  isTileDrawable: (x: number, y: number) => boolean,
): LosTileMask {
  const width = bounds.maxX - bounds.minX + 1;
  const height = bounds.maxY - bounds.minY + 1;
  const cells = new Uint8Array(Math.max(0, width * height));
  if (width <= 0 || height <= 0 || range <= 0) {
    return { bounds, width, height, cells, count: 0 };
  }

  const scanMinX = Math.max(bounds.minX, originX - range);
  const scanMaxX = Math.min(bounds.maxX, originX + range);
  const scanMinY = Math.max(bounds.minY, originY - range);
  const scanMaxY = Math.min(bounds.maxY, originY + range);

  let count = 0;
  for (let y = scanMinY; y <= scanMaxY; y++) {
    const rowOffset = (y - bounds.minY) * width;
    for (let x = scanMinX; x <= scanMaxX; x++) {
      if (!isTileDrawable(x, y)) continue;
      if (hasAttackReach(originX, originY, x, y, 1, range, meleeReach)) {
        cells[rowOffset + (x - bounds.minX)] = 1;
        count++;
      }
    }
  }
  return { bounds, width, height, cells, count };
}

/**
 * Computes every arena tile within `bounds` from which a player would be in attack reach of
 * the given NPC(s) — tracing target-to-attacker exactly as `hasNpcAttackReach` does.
 */
export function computeNpcLosMask(
  npcs: ReadonlyArray<{ readonly x: number; readonly y: number; readonly size: number; readonly range: number }>,
  bounds: TileGridBounds,
  isTileDrawable: (x: number, y: number) => boolean,
): LosTileMask {
  const width = bounds.maxX - bounds.minX + 1;
  const height = bounds.maxY - bounds.minY + 1;
  const cells = new Uint8Array(Math.max(0, width * height));
  if (width <= 0 || height <= 0 || npcs.length === 0) {
    return { bounds, width, height, cells, count: 0 };
  }

  let count = 0;
  for (const npc of npcs) {
    if (npc.range <= 0) continue;
    const size = Math.max(1, npc.size);
    const scanMinX = Math.max(bounds.minX, npc.x - npc.range);
    const scanMaxX = Math.min(bounds.maxX, npc.x + size - 1 + npc.range);
    const scanMinY = Math.max(bounds.minY, npc.y - npc.range);
    const scanMaxY = Math.min(bounds.maxY, npc.y + size - 1 + npc.range);

    for (let y = scanMinY; y <= scanMaxY; y++) {
      const rowOffset = (y - bounds.minY) * width;
      for (let x = scanMinX; x <= scanMaxX; x++) {
        const idx = rowOffset + (x - bounds.minX);
        if (cells[idx] === 1) continue;
        if (!isTileDrawable(x, y)) continue;
        if (isUnderNpcRaw(x, y, npc.x, npc.y, size)) continue;
        if (hasAttackReach(x, y, npc.x, npc.y, size, npc.range)) {
          cells[idx] = 1;
          count++;
        }
      }
    }
  }
  return { bounds, width, height, cells, count };
}

export interface LosRegionMeshInput {
  readonly meshIdPrefix: string;
  readonly mask: LosTileMask;
  readonly cornerHeight: (gx: number, gy: number) => number;
  readonly edgeHeights: (ax: number, ay: number, bx: number, by: number) => readonly [number, number];
  readonly hslColor: number;
  readonly fillOpacity: number;
  readonly outlineOpacity: number;
  readonly lineWidth: number;
  readonly zIndex: number;
}

const IDENTITY_MATRIX = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/**
 * Builds up to two batched terrain-following ground decal meshes for a LoS region:
 * 1. Translucent tile fill covering every tile in `mask` (when `fillOpacity > 0`).
 * 2. Crisp outer-perimeter outline along only the boundary edges separating in-LoS tiles
 *    from out-of-LoS tiles, avoiding interior grid clutter.
 */
export function buildLosRegionMeshes3D(input: LosRegionMeshInput): NpcMesh3DCommand[] {
  const { mask, cornerHeight, edgeHeights, hslColor, fillOpacity, outlineOpacity, lineWidth, zIndex, meshIdPrefix } =
    input;
  if (mask.count === 0) return [];

  const { bounds, width, height, cells } = mask;
  const commands: NpcMesh3DCommand[] = [];

  const hasCell = (x: number, y: number): boolean => {
    if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) return false;
    return cells[(y - bounds.minY) * width + (x - bounds.minX)] === 1;
  };

  // 1. Batched ground fill (2 triangles per active tile)
  if (fillOpacity > 0) {
    const vertexCount = mask.count * 6;
    const positions = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    let v = 0;
    const pushVert = (x: number, y: number, z: number) => {
      const i = v * 3;
      positions[i] = x;
      positions[i + 1] = y;
      positions[i + 2] = z;
      normals[i + 2] = 1;
      v++;
    };

    for (let dy = 0; dy < height; dy++) {
      const y = bounds.minY + dy;
      const rowOffset = dy * width;
      for (let dx = 0; dx < width; dx++) {
        if (cells[rowOffset + dx] !== 1) continue;
        const x = bounds.minX + dx;
        const sw = cornerHeight(x, y) + LOS_FILL_HEIGHT_OFFSET;
        const se = cornerHeight(x + 1, y) + LOS_FILL_HEIGHT_OFFSET;
        const ne = cornerHeight(x + 1, y + 1) + LOS_FILL_HEIGHT_OFFSET;
        const nw = cornerHeight(x, y + 1) + LOS_FILL_HEIGHT_OFFSET;
        pushVert(x, y, sw);
        pushVert(x + 1, y, se);
        pushVert(x + 1, y + 1, ne);
        pushVert(x, y, sw);
        pushVert(x + 1, y + 1, ne);
        pushVert(x, y + 1, nw);
      }
    }

    commands.push({
      kind: 'mesh3d',
      meshId: `${meshIdPrefix}-fill`,
      materialId: 'tile-outline',
      animated: true,
      contentsRevision: nextContentsRevision(),
      cullFace: 'none',
      modelMatrix: IDENTITY_MATRIX,
      positions,
      normals,
      perVertexHslColors: new Float32Array(vertexCount).fill(hslColor),
      perVertexAlphas: new Float32Array(vertexCount).fill(Math.min(1, fillOpacity)),
      blend: 'normal',
      depth: 'read',
      depthBias: GROUND_DECAL_DEPTH_BIAS,
      transparentOrder: 'first',
      zIndex,
    });
  }

  // 2. Outer perimeter boundary outline (1 quad per boundary edge)
  if (outlineOpacity > 0 && lineWidth > 0 && lineWidth < 1) {
    // Collect boundary segments first so we size the typed arrays once.
    const segments: number[] = [];
    for (let dy = 0; dy < height; dy++) {
      const y = bounds.minY + dy;
      const rowOffset = dy * width;
      for (let dx = 0; dx < width; dx++) {
        if (cells[rowOffset + dx] !== 1) continue;
        const x = bounds.minX + dx;
        // South edge (x, y) -> (x+1, y)
        if (!hasCell(x, y - 1)) segments.push(x, y, x + 1, y, 0);
        // North edge (x, y+1) -> (x+1, y+1)
        if (!hasCell(x, y + 1)) segments.push(x, y + 1, x + 1, y + 1, 1);
        // West edge (x, y) -> (x, y+1)
        if (!hasCell(x - 1, y)) segments.push(x, y, x, y + 1, 2);
        // East edge (x+1, y) -> (x+1, y+1)
        if (!hasCell(x + 1, y)) segments.push(x + 1, y, x + 1, y + 1, 3);
      }
    }

    const segCount = segments.length / 5;
    if (segCount > 0) {
      const vertexCount = segCount * 6;
      const positions = new Float32Array(vertexCount * 3);
      const normals = new Float32Array(vertexCount * 3);
      const hw = lineWidth / 2;
      let v = 0;

      const pushVert = (x: number, y: number, z: number) => {
        const i = v * 3;
        positions[i] = x;
        positions[i + 1] = y;
        positions[i + 2] = z;
        normals[i + 2] = 1;
        v++;
      };
      const pushQuad = (
        ax: number,
        ay: number,
        az: number,
        bx: number,
        by: number,
        bz: number,
        cx: number,
        cy: number,
        cz: number,
        dx: number,
        dy: number,
        dz: number,
      ) => {
        pushVert(ax, ay, az);
        pushVert(bx, by, bz);
        pushVert(cx, cy, cz);
        pushVert(ax, ay, az);
        pushVert(cx, cy, cz);
        pushVert(dx, dy, dz);
      };

      for (let i = 0; i < segments.length; i += 5) {
        const ax = segments[i];
        const ay = segments[i + 1];
        const bx = segments[i + 2];
        const by = segments[i + 3];
        const dir = segments[i + 4];
        const [zaRaw, zbRaw] = edgeHeights(ax, ay, bx, by);
        const za = zaRaw + LOS_OUTLINE_HEIGHT_OFFSET;
        const zb = zbRaw + LOS_OUTLINE_HEIGHT_OFFSET;

        if (dir === 0 || dir === 1) {
          // Horizontal (east-west) boundary edge, extended slightly at ends to close corners neatly.
          pushQuad(ax - hw, ay - hw, za, bx + hw, by - hw, zb, bx + hw, by + hw, zb, ax - hw, ay + hw, za);
        } else {
          // Vertical (north-south) boundary edge.
          pushQuad(ax - hw, ay - hw, za, ax + hw, ay - hw, za, bx + hw, by + hw, zb, bx - hw, by + hw, zb);
        }
      }

      commands.push({
        kind: 'mesh3d',
        meshId: `${meshIdPrefix}-outline`,
        materialId: 'tile-outline',
        animated: true,
        contentsRevision: nextContentsRevision(),
        cullFace: 'none',
        modelMatrix: IDENTITY_MATRIX,
        positions,
        normals,
        perVertexHslColors: new Float32Array(vertexCount).fill(hslColor),
        perVertexAlphas: new Float32Array(vertexCount).fill(Math.min(1, outlineOpacity)),
        blend: 'normal',
        depth: 'read',
        depthBias: GROUND_DECAL_DEPTH_BIAS,
        transparentOrder: 'first',
        zIndex: zIndex + 0.5,
      });
    }
  }

  return commands;
}
