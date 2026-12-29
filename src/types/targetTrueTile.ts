import type { NpcSnapshot, SimulationState } from './simulation';

/**
 * Target True Tile plugin, modeled after RuneLite Plugin Hub's `target-true-tile` by Notloc.
 * Highlights the true-tile footprint of the NPC the player is currently targeting.
 */
export interface TargetTrueTileOptions {
  /** `#rrggbb` color of the target NPC's true-tile outline and optional fill. */
  readonly color: string;
  /** Ground fill opacity `0–0.6` (`0` = outline only). */
  readonly fillOpacity: number;
  /** Outline thickness on the shared `0.5–10` UI scale. */
  readonly outlineWidth: number;
  /** Keep highlighting the last attacked NPC (while alive) if you click away to move or eat. */
  readonly keepLastTarget: boolean;
  /** Draw only L-shaped corners around the footprint instead of a full closed box. */
  readonly cornersOnly: boolean;
}

export const TARGET_TRUE_TILE_FILL_MAX = 0.6;
export const TARGET_TRUE_TILE_WIDTH_MIN = 0.5;
export const TARGET_TRUE_TILE_WIDTH_MAX = 10;
export const TARGET_TRUE_TILE_WIDTH_STEP = 0.5;

export const DEFAULT_TARGET_TRUE_TILE_OPTIONS: TargetTrueTileOptions = {
  color: '#ff4081',
  fillOpacity: 0.14,
  outlineWidth: 2,
  keepLastTarget: true,
  cornersOnly: false,
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function clampTargetTrueTileFill(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TARGET_TRUE_TILE_OPTIONS.fillOpacity;
  return Math.max(0, Math.min(TARGET_TRUE_TILE_FILL_MAX, value));
}

export function clampTargetTrueTileWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TARGET_TRUE_TILE_OPTIONS.outlineWidth;
  return Math.max(TARGET_TRUE_TILE_WIDTH_MIN, Math.min(TARGET_TRUE_TILE_WIDTH_MAX, value));
}

export function parseTargetTrueTileOptions(value: unknown): TargetTrueTileOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    color:
      typeof source.color === 'string' && HEX_COLOR_RE.test(source.color)
        ? source.color.toLowerCase()
        : DEFAULT_TARGET_TRUE_TILE_OPTIONS.color,
    fillOpacity:
      typeof source.fillOpacity === 'number'
        ? clampTargetTrueTileFill(source.fillOpacity)
        : DEFAULT_TARGET_TRUE_TILE_OPTIONS.fillOpacity,
    outlineWidth:
      typeof source.outlineWidth === 'number'
        ? clampTargetTrueTileWidth(source.outlineWidth)
        : DEFAULT_TARGET_TRUE_TILE_OPTIONS.outlineWidth,
    keepLastTarget:
      typeof source.keepLastTarget === 'boolean'
        ? source.keepLastTarget
        : DEFAULT_TARGET_TRUE_TILE_OPTIONS.keepLastTarget,
    cornersOnly:
      typeof source.cornersOnly === 'boolean' ? source.cornersOnly : DEFAULT_TARGET_TRUE_TILE_OPTIONS.cornersOnly,
  };
}

/** Resolves the living target NPC to outline, or null if none matches. */
export function resolveTargetTrueTileNpc(
  state: Pick<SimulationState, 'npcs' | 'attackTarget' | 'lastAttackTarget'>,
  options: TargetTrueTileOptions,
): NpcSnapshot | null {
  const targetId = state.attackTarget ?? (options.keepLastTarget ? state.lastAttackTarget : null);
  if (!targetId) return null;
  const npc = state.npcs.find((n) => n.id === targetId);
  if (!npc || !npc.alive || npc.hidden || npc.untargetable) return null;
  return npc;
}
