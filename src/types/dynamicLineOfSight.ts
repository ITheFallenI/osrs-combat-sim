/**
 * Dynamic Line of Sight plugin, modeled after RuneLite Plugin Hub's `dynamic-line-of-sight`
 * by Maximuis94. Presentation-only overlay: computes player and NPC line-of-sight tiles using
 * Scim.GG's authoritative collision map, weapon/style/spell range, and Fortis Colosseum Myopia
 * rules without altering simulation state or replays.
 */
export interface DynamicLineOfSightOptions {
  /** Show the player's own dynamic line of sight from their true tile. */
  readonly showPlayerLos: boolean;
  /** Show the hovered NPC's line of sight when your cursor is over a mob. */
  readonly showHoverNpcLos: boolean;
  /** Preview your own weapon + Myopia line of sight from the hovered floor tile. */
  readonly showHoverTileLos: boolean;
  /** Show combined LoS for all living ranged/magic hostile NPCs at once. */
  readonly showNpcLos: boolean;
  /** `0` = auto from equipped weapon, attack style, active spell, and Myopia tier; `1–15` = manual override. */
  readonly rangeOverride: number;
  /** `#rrggbb` outline/fill color for the player's own LoS. */
  readonly playerColor: string;
  /** `#rrggbb` outline/fill color when previewing LoS from a hovered ground tile. */
  readonly hoverColor: string;
  /** `#rrggbb` outline/fill color for hovered or all ranged/magic NPCs' LoS. */
  readonly npcColor: string;
  /** Ground fill opacity `0–0.6` (`0` = perimeter outline only). */
  readonly fillOpacity: number;
  /** Perimeter outline thickness on the shared `0.5–10` UI scale (`× 0.02` world units in 3D). */
  readonly outlineWidth: number;
}

export const DYNAMIC_LOS_RANGE_MIN = 0;
export const DYNAMIC_LOS_RANGE_MAX = 15;
export const DYNAMIC_LOS_FILL_OPACITY_MAX = 0.6;
export const DYNAMIC_LOS_WIDTH_MIN = 0.5;
export const DYNAMIC_LOS_WIDTH_MAX = 10;
export const DYNAMIC_LOS_WIDTH_STEP = 0.5;

export const DEFAULT_DYNAMIC_LOS_OPTIONS: DynamicLineOfSightOptions = {
  showPlayerLos: true,
  showHoverNpcLos: true,
  showHoverTileLos: false,
  showNpcLos: false,
  rangeOverride: 0,
  playerColor: '#00e5ff',
  hoverColor: '#aeea00',
  npcColor: '#ff5252',
  fillOpacity: 0.12,
  outlineWidth: 2,
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function parseHexColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value) ? value.toLowerCase() : fallback;
}

export function clampDynamicLosRange(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DYNAMIC_LOS_OPTIONS.rangeOverride;
  return Math.max(DYNAMIC_LOS_RANGE_MIN, Math.min(DYNAMIC_LOS_RANGE_MAX, Math.round(value)));
}

export function clampDynamicLosFillOpacity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DYNAMIC_LOS_OPTIONS.fillOpacity;
  return Math.max(0, Math.min(DYNAMIC_LOS_FILL_OPACITY_MAX, value));
}

export function clampDynamicLosWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DYNAMIC_LOS_OPTIONS.outlineWidth;
  return Math.max(DYNAMIC_LOS_WIDTH_MIN, Math.min(DYNAMIC_LOS_WIDTH_MAX, value));
}

export function parseDynamicLineOfSightOptions(value: unknown): DynamicLineOfSightOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const readBool = (key: 'showPlayerLos' | 'showHoverNpcLos' | 'showHoverTileLos' | 'showNpcLos'): boolean =>
    typeof source[key] === 'boolean' ? (source[key] as boolean) : DEFAULT_DYNAMIC_LOS_OPTIONS[key];

  return {
    showPlayerLos: readBool('showPlayerLos'),
    showHoverNpcLos: readBool('showHoverNpcLos'),
    showHoverTileLos: readBool('showHoverTileLos'),
    showNpcLos: readBool('showNpcLos'),
    rangeOverride:
      typeof source.rangeOverride === 'number'
        ? clampDynamicLosRange(source.rangeOverride)
        : DEFAULT_DYNAMIC_LOS_OPTIONS.rangeOverride,
    playerColor: parseHexColor(source.playerColor, DEFAULT_DYNAMIC_LOS_OPTIONS.playerColor),
    hoverColor: parseHexColor(source.hoverColor, DEFAULT_DYNAMIC_LOS_OPTIONS.hoverColor),
    npcColor: parseHexColor(source.npcColor, DEFAULT_DYNAMIC_LOS_OPTIONS.npcColor),
    fillOpacity:
      typeof source.fillOpacity === 'number'
        ? clampDynamicLosFillOpacity(source.fillOpacity)
        : DEFAULT_DYNAMIC_LOS_OPTIONS.fillOpacity,
    outlineWidth:
      typeof source.outlineWidth === 'number'
        ? clampDynamicLosWidth(source.outlineWidth)
        : DEFAULT_DYNAMIC_LOS_OPTIONS.outlineWidth,
  };
}
