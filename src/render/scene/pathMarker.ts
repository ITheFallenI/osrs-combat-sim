import { findPath } from '../../core/pathfinder';
import type { Coordinate } from '../../types/simulation';
import type { LosTileMask } from './dynamicLineOfSight';
import type { TileGridBounds } from './tileGridMesh';

/**
 * Computes the tile-by-tile path from `start` to `end` using Scim.GG's authoritative BFS
 * pathfinder (`findPath`), excluding the player's current starting tile.
 */
export function computePathTiles(start: Coordinate, end: Coordinate | null): Coordinate[] {
  if (!end) return [];
  if (start[0] === end[0] && start[1] === end[1]) return [];
  const raw = findPath(start, end);
  if (raw.length === 0) return [];
  // Exclude start if present at index 0.
  const first = raw[0];
  if (first && first[0] === start[0] && first[1] === start[1]) {
    return raw.slice(1);
  }
  return raw;
}

/** Converts an array of path coordinates into a `LosMask` compatible with `buildLosRegionMeshes3D`. */
export function buildPathMask(tiles: readonly Coordinate[], bounds: TileGridBounds): LosTileMask {
  const width = bounds.maxX - bounds.minX + 1;
  const height = bounds.maxY - bounds.minY + 1;
  const cells = new Uint8Array(width * height);
  let count = 0;

  for (const [x, y] of tiles) {
    if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY) continue;
    const idx = (y - bounds.minY) * width + (x - bounds.minX);
    if (cells[idx] === 0) {
      cells[idx] = 1;
      count++;
    }
  }

  return { bounds, width, height, cells, count };
}
