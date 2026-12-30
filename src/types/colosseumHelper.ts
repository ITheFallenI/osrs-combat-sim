import type { InfoBoxData } from '../components/InfoBox/infoboxTypes';
import { formatTicksToClock } from '../components/InfoBox/timerFormat';
import { isSolHereditSnapshot } from '../core/encounters/snapshot';
import { colosseumRunState } from '../encounters/colosseum/waves/snapshot';
import type { SimulationState } from './simulation';

/**
 * Sol Survivor / Fortis Colosseum Helper plugin, modeled after RuneLite Plugin Hub's
 * `sol-survivor` by stefanws0 and `fortis-colosseum` by LlemonDuck. Encounter-scoped to
 * `sol_heredit` (Fortis Colosseum waves 1-12 + Sol Heredit). Strictly RuneLite-legal HUD
 * overlays only (no Sol Heredit grapple/equipment unequip alerts).
 */
export interface ColosseumHelperOptions {
  /** Show a live wave elapsed tick counter (`W6 14t`), matching Sol Survivor's wave tick counter. */
  readonly showWaveTickCounter: boolean;
  /** Show a live countdown infobox until the wave's `T+66` gate reinforcements spawn. */
  readonly showReinforcementTimer: boolean;
  /** Display the reinforcement countdown in game ticks (`66t`) instead of seconds (`0:40`). */
  readonly reinforcementInTicks: boolean;
  /** Show a Doom stack counter infobox while Doom is active. */
  readonly showDoomCounter: boolean;
  /** Show a retrospective off-prayer mistake count for the current Colosseum wave. */
  readonly showMistakeCounter: boolean;
}

export const DEFAULT_COLOSSEUM_HELPER_OPTIONS: ColosseumHelperOptions = {
  showWaveTickCounter: true,
  showReinforcementTimer: true,
  reinforcementInTicks: true,
  showDoomCounter: true,
  showMistakeCounter: true,
};

export function parseColosseumHelperOptions(value: unknown): ColosseumHelperOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    showWaveTickCounter:
      typeof source.showWaveTickCounter === 'boolean'
        ? source.showWaveTickCounter
        : DEFAULT_COLOSSEUM_HELPER_OPTIONS.showWaveTickCounter,
    showReinforcementTimer:
      typeof source.showReinforcementTimer === 'boolean'
        ? source.showReinforcementTimer
        : DEFAULT_COLOSSEUM_HELPER_OPTIONS.showReinforcementTimer,
    reinforcementInTicks:
      typeof source.reinforcementInTicks === 'boolean'
        ? source.reinforcementInTicks
        : DEFAULT_COLOSSEUM_HELPER_OPTIONS.reinforcementInTicks,
    showDoomCounter:
      typeof source.showDoomCounter === 'boolean'
        ? source.showDoomCounter
        : DEFAULT_COLOSSEUM_HELPER_OPTIONS.showDoomCounter,
    showMistakeCounter:
      typeof source.showMistakeCounter === 'boolean'
        ? source.showMistakeCounter
        : DEFAULT_COLOSSEUM_HELPER_OPTIONS.showMistakeCounter,
  };
}

const DOOM_LIMIT_BY_TIER: Readonly<Record<number, number>> = { 1: 15, 2: 10, 3: 5 };

/** Builds RuneLite-legal Sol Survivor / Fortis Colosseum infoboxes from live/replayed Colosseum state. */
export function selectColosseumHelperInfoboxes(
  state: SimulationState,
  options: ColosseumHelperOptions | null | undefined,
): InfoBoxData[] {
  if (!options || !isSolHereditSnapshot(state.encounter)) return [];
  const sol = state.encounter.state;
  const run = colosseumRunState(sol);
  const boxes: InfoBoxData[] = [];

  if (options.showWaveTickCounter && run.stage === 'wave' && run.waveStartTick !== null) {
    const elapsed = Math.max(0, state.currentTick - run.waveStartTick);
    const clock = formatTicksToClock(elapsed);
    boxes.push({
      id: 'colosseum-wave-ticks',
      spriteUrl: '/assets/encounters/modifier-relentless.png',
      text: `W${run.wave} ${elapsed}t`,
      textColor: '#e8e8e8',
      tooltipTitle: `Sol Survivor · Wave ${run.wave}`,
      tooltipDetail: `Elapsed: ${elapsed} ticks (${clock})`,
    });
  }

  if (options.showReinforcementTimer && run.stage === 'wave' && run.reinforcementTick !== null) {
    const remaining = Math.max(0, run.reinforcementTick - state.currentTick);
    if (remaining > 0) {
      const clock = formatTicksToClock(remaining);
      const color = remaining <= 5 ? '#ff5252' : remaining <= 15 ? '#ffb74d' : '#ffffff';
      boxes.push({
        id: 'colosseum-reinforcements',
        spriteUrl: '/assets/encounters/modifier-dynamic-duo.png',
        text: options.reinforcementInTicks ? `${remaining}t` : clock,
        textColor: color,
        ...(options.reinforcementInTicks ? {} : { ticksRemaining: remaining, sampledAtTick: state.currentTick }),
        tooltipTitle: 'Reinforcements',
        tooltipDetail: `Wave ${run.wave} gate reinforcements in ${remaining} ticks (${clock})`,
      });
    }
  }

  if (options.showDoomCounter && (sol.modifiers.doom ?? 0) > 0) {
    const doomTier = sol.modifiers.doom ?? 0;
    const cap = DOOM_LIMIT_BY_TIER[doomTier] ?? 15;
    const stacks = sol.doomStacks;
    const nearDeath = stacks >= cap - 1;
    const warn = stacks >= Math.ceil(cap * 0.6);
    boxes.push({
      id: 'colosseum-doom-stacks',
      spriteUrl: '/assets/encounters/modifier-doom.png',
      text: `${stacks}/${cap}`,
      textColor: nearDeath ? '#ff5252' : warn ? '#ffb74d' : '#e0e0e0',
      tooltipTitle: `Doom ${'I'.repeat(Math.min(3, Math.max(1, doomTier)))}`,
      tooltipDetail: `${stacks} of ${cap} stacks (death at ${cap})`,
    });
  }

  if (options.showMistakeCounter && Array.isArray(state.damageHistory)) {
    const waveFloor = run.stage === 'wave' && run.waveStartTick !== null ? run.waveStartTick : 0;
    const mistakes = state.damageHistory.filter(
      (entry) => entry.targetId === 'player' && entry.tick >= waveFloor && entry.prayedCorrectly === false,
    );
    if (mistakes.length > 0) {
      const totalDmg = mistakes.reduce((sum, entry) => sum + entry.effectiveDamage, 0);
      const last = mistakes[mistakes.length - 1]!;
      boxes.push({
        id: 'colosseum-mistakes',
        spriteUrl: '/assets/encounters/modifier-blasphemy.png',
        text: `${mistakes.length} miss`,
        textColor: mistakes.length >= 3 ? '#ff5252' : '#ffb74d',
        tooltipTitle: 'Sol Survivor · Mistakes',
        tooltipDetail: `${mistakes.length} off-prayer hit${mistakes.length === 1 ? '' : 's'} (${totalDmg} dmg) · Last: ${last.source} (${last.effectiveDamage})`,
      });
    }
  }

  return boxes;
}
