import { isUnderNpcRaw } from '../../core/combat/distance';
import type { NpcSnapshot } from '../../types/simulation';
import { type LosTileMask, resolveNpcLosRange } from './dynamicLineOfSight';
import type { TileGridBounds } from './tileGridMesh';

export interface RadiusRingSource {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly radius: number;
}

/**
 * Computes a union mask of Chebyshev range rings around one or more NPCs' `size × size`
 * footprints (excluding tiles underneath the NPC itself, and clipped to drawable arena tiles).
 */
export function computeNpcRadiusMask(
  sources: readonly RadiusRingSource[],
  bounds: TileGridBounds,
  isTileDrawable: (x: number, y: number) => boolean,
): LosTileMask {
  const width = bounds.maxX - bounds.minX + 1;
  const height = bounds.maxY - bounds.minY + 1;
  const cells = new Uint8Array(width * height);
  let count = 0;

  for (const src of sources) {
    if (src.radius <= 0) continue;
    const minX = Math.max(bounds.minX, src.x - src.radius);
    const maxX = Math.min(bounds.maxX, src.x + src.size - 1 + src.radius);
    const minY = Math.max(bounds.minY, src.y - src.radius);
    const maxY = Math.min(bounds.maxY, src.y + src.size - 1 + src.radius);

    for (let y = minY; y <= maxY; y++) {
      const rowOffset = (y - bounds.minY) * width;
      for (let x = minX; x <= maxX; x++) {
        const idx = rowOffset + (x - bounds.minX);
        if (cells[idx] === 1) continue;
        if (isUnderNpcRaw(x, y, src.x, src.y, src.size)) continue;
        if (!isTileDrawable(x, y)) continue;
        cells[idx] = 1;
        count++;
      }
    }
  }

  return { bounds, width, height, cells, count };
}

/** Resolves the attack-range radius for a combat NPC (or null for non-combat/scenery actors). */
export function resolveNpcAttackRadius(npc: NpcSnapshot): number | null {
  return resolveNpcLosRange(npc, null);
}
