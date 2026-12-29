import type { InfoBoxData } from '../components/InfoBox/infoboxTypes';
import { formatTicksToClock } from '../components/InfoBox/timerFormat';
import { isSolHereditSnapshot } from '../core/encounters/snapshot';
import { colosseumRunState } from '../encounters/colosseum/waves/snapshot';
import type { SimulationState } from './simulation';

/**
 * Fortis Colosseum Helper plugin, modeled after RuneLite Plugin Hub's `fortis-colosseum`
 * by LlemonDuck. Encounter-scoped to `sol_heredit` (Fortis Colosseum waves 1-12 + Sol Heredit).
 */
export interface ColosseumHelperOptions {
  /** Show a live countdown infobox until the wave's `T+66` gate reinforcements spawn. */
  readonly showReinforcementTimer: boolean;
  /** Display the reinforcement countdown in game ticks (`66t`) instead of seconds (`0:40`). */
  readonly reinforcementInTicks: boolean;
  /** Show a Doom stack warning infobox while Doom stacks are above zero. */
  readonly showDoomCounter: boolean;
  /** Show a prominent infobox alert when Sol Heredit demands an equipment grapple. */
  readonly showSolGrappleAlert: boolean;
}

export const DEFAULT_COLOSSEUM_HELPER_OPTIONS: ColosseumHelperOptions = {
  showReinforcementTimer: true,
  reinforcementInTicks: true,
  showDoomCounter: true,
  showSolGrappleAlert: true,
};

export function parseColosseumHelperOptions(value: unknown): ColosseumHelperOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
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
    showSolGrappleAlert:
      typeof source.showSolGrappleAlert === 'boolean'
        ? source.showSolGrappleAlert
        : DEFAULT_COLOSSEUM_HELPER_OPTIONS.showSolGrappleAlert,
  };
}

const DOOM_LIMIT_BY_TIER: Readonly<Record<number, number>> = { 1: 15, 2: 10, 3: 5 };

/** Builds Fortis Colosseum helper infoboxes from live/replayed Colosseum state. */
export function selectColosseumHelperInfoboxes(
  state: SimulationState,
  options: ColosseumHelperOptions | null | undefined,
): InfoBoxData[] {
  if (!options || !isSolHereditSnapshot(state.encounter)) return [];
  const sol = state.encounter.state;
  const run = colosseumRunState(sol);
  const boxes: InfoBoxData[] = [];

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

  if (options.showSolGrappleAlert && sol.grapple) {
    const ticksLeft = Math.max(0, sol.grapple.resolveTick - state.currentTick);
    const slotLabel = sol.grapple.slot.replace(/^\w/, (c) => c.toUpperCase());
    boxes.push({
      id: 'colosseum-sol-grapple',
      spriteUrl: '/assets/encounters/modifier-relentless.png',
      text: `${slotLabel} ${ticksLeft}t`,
      textColor: ticksLeft <= 2 ? '#ff5252' : '#ffd54f',
      tooltipTitle: 'Sol Heredit Grapple',
      tooltipDetail: `Unequip ${slotLabel} within ${ticksLeft} ticks ("${sol.grapple.taunt}")`,
    });
  }

  return boxes;
}
