import { describe, expect, it } from 'vitest';
import { buildPathMask, computePathTiles } from '../../render/scene/pathMarker';
import { computeNpcRadiusMask } from '../../render/scene/radiusMarkers';
import {
  DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS,
  parseCustomHealthPercentages,
  resolveBossHealthMarkers,
} from '../bossHealthIndicators';
import { DEFAULT_COLOSSEUM_HELPER_OPTIONS, selectColosseumHelperInfoboxes } from '../colosseumHelper';
import {
  DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS,
  formatCooldownBadge,
  resolveInventoryItemCooldown,
} from '../consumableCooldowns';
import {
  DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS,
  formatMonsterHpLabel,
  monsterHpTextColor,
} from '../monsterHpPercentage';
import type { CombatTimers, CooldownTrackState } from '../playerState';
import type { NpcState, SimulationState } from '../simulation';
import {
  computeSpecRegenTiming,
  DEFAULT_SPEC_REGEN_TIMER_OPTIONS,
  formatSpecRegenTime,
  selectSpecRegenInfobox,
} from '../specRegenTimer';
import { DEFAULT_SPELL_REMINDER_OPTIONS, selectSpellReminderInfoboxes } from '../spellReminder';
import { DEFAULT_TARGET_TRUE_TILE_OPTIONS, resolveTargetTrueTileNpc } from '../targetTrueTile';

function makeNpc(overrides: Partial<NpcState> = {}): NpcState {
  return {
    id: 'npc-1',
    npcTypeId: 7706,
    archetypeId: 'zuk',
    role: 'boss',
    alive: true,
    position: [10, 10],
    previousPosition: [10, 10],
    facingAngle: 0,
    size: 3,
    hp: 900,
    maxHp: 1200,
    history: new Map(),
    ...overrides,
  };
}

const ZERO_TIMERS: CombatTimers = {
  saturatedHeartCooldownTicks: 0,
  surgePotionCooldownTicks: 0,
  markOfDarknessCooldownTicks: 0,
  markOfDarknessActiveTicks: 0,
  deathChargeCooldownTicks: 0,
  resurrectCooldownTicks: 0,
  deathChargeActiveTicks: 0,
  deathChargeProcsRemaining: 0,
  statBoostDecayTick: 100,
  statBoostDecayExtended: false,
  statRecoveryTick: 100,
  statDecayLocks: {},
  hpRegenTick: 100,
};

describe('Boss Health Indicators', () => {
  it('resolves verified TzKal-Zuk phase thresholds (600 / 480 / 240 HP)', () => {
    const markers = resolveBossHealthMarkers(
      { npcTypeId: 7706, maxHp: 1200 },
      DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS,
    );
    expect(markers.map((m) => [m.percent, m.label])).toEqual([
      [20, 'Healers (240)'],
      [40, 'Jad (480)'],
      [50, 'Timer (600)'],
    ]);
  });

  it('parses custom percentages, deduplicates, and merges without overlapping phase markers', () => {
    expect(parseCustomHealthPercentages('75%, 25, 50, 25, 0, 100, abc')).toEqual([25, 50, 75]);
    const markers = resolveBossHealthMarkers(
      { npcTypeId: 7706, maxHp: 1200 },
      { ...DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS, customPercentages: '50, 75' },
    );
    // 50% overlaps Zuk's Timer marker and is not duplicated; 75% is added.
    expect(markers.map((m) => m.percent)).toEqual([20, 40, 50, 75]);
  });

  it('omits boss phase thresholds while a shield bar is active, keeping custom markers', () => {
    const markers = resolveBossHealthMarkers(
      { npcTypeId: 14707, maxHp: 675, hudShieldBar: true, healthBarVitals: { hp: 400, maxHp: 500 } },
      { ...DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS, customPercentages: '20, 60' },
    );
    expect(markers.map((m) => m.percent)).toEqual([20, 60]);
  });
});

