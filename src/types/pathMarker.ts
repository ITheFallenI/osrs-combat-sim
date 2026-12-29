/**
 * Path Marker plugin, modeled after RuneLite Plugin Hub's `path-marker` by GeChallengeM.
 * Draws the tile-by-tile path the player will walk to their current destination or hovered tile.
 */
export interface PathMarkerOptions {
  /** Highlight the tiles along the player's current destination path. */
  readonly showDestinationPath: boolean;
  /** Preview the path from the player's true tile to the hovered ground tile. */
  readonly showHoveredPath: boolean;
  /** `#rrggbb` color for the destination path. */
  readonly destinationColor: string;
  /** `#rrggbb` color for the hovered cursor path preview. */
  readonly hoveredColor: string;
  /** Tile fill opacity `0–0.6`. */
  readonly fillOpacity: number;
  /** Outline thickness on the shared `0.5–10` UI scale. */
  readonly outlineWidth: number;
}

export const PATH_MARKER_FILL_MAX = 0.6;
export const PATH_MARKER_WIDTH_MIN = 0.5;
export const PATH_MARKER_WIDTH_MAX = 10;
export const PATH_MARKER_WIDTH_STEP = 0.5;

export const DEFAULT_PATH_MARKER_OPTIONS: PathMarkerOptions = {
  showDestinationPath: true,
  showHoveredPath: false,
  destinationColor: '#26c6da',
  hoveredColor: '#ffee58',
  fillOpacity: 0.16,
  outlineWidth: 2,
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function parseHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value) ? value.toLowerCase() : fallback;
}

export function clampPathMarkerFill(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PATH_MARKER_OPTIONS.fillOpacity;
  return Math.max(0, Math.min(PATH_MARKER_FILL_MAX, value));
}

export function clampPathMarkerWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PATH_MARKER_OPTIONS.outlineWidth;
  return Math.max(PATH_MARKER_WIDTH_MIN, Math.min(PATH_MARKER_WIDTH_MAX, value));
}

export function parsePathMarkerOptions(value: unknown): PathMarkerOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    showDestinationPath:
      typeof source.showDestinationPath === 'boolean'
        ? source.showDestinationPath
        : DEFAULT_PATH_MARKER_OPTIONS.showDestinationPath,
    showHoveredPath:
      typeof source.showHoveredPath === 'boolean'
        ? source.showHoveredPath
        : DEFAULT_PATH_MARKER_OPTIONS.showHoveredPath,
    destinationColor: parseHex(source.destinationColor, DEFAULT_PATH_MARKER_OPTIONS.destinationColor),
    hoveredColor: parseHex(source.hoveredColor, DEFAULT_PATH_MARKER_OPTIONS.hoveredColor),
    fillOpacity:
      typeof source.fillOpacity === 'number'
        ? clampPathMarkerFill(source.fillOpacity)
        : DEFAULT_PATH_MARKER_OPTIONS.fillOpacity,
    outlineWidth:
      typeof source.outlineWidth === 'number'
        ? clampPathMarkerWidth(source.outlineWidth)
        : DEFAULT_PATH_MARKER_OPTIONS.outlineWidth,
  };
}
