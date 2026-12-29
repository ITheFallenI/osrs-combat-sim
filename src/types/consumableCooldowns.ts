import { ITEM_ACTIONS } from '../data/itemEffects';
import type { CombatTimers, CooldownTrackState } from './playerState';

/**
 * Consumable Cooldowns plugin, modeled after RuneLite Plugin Hub's `consumable-cooldowns`
 * by Copy Pasta. Displays live tick cooldown badges on food, combo food, potions, surge potions,
 * and saturated heart items inside the inventory panel.
 */
export interface ConsumableCooldownsOptions {
  /** Show cooldown on standard food items (`cooldownTracks.food`). */
  readonly showFood: boolean;
  /** Show cooldown on combo foods like karambwans (`cooldownTracks.combo_food`). */
  readonly showComboFood: boolean;
  /** Show cooldown on potions, surge potions, and saturated heart. */
  readonly showPotions: boolean;
  /** Display tick counts (`3`, `2`, `1`) instead of seconds (`1.8s`). */
  readonly showTicks: boolean;
  /** `#rrggbb` color of the cooldown text badge. */
  readonly textColor: string;
}

export const DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS: ConsumableCooldownsOptions = {
  showFood: true,
  showComboFood: true,
  showPotions: true,
  showTicks: true,
  textColor: '#ffca28',
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function parseConsumableCooldownsOptions(value: unknown): ConsumableCooldownsOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    showFood:
      typeof source.showFood === 'boolean' ? source.showFood : DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showFood,
    showComboFood:
      typeof source.showComboFood === 'boolean'
        ? source.showComboFood
        : DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showComboFood,
    showPotions:
      typeof source.showPotions === 'boolean' ? source.showPotions : DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showPotions,
    showTicks:
      typeof source.showTicks === 'boolean' ? source.showTicks : DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showTicks,
    textColor:
      typeof source.textColor === 'string' && HEX_COLOR_RE.test(source.textColor)
        ? source.textColor.toLowerCase()
        : DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.textColor,
  };
}

export interface ItemCooldownDisplay {
  /** Remaining ticks until this item can be consumed again. */
  readonly ticks: number;
  /** Compact formatted string for the inventory slot badge. */
  readonly label: string;
  /** Ratio `0..1` of remaining cooldown for subtle slot dimming. */
  readonly ratio: number;
}

/** Formats tick count cleanly for an inventory slot (`3` or `1.8s`, or `m:ss` for long timers). */
export function formatCooldownBadge(ticks: number, showTicks: boolean): string {
  const safeTicks = Math.max(0, Math.ceil(ticks));
  if (safeTicks === 0) return '';
  if (safeTicks >= 100) {
    const totalSec = Math.ceil(safeTicks * 0.6);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }
  if (showTicks) return `${safeTicks}`;
  const secs = safeTicks * 0.6;
  return secs >= 10 ? `${Math.ceil(secs)}s` : `${secs.toFixed(1)}s`;
}

/**
 * Resolves the active cooldown (if any) for an inventory item ID from the live simulation state.
 * Checks item-specific long cooldowns (saturated heart, surge potion) as well as shared track
 * cooldowns (`food`, `combo_food`, `potion`).
 */
export function resolveInventoryItemCooldown(
  itemId: number,
  cooldownTracks: CooldownTrackState | undefined,
  combatTimers: CombatTimers | undefined,
  options: ConsumableCooldownsOptions,
): ItemCooldownDisplay | null {
  const action = ITEM_ACTIONS[itemId];
  if (!action) return null;

  let remainingTicks = 0;
  let maxTicks = Math.max(1, action.delayTicks ?? 3);

  // Check item-specific long cooldowns first (saturated heart / surge potion).
  if (options.showPotions && combatTimers) {
    const isHeart = action.effects.some((e) => e.op === 'saturated_heart');
    if (isHeart && combatTimers.saturatedHeartCooldownTicks > 0) {
      remainingTicks = Math.max(remainingTicks, combatTimers.saturatedHeartCooldownTicks);
      maxTicks = Math.max(maxTicks, 500);
    }
    const isSurge = action.effects.some((e) => e.op === 'surge');
    if (isSurge && combatTimers.surgePotionCooldownTicks > 0) {
      remainingTicks = Math.max(remainingTicks, combatTimers.surgePotionCooldownTicks);
      maxTicks = Math.max(maxTicks, 500);
    }
  }

  // Check shared consumable tracks (`food`, `combo_food`, `potion`).
  if (cooldownTracks) {
    const track = action.track;
    const trackEnabled =
      (track === 'food' && options.showFood) ||
      (track === 'combo_food' && options.showComboFood) ||
      (track === 'potion' && options.showPotions);
    if (trackEnabled) {
      const trackTicks = cooldownTracks[track] ?? 0;
      if (trackTicks > remainingTicks) {
        remainingTicks = trackTicks;
        maxTicks = Math.max(1, action.delayTicks ?? 3);
      }
    }
  }

  if (remainingTicks <= 0) return null;

  return {
    ticks: remainingTicks,
    label: formatCooldownBadge(remainingTicks, options.showTicks),
    ratio: Math.max(0, Math.min(1, remainingTicks / maxTicks)),
  };
}