describe('Consumable Cooldowns', () => {
  const tracks: CooldownTrackState = { food: 3, combo_food: 2, potion: 1 };

  it('maps food, combo food, and potions to their authoritative tracks', () => {
    // 13441 = Anglerfish (food), 3144 = Cooked karambwan (combo_food), 6685 = Saradomin brew(4) (potion)
    expect(resolveInventoryItemCooldown(13441, tracks, ZERO_TIMERS, DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS)).toMatchObject({
      ticks: 3,
      label: '3',
    });
    expect(resolveInventoryItemCooldown(3144, tracks, ZERO_TIMERS, DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS)).toMatchObject({
      ticks: 2,
      label: '2',
    });
    expect(resolveInventoryItemCooldown(6685, tracks, ZERO_TIMERS, DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS)).toMatchObject({
      ticks: 1,
      label: '1',
    });
  });

  it('formats ticks vs seconds and long saturated-heart/surge cooldowns cleanly', () => {
    expect(formatCooldownBadge(3, false)).toBe('1.8s');
    expect(formatCooldownBadge(500, true)).toBe('5:00');
    const heart = resolveInventoryItemCooldown(
      27641, // Saturated heart
      { food: 0, combo_food: 0, potion: 0 },
      { ...ZERO_TIMERS, saturatedHeartCooldownTicks: 250 },
      DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS,
    );
    expect(heart).toMatchObject({ ticks: 250, label: '2:30' });
  });

  it('respects individual track visibility toggles', () => {
    expect(
      resolveInventoryItemCooldown(13441, tracks, ZERO_TIMERS, {
        ...DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS,
        showFood: false,
      }),
    ).toBeNull();
  });
});

describe('Sol Survivor / Fortis Colosseum Helper', () => {
  it('produces wave tick counter, reinforcement timer, Doom counter, and mistake count (never Sol grapple alerts)', () => {
    const state = {
      currentTick: 62,
      damageHistory: [
        {
          tick: 12,
          source: 'JavelinColossus',
          targetId: 'player',
          baseDamage: 32,
          attackType: 'range',
          activePrayer: null,
          prayedCorrectly: false,
          effectiveDamage: 32,
          hpBefore: 99,
          hpAfter: 67,
        },
      ],
      encounter: {
        kind: 'sol_heredit',
        state: {
          modifiers: { doom: 3 },
          doomStacks: 4,
          solarflareTiles: [],
          beeTiles: [],
          phase: 2,
          dangerTiles: [],
          beamTiles: [],
          beamFiredTiles: [],
          sandTiles: [],
          sandDespawning: false,
          grapple: { slot: 'gloves', taunt: "I'll crush your hands!", resolveTick: 64 },
          tripleHitTicks: [],
          crystalCount: 1,
          run: {
            startWave: 6,
            wave: 6,
            stage: 'wave',
            waveStartTick: 1,
            waveCompletedTick: null,
            reinforcementTick: 67,
            solControlTick: null,
            offer: null,
            picks: [],
          },
        },
        visuals: {},
      },
    } as unknown as SimulationState;

    const boxes = selectColosseumHelperInfoboxes(state, DEFAULT_COLOSSEUM_HELPER_OPTIONS);
    expect(boxes.map((b) => [b.id, b.text, b.textColor])).toEqual([
      ['colosseum-wave-ticks', 'W6 61t', '#e8e8e8'],
      ['colosseum-reinforcements', '5t', '#ff5252'],
      ['colosseum-doom-stacks', '4/5', '#ff5252'],
      ['colosseum-mistakes', '1 miss', '#ffb74d'],
    ]);
  });

  it('emits nothing outside Fortis Colosseum', () => {
    const state = { currentTick: 10, encounter: { kind: 'lobby', state: {}, visuals: {} } } as unknown as SimulationState;
    expect(selectColosseumHelperInfoboxes(state, DEFAULT_COLOSSEUM_HELPER_OPTIONS)).toEqual([]);
  });
});

describe('Monster HP Percentage', () => {
  it('formats percent, hp, both, decimals, and hideFullHp', () => {
    expect(formatMonsterHpLabel(75, 100, DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS)).toBe('75%');
    expect(formatMonsterHpLabel(751, 1000, { ...DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS, showDecimals: true })).toBe(
      '75.1%',
    );
    expect(formatMonsterHpLabel(75, 100, { ...DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS, format: 'hp' })).toBe('75');
    expect(formatMonsterHpLabel(75, 100, { ...DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS, format: 'both' })).toBe(
      '75 (75%)',
    );
    expect(formatMonsterHpLabel(100, 100, { ...DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS, hideFullHp: true })).toBeNull();
    expect(monsterHpTextColor(100, 100, false)).toBe('#ffffff');
    expect(monsterHpTextColor(100, 100, true)).toBe('rgb(70, 235, 70)');
    expect(monsterHpTextColor(0, 100, true)).toBe('rgb(255, 65, 65)');
  });
});

describe('Path Marker & Radius Markers', () => {
  it('computes BFS tile path excluding start and builds a mask', () => {
    const path = computePathTiles([10, 10], [13, 10]);
    expect(path).toEqual([
      [11, 10],
      [12, 10],
      [13, 10],
    ]);
    const mask = buildPathMask(path, { minX: 0, maxX: 20, minY: 0, maxY: 20 });
    expect(mask.count).toBe(3);
  });

  it('builds a Chebyshev radius ring around an NPC footprint excluding under-NPC tiles', () => {
    // 2x2 NPC at (10,10)..(11,11), radius 1 => 4x4 outer box (16) minus 2x2 inner footprint (4) = 12 tiles
    const mask = computeNpcRadiusMask(
      [{ x: 10, y: 10, size: 2, radius: 1 }],
      { minX: 0, maxX: 20, minY: 0, maxY: 20 },
      () => true,
    );
    expect(mask.count).toBe(12);
  });
});

