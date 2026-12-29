import type { NpcSnapshot } from './simulation';

/**
 * Boss Health Indicators plugin, modeled after RuneLite Plugin Hub's `boss-health-indicators`
 * by Rugg0064. Draws phase-transition and custom percentage threshold markers on the boss health bar.
 */
export interface BossHealthIndicatorsOptions {
  /** Draw verified encounter phase thresholds for the active boss. */
  readonly showBossThresholds: boolean;
  /** Comma-separated custom percentages (`1–99`), e.g. `"25, 50, 75"`. */
  readonly customPercentages: string;
  /** `#rrggbb` color for threshold ticks. */
  readonly markerColor: string;
  /** Show compact percentage/phase labels on the markers. */
  readonly showLabels: boolean;
}

export const DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS: BossHealthIndicatorsOptions = {
  showBossThresholds: true,
  customPercentages: '',
  markerColor: '#ffffff',
  showLabels: true,
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function parseBossHealthIndicatorsOptions(value: unknown): BossHealthIndicatorsOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    showBossThresholds:
      typeof source.showBossThresholds === 'boolean'
        ? source.showBossThresholds
        : DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.showBossThresholds,
    customPercentages:
      typeof source.customPercentages === 'string'
        ? source.customPercentages.slice(0, 64)
        : DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.customPercentages,
    markerColor:
      typeof source.markerColor === 'string' && HEX_COLOR_RE.test(source.markerColor)
        ? source.markerColor.toLowerCase()
        : DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.markerColor,
    showLabels:
      typeof source.showLabels === 'boolean' ? source.showLabels : DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.showLabels,
  };
}

export interface BossHealthMarker {
  /** Position along the bar from 0 to 100. */
  readonly percent: number;
  /** Short readable label for tooltips and optional compact tags. */
  readonly label: string;
  /** True when the marker comes from a boss-specific phase threshold rather than custom percentages. */
  readonly isPhase: boolean;
}

interface PhaseThresholdDef {
  readonly percent: number;
  readonly label: string;
  /** Optional raw HP target when the threshold is defined as an exact HP figure (scaled to maxHp). */
  readonly hp?: number;
}

/**
 * Boss HP thresholds verified directly against each encounter's constants/controls in `src/encounters/`.
 */
const BOSS_PHASE_THRESHOLDS_BY_NPC_ID: Readonly<Record<number, readonly PhaseThresholdDef[]>> = {
  // TzKal-Zuk (1200 HP): <600 timer pause, <480 Jad, <240 Healers (src/encounters/zuk/controls.ts)
  7706: [
    { percent: 50, hp: 600, label: 'Timer (600)' },
    { percent: 40, hp: 480, label: 'Jad (480)' },
    { percent: 20, hp: 240, label: 'Healers (240)' },
  ],
  // JalTok-Jad / TzTok-Jad: 50% Healers
  7700: [{ percent: 50, label: 'Healers' }],
  7704: [{ percent: 50, label: 'Healers' }],
  3127: [{ percent: 50, label: 'Healers' }],
  // Sol Heredit (src/encounters/solHeredit/controls.ts)
  12821: [
    { percent: 90, label: 'Beams' },
    { percent: 75, label: 'Grapple' },
    { percent: 50, label: 'Triple II' },
    { percent: 25, label: '4th Crystal' },
    { percent: 10, label: 'Enrage' },
  ],
  // Awakened Vardorvis (1400 HP): 1134 Heads, 700 Pairs, 280 Enrage (src/encounters/vardorvis/controls.ts)
  12223: [
    { percent: 81, hp: 1134, label: 'Heads' },
    { percent: 50, hp: 700, label: 'Pairs' },
    { percent: 20, hp: 280, label: 'Enrage' },
  ],
  // Awakened Leviathan (2700 HP): 50% Tornado, 20% Enrage (src/encounters/leviathan/controls.ts)
  12214: [
    { percent: 50, label: 'Tornado' },
    { percent: 20, label: 'Enrage' },
  ],
  // Awakened Duke Sucellus (1697 HP): 76% Vents, 65% Bile, 560 Orbs, 440 Enrage (src/encounters/duke/controls.ts)
  12191: [
    { percent: 76, label: 'Vents' },
    { percent: 65, label: 'Bile' },
    { percent: 33, hp: 560, label: 'Orbs' },
    { percent: 25.9, hp: 440, label: 'Enrage' },
  ],
  // Xarpus: 33.263% Screech (src/encounters/xarpus/constants.ts)
  8340: [{ percent: 33.3, label: 'Screech' }],
  // Verzik Vitur: P2 35% Reds, P3 20% Tornadoes
  8372: [{ percent: 35, label: 'Reds' }],
  8374: [{ percent: 20, label: 'Tornadoes' }],
  // Doom of Mokhaiotl: 75% Shield (src/encounters/doom/constants.ts)
  14707: [{ percent: 75, label: 'Shield' }],
  14708: [{ percent: 75, label: 'Shield' }],
  14709: [{ percent: 75, label: 'Shield' }],
};

/** Parses comma/space-separated custom percentages (`1–99`), sorted ascending and deduplicated. */
export function parseCustomHealthPercentages(raw: string): number[] {
  if (!raw.trim()) return [];
  const seen = new Set<number>();
  for (const token of raw.split(/[\s,;]+/)) {
    const cleaned = token.replace(/%$/, '').trim();
    if (!cleaned) continue;
    const value = Number(cleaned);
    if (!Number.isFinite(value)) continue;
    const clamped = Math.round(value * 10) / 10;
    if (clamped >= 1 && clamped <= 99) {
      seen.add(clamped);
    }
  }
  return [...seen].sort((a, b) => a - b);
}

/** Resolves all visible threshold markers for `npc` under `options`, sorted ascending by percentage. */
export function resolveBossHealthMarkers(
  npc: Pick<NpcSnapshot, 'npcTypeId' | 'maxHp' | 'hudShieldBar' | 'healthBarVitals'>,
  options: BossHealthIndicatorsOptions,
): BossHealthMarker[] {
  const markers: BossHealthMarker[] = [];
  const maxHp = Math.max(1, (npc.healthBarVitals ?? npc).maxHp);

  if (options.showBossThresholds && !npc.hudShieldBar) {
    const defs = BOSS_PHASE_THRESHOLDS_BY_NPC_ID[npc.npcTypeId];
    if (defs) {
      for (const def of defs) {
        const percent =
          def.hp !== undefined && def.hp < maxHp ? Math.round((def.hp / maxHp) * 1000) / 10 : def.percent;
        if (percent > 0 && percent < 100) {
          markers.push({ percent, label: def.label, isPhase: true });
        }
      }
    }
  }

  for (const pct of parseCustomHealthPercentages(options.customPercentages)) {
    if (!markers.some((m) => Math.abs(m.percent - pct) < 0.6)) {
      markers.push({ percent: pct, label: `${pct}%`, isPhase: false });
    }
  }

  return markers.sort((a, b) => a.percent - b.percent);
}
