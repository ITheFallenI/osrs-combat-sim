/**
 * Radius Markers plugin, modeled after RuneLite Plugin Hub's `radius-markers` by Skretzo.
 * Draws attack-range, melee-range, and custom Chebyshev distance rings around living NPCs.
 */
export interface RadiusMarkersOptions {
  /** Draw each living combat NPC's attack-range ring. */
  readonly showAttackRange: boolean;
  /** Draw the 1-tile melee threat perimeter around living combat NPCs. */
  readonly showMeleeRange: boolean;
  /** Restrict rings to your active combat target (`attackTarget` / `lastAttackTarget`). */
  readonly onlyTarget: boolean;
  /** Optional custom Chebyshev ring radius (`0 = off`, `1–15 = tiles outside footprint`). */
  readonly customRadius: number;
  /** `#rrggbb` color for attack-range rings. */
  readonly attackColor: string;
  /** `#rrggbb` color for melee-range rings. */
  readonly meleeColor: string;
  /** `#rrggbb` color for custom-radius rings. */
  readonly customColor: string;
  /** Ground fill opacity `0–0.6` (`0` = outline ring only). */
  readonly fillOpacity: number;
  /** Perimeter outline thickness on the shared `0.5–10` UI scale. */
  readonly outlineWidth: number;
}

export const RADIUS_MARKER_CUSTOM_MIN = 0;
export const RADIUS_MARKER_CUSTOM_MAX = 15;
export const RADIUS_MARKER_FILL_MAX = 0.6;
export const RADIUS_MARKER_WIDTH_MIN = 0.5;
export const RADIUS_MARKER_WIDTH_MAX = 10;
export const RADIUS_MARKER_WIDTH_STEP = 0.5;

export const DEFAULT_RADIUS_MARKERS_OPTIONS: RadiusMarkersOptions = {
  showAttackRange: true,
  showMeleeRange: false,
  onlyTarget: false,
  customRadius: 0,
  attackColor: '#ff7043',
  meleeColor: '#ef5350',
  customColor: '#ab47bc',
  fillOpacity: 0.05,
  outlineWidth: 2,
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function parseHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value) ? value.toLowerCase() : fallback;
}

export function clampRadiusMarkerCustom(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_RADIUS_MARKERS_OPTIONS.customRadius;
  return Math.max(RADIUS_MARKER_CUSTOM_MIN, Math.min(RADIUS_MARKER_CUSTOM_MAX, Math.round(value)));
}

export function clampRadiusMarkerFill(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_RADIUS_MARKERS_OPTIONS.fillOpacity;
  return Math.max(0, Math.min(RADIUS_MARKER_FILL_MAX, value));
}

export function clampRadiusMarkerWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_RADIUS_MARKERS_OPTIONS.outlineWidth;
  return Math.max(RADIUS_MARKER_WIDTH_MIN, Math.min(RADIUS_MARKER_WIDTH_MAX, value));
}

export function parseRadiusMarkersOptions(value: unknown): RadiusMarkersOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    showAttackRange:
      typeof source.showAttackRange === 'boolean'
        ? source.showAttackRange
        : DEFAULT_RADIUS_MARKERS_OPTIONS.showAttackRange,
    showMeleeRange:
      typeof source.showMeleeRange === 'boolean'
        ? source.showMeleeRange
        : DEFAULT_RADIUS_MARKERS_OPTIONS.showMeleeRange,
    onlyTarget:
      typeof source.onlyTarget === 'boolean' ? source.onlyTarget : DEFAULT_RADIUS_MARKERS_OPTIONS.onlyTarget,
    customRadius:
      typeof source.customRadius === 'number'
        ? clampRadiusMarkerCustom(source.customRadius)
        : DEFAULT_RADIUS_MARKERS_OPTIONS.customRadius,
    attackColor: parseHex(source.attackColor, DEFAULT_RADIUS_MARKERS_OPTIONS.attackColor),
    meleeColor: parseHex(source.meleeColor, DEFAULT_RADIUS_MARKERS_OPTIONS.meleeColor),
    customColor: parseHex(source.customColor, DEFAULT_RADIUS_MARKERS_OPTIONS.customColor),
    fillOpacity:
      typeof source.fillOpacity === 'number'
        ? clampRadiusMarkerFill(source.fillOpacity)
        : DEFAULT_RADIUS_MARKERS_OPTIONS.fillOpacity,
    outlineWidth:
      typeof source.outlineWidth === 'number'
        ? clampRadiusMarkerWidth(source.outlineWidth)
        : DEFAULT_RADIUS_MARKERS_OPTIONS.outlineWidth,
  };
}
