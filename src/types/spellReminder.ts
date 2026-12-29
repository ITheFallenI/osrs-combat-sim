import type { InfoBoxData } from '../components/InfoBox/infoboxTypes';
import { formatTicksToClock } from '../components/InfoBox/timerFormat';
import { THRALL_VARIANTS, type ThrallKind } from '../core/thralls/thrallData';
import type { NpcSnapshot, SimulationState } from './simulation';

/**
 * Spell Reminder plugin, modeled after RuneLite Plugin Hub's `thrall-helper` (Spell Reminder
 * by PortAGuy and InfernoStats) and `markofdarknesshelper` (Mark of Darkness Helper by
 * Nick2bad4u and Salverrs).
 */
export interface SpellReminderOptions {
  /** Show a live countdown infobox while your summoned thrall is active. */
  readonly showThrallTimer: boolean;
  /** Show a reminder box when on Arceuus in combat with no active thrall. */
  readonly remindThrall: boolean;
  /** Show a reminder box when Death Charge is off cooldown and inactive on Arceuus. */
  readonly remindDeathCharge: boolean;
  /** Show a reminder box when Mark of Darkness is inactive on Arceuus. */
  readonly remindMarkOfDarkness: boolean;
}

export const DEFAULT_SPELL_REMINDER_OPTIONS: SpellReminderOptions = {
  showThrallTimer: true,
  remindThrall: true,
  remindDeathCharge: true,
  remindMarkOfDarkness: true,
};

export function parseSpellReminderOptions(value: unknown): SpellReminderOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    showThrallTimer:
      typeof source.showThrallTimer === 'boolean'
        ? source.showThrallTimer
        : DEFAULT_SPELL_REMINDER_OPTIONS.showThrallTimer,
    remindThrall:
      typeof source.remindThrall === 'boolean' ? source.remindThrall : DEFAULT_SPELL_REMINDER_OPTIONS.remindThrall,
    remindDeathCharge:
      typeof source.remindDeathCharge === 'boolean'
        ? source.remindDeathCharge
        : DEFAULT_SPELL_REMINDER_OPTIONS.remindDeathCharge,
    remindMarkOfDarkness:
      typeof source.remindMarkOfDarkness === 'boolean'
        ? source.remindMarkOfDarkness
        : DEFAULT_SPELL_REMINDER_OPTIONS.remindMarkOfDarkness,
  };
}

const THRALL_SPRITE_BY_KIND: Readonly<Record<ThrallKind, string>> = {
  ghost: '/assets/ui/packs/pack-vanilla/spells/arceuus_spell/ressurect_greater_ghost.png',
  skeleton: '/assets/ui/packs/pack-vanilla/spells/arceuus_spell/ressurect_greater_skeleton.png',
  zombie: '/assets/ui/packs/pack-vanilla/spells/arceuus_spell/ressurect_greater_zombie.png',
};

const THRALL_TYPE_ID_TO_KIND: ReadonlyMap<number, ThrallKind> = new Map(
  THRALL_VARIANTS.map((variant) => [variant.npcTypeId, variant.kind]),
);

function findPlayerThrall(npcs: readonly NpcSnapshot[]): NpcSnapshot | undefined {
  return npcs.find((npc) => npc.alive && npc.archetypeId === 'arceuus_thrall' && npc.ownerId === 'player');
}

/** Builds active Thrall timer and Arceuus buff recast reminder infoboxes. */
export function selectSpellReminderInfoboxes(
  state: SimulationState,
  options: SpellReminderOptions | null | undefined,
): InfoBoxData[] {
  if (!options) return [];
  const boxes: InfoBoxData[] = [];
  const isLobby = state.encounter.kind === 'lobby';
  const onArceuus = state.playerCombatSupplies.spellbook === 'arceuus';

  const activeThrall = findPlayerThrall(state.npcs);
  if (activeThrall && activeThrall.despawnTick !== undefined) {
    const remaining = Math.max(0, activeThrall.despawnTick - state.currentTick);
    if (options.showThrallTimer && remaining > 0) {
      const kind = THRALL_TYPE_ID_TO_KIND.get(activeThrall.npcTypeId) ?? 'ghost';
      const clock = formatTicksToClock(remaining);
      boxes.push({
        id: 'spell-reminder-thrall-active',
        spriteUrl: THRALL_SPRITE_BY_KIND[kind],
        text: clock,
        textColor: remaining <= 10 ? '#ffb74d' : '#ffffff',
        ticksRemaining: remaining,
        sampledAtTick: state.currentTick,
        tooltipTitle: 'Active Thrall',
        tooltipDetail: `${remaining} ticks (${clock}) remaining before thrall returns`,
      });
    }
  } else if (
    options.remindThrall &&
    !isLobby &&
    onArceuus &&
    state.isAlive &&
    state.combatTimers.resurrectCooldownTicks <= 0
  ) {
    boxes.push({
      id: 'spell-reminder-thrall-recast',
      spriteUrl: '/assets/ui/packs/pack-vanilla/spells/arceuus_spell/ressurect_greater_ghost_disabled.png',
      text: 'Cast',
      textColor: '#ff7043',
      tooltipTitle: 'Thrall Reminder',
      tooltipDetail: 'No active thrall — recast Resurrect Thrall',
    });
  }

  if (
    options.remindDeathCharge &&
    !isLobby &&
    onArceuus &&
    state.isAlive &&
    state.combatTimers.deathChargeActiveTicks <= 0 &&
    state.combatTimers.deathChargeCooldownTicks <= 0
  ) {
    boxes.push({
      id: 'spell-reminder-death-charge',
      spriteUrl: '/assets/ui/packs/pack-vanilla/spells/arceuus_spell/death_charge_disabled.png',
      text: 'Ready',
      textColor: '#ffd54f',
      tooltipTitle: 'Death Charge Ready',
      tooltipDetail: 'Death Charge is off cooldown and ready to cast',
    });
  }

  if (
    options.remindMarkOfDarkness &&
    !isLobby &&
    onArceuus &&
    state.isAlive &&
    state.markOfDarknessTicksRemaining <= 0 &&
    state.combatTimers.markOfDarknessCooldownTicks <= 0
  ) {
    boxes.push({
      id: 'spell-reminder-mark-of-darkness',
      spriteUrl: '/assets/ui/packs/pack-vanilla/spells/arceuus_spell/mark_of_darkness_disabled.png',
      text: 'Cast',
      textColor: '#ce93d8',
      tooltipTitle: 'Mark of Darkness',
      tooltipDetail: 'Mark of Darkness is inactive — recast for demonbane bonus',
    });
  }

  return boxes;
}