describe('Spec Regen Timer', () => {
  it('computes standard (50t) and Lightbearer (25t) next and full regen timings', () => {
    expect(
      computeSpecRegenTiming({ energy: 50, regenTickCounter: 20, lightbearerEquipped: false }),
    ).toEqual({ cycleTicks: 50, ticksToNext: 20, ticksToFull: 220 });
    expect(
      computeSpecRegenTiming({ energy: 50, regenTickCounter: 20, lightbearerEquipped: true }),
    ).toEqual({ cycleTicks: 25, ticksToNext: 20, ticksToFull: 120 });
    expect(
      computeSpecRegenTiming({ energy: 100, regenTickCounter: 50, lightbearerEquipped: false }),
    ).toEqual({ cycleTicks: 50, ticksToNext: 0, ticksToFull: 0 });
    expect(formatSpecRegenTime(20)).toBe('12s');
    expect(formatSpecRegenTime(220)).toBe('2:12');

    const box = selectSpecRegenInfobox(
      { energy: 50, regenTickCounter: 20, lightbearerEquipped: true },
      10,
      { ...DEFAULT_SPEC_REGEN_TIMER_OPTIONS, showInfobox: true },
    );
    expect(box?.id).toBe('spec-regen-timer');
    expect(box?.text).toBe('12s');
  });
});

describe('Spell Reminder', () => {
  it('shows active thrall countdown when summoned and Arceuus reminders when missing', () => {
    const withThrall = {
      currentTick: 20,
      isAlive: true,
      encounter: { kind: 'yama_p3', state: {}, visuals: {} },
      playerCombatSupplies: { spellbook: 'arceuus' },
      markOfDarknessTicksRemaining: 50,
      combatTimers: { ...ZERO_TIMERS, deathChargeActiveTicks: 50 },
      npcs: [
        makeNpc({
          id: 'thrall-1',
          archetypeId: 'arceuus_thrall',
          ownerId: 'player',
          npcTypeId: 10880,
          despawnTick: 80,
        }),
      ],
    } as unknown as SimulationState;
    const activeBoxes = selectSpellReminderInfoboxes(withThrall, DEFAULT_SPELL_REMINDER_OPTIONS);
    expect(activeBoxes.map((b) => b.id)).toEqual(['spell-reminder-thrall-active']);

    const withoutBuffs = {
      ...withThrall,
      markOfDarknessTicksRemaining: 0,
      combatTimers: ZERO_TIMERS,
      npcs: [],
    } as unknown as SimulationState;
    const reminderBoxes = selectSpellReminderInfoboxes(withoutBuffs, DEFAULT_SPELL_REMINDER_OPTIONS);
    expect(reminderBoxes.map((b) => b.id)).toEqual([
      'spell-reminder-thrall-recast',
      'spell-reminder-death-charge',
      'spell-reminder-mark-of-darkness',
    ]);
  });
});

describe('Target True Tile', () => {
  it('resolves attackTarget, falls back to alive lastAttackTarget when enabled, and ignores dead targets', () => {
    const a = makeNpc({ id: 'npc-a' });
    const b = makeNpc({ id: 'npc-b' });
    const dead = makeNpc({ id: 'npc-dead', alive: false });

    expect(
      resolveTargetTrueTileNpc(
        { npcs: [a, b], attackTarget: 'npc-a', lastAttackTarget: 'npc-b' },
        DEFAULT_TARGET_TRUE_TILE_OPTIONS,
      )?.id,
    ).toBe('npc-a');
    expect(
      resolveTargetTrueTileNpc(
        { npcs: [a, b], attackTarget: null, lastAttackTarget: 'npc-b' },
        DEFAULT_TARGET_TRUE_TILE_OPTIONS,
      )?.id,
    ).toBe('npc-b');
    expect(
      resolveTargetTrueTileNpc(
        { npcs: [a, b], attackTarget: null, lastAttackTarget: 'npc-b' },
        { ...DEFAULT_TARGET_TRUE_TILE_OPTIONS, keepLastTarget: false },
      ),
    ).toBeNull();
    expect(
      resolveTargetTrueTileNpc(
        { npcs: [dead], attackTarget: 'npc-dead', lastAttackTarget: 'npc-dead' },
        DEFAULT_TARGET_TRUE_TILE_OPTIONS,
      ),
    ).toBeNull();
  });
});
