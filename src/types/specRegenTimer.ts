import type { InfoBoxData } from '../components/InfoBox/infoboxTypes';
import { formatTicksToClock } from '../components/InfoBox/timerFormat';
import { MINIMAP } from '../resourcePack';
import type { SpecialAttackState } from './playerState';

/**
 * Spec Regen Timer plugin, modeled after RuneLite Plugin Hub's `spec-regen-timer` by Bram91.
 * Shows special attack regeneration countdowns on the special orb tooltip and optional infobox.
 */
export interface SpecRegenTimerOptions {
  /** Show time until the next +10% special attack regeneration tick. */
  readonly showNextRegen: boolean;
  /** Show total time remaining until 100% special attack energy. */
  readonly showFullRegen: boolean;
  /** Also show a countdown infobox while special attack energy is below 100%. */
  readonly showInfobox: boolean;
}

export const DEFAULT_SPEC_REGEN_TIMER_OPTIONS: SpecRegenTimerOptions = {
  showNextRegen: true,
  showFullRegen: true,
  showInfobox: false,
};

export function parseSpecRegenTimerOptions(value: unknown): SpecRegenTimerOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    showNextRegen:
      typeof source.showNextRegen === 'boolean'
        ? source.showNextRegen
        : DEFAULT_SPEC_REGEN_TIMER_OPTIONS.showNextRegen,
    showFullRegen:
      typeof source.showFullRegen === 'boolean'
        ? source.showFullRegen
        : DEFAULT_SPEC_REGEN_TIMER_OPTIONS.showFullRegen,
    showInfobox:
      typeof source.showInfobox === 'boolean' ? source.showInfobox : DEFAULT_SPEC_REGEN_TIMER_OPTIONS.showInfobox,
  };
}

export interface SpecRegenTiming {
  /** Ticks per +10% cycle (25 with Lightbearer, 50 standard). */
  readonly cycleTicks: number;
  /** Ticks remaining until the next +10% energy step (0 when already 100%). */
  readonly ticksToNext: number;
  /** Ticks remaining until full 100% energy (0 when already 100%). */
  readonly ticksToFull: number;
}

/**
 * Computes exact regeneration timing from `SpecialAttackState`.
 * `regenTickCounter` counts down to the next +10% step (50 ticks standard, 25 with Lightbearer).
 */
export function computeSpecRegenTiming(specialAttack: SpecialAttackState): SpecRegenTiming {
  const cycleTicks = specialAttack.lightbearerEquipped ? 25 : 50;
  const energy = Math.max(0, Math.min(100, specialAttack.energy));
  if (energy >= 100) {
    return { cycleTicks, ticksToNext: 0, ticksToFull: 0 };
  }

  const missingSteps = Math.ceil((100 - energy) / 10);
  const ticksToNext = Math.max(1, Math.min(cycleTicks, Math.ceil(specialAttack.regenTickCounter || cycleTicks)));
  const ticksToFull = ticksToNext + Math.max(0, missingSteps - 1) * cycleTicks;
  return { cycleTicks, ticksToNext, ticksToFull };
}

/** Formats ticks cleanly as `18s` or `1:12` for tooltip & infobox display. */
export function formatSpecRegenTime(ticks: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ticks * 0.6));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Optional infobox showing countdown to the next +10% special attack regen. */
export function selectSpecRegenInfobox(
  specialAttack: SpecialAttackState,
  currentTick: number,
  options: SpecRegenTimerOptions | null | undefined,
): InfoBoxData | null {
  if (!options?.showInfobox) return null;
  const timing = computeSpecRegenTiming(specialAttack);
  if (timing.ticksToNext <= 0) return null;

  const nextClock = formatTicksToClock(timing.ticksToNext);
  const fullClock = formatSpecRegenTime(timing.ticksToFull);
  return {
    id: 'spec-regen-timer',
    spriteUrl: MINIMAP.orbSpecialIcon,
    text: formatSpecRegenTime(timing.ticksToNext),
    ticksRemaining: timing.ticksToNext,
    sampledAtTick: currentTick,
    tooltipTitle: 'Special Attack Regen',
    tooltipDetail: `Next +10% in ${nextClock} · Full 100% in ${fullClock}${specialAttack.lightbearerEquipped ? ' (Lightbearer)' : ''}`,
  };
}
