/**
 * Monster HP Percentage plugin, modeled after RuneLite Plugin Hub's `monster-hp-percentage`
 * by Le Jeffe and `menuhp` (Monster Menu HP) by Ankou.
 */
export type MonsterHpFormat = 'percent' | 'hp' | 'both';
export type MonsterHpPlacement = 'above' | 'center' | 'bottom';

export interface MonsterHpPercentageOptions {
  /** Display format over the monster (`74%`, `412`, or `412 (74%)`). */
  readonly format: MonsterHpFormat;
  /** Include one decimal digit in percentage readouts (`74.2%`). */
  readonly showDecimals: boolean;
  /** Hide the overlay text while the monster is at 100% HP. */
  readonly hideFullHp: boolean;
  /** Shift text color from green -> yellow -> red as HP drops. */
  readonly colorByHp: boolean;
  /** Also show HP/% next to the monster's name in hover tooltips and right-click menus. */
  readonly showInMenu: boolean;
  /** Vertical anchor relative to the monster (`above`, `center`, or `bottom`). */
  readonly placement: MonsterHpPlacement;
}

export const MONSTER_HP_FORMATS: readonly { readonly value: MonsterHpFormat; readonly label: string }[] = [
  { value: 'percent', label: 'Percent' },
  { value: 'hp', label: 'Hitpoints' },
  { value: 'both', label: 'HP + %' },
];

export const MONSTER_HP_PLACEMENTS: readonly { readonly value: MonsterHpPlacement; readonly label: string }[] = [
  { value: 'above', label: 'Above bar' },
  { value: 'center', label: 'Center' },
  { value: 'bottom', label: 'Bottom' },
];

export const DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS: MonsterHpPercentageOptions = {
  format: 'percent',
  showDecimals: false,
  hideFullHp: false,
  colorByHp: true,
  showInMenu: true,
  placement: 'above',
};

export function parseMonsterHpPercentageOptions(value: unknown): MonsterHpPercentageOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const format =
    source.format === 'percent' || source.format === 'hp' || source.format === 'both'
      ? source.format
      : DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.format;
  const placement =
    source.placement === 'above' || source.placement === 'center' || source.placement === 'bottom'
      ? source.placement
      : DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.placement;

  return {
    format,
    showDecimals:
      typeof source.showDecimals === 'boolean'
        ? source.showDecimals
        : DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.showDecimals,
    hideFullHp:
      typeof source.hideFullHp === 'boolean' ? source.hideFullHp : DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.hideFullHp,
    colorByHp:
      typeof source.colorByHp === 'boolean' ? source.colorByHp : DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.colorByHp,
    showInMenu:
      typeof source.showInMenu === 'boolean' ? source.showInMenu : DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.showInMenu,
    placement,
  };
}

/** Formats the monster's live HP label under `options`, or returns null if hidden. */
export function formatMonsterHpLabel(
  hp: number,
  maxHp: number,
  options: MonsterHpPercentageOptions,
): string | null {
  const cur = Math.max(0, Math.trunc(hp));
  const max = Math.max(1, Math.trunc(maxHp));
  if (cur <= 0) return null;
  if (options.hideFullHp && cur >= max) return null;

  const pct = (cur / max) * 100;
  const pctStr = options.showDecimals ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;

  if (options.format === 'hp') return `${cur}`;
  if (options.format === 'both') return `${cur} (${pctStr})`;
  return pctStr;
}

/** Dynamic green -> yellow -> red color for monster HP ratio, or crisp white when static. */
export function monsterHpTextColor(hp: number, maxHp: number, colorByHp: boolean): string {
  if (!colorByHp) return '#ffffff';
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  if (ratio > 0.5) {
    const t = (1 - ratio) * 2; // 0 at 100%, 1 at 50%
    const r = Math.round(70 + 185 * t);
    const g = 235;
    return `rgb(${r}, ${g}, 70)`;
  }
  const t = ratio * 2; // 1 at 50%, 0 at 0%
  const g = Math.round(65 + 170 * t);
  return `rgb(255, ${g}, 65)`;
}
