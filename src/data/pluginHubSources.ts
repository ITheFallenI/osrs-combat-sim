import type { PluginKey } from './pluginDescriptions';

/** A plugin on RuneLite's Plugin Hub, under the name and author its Hub page shows. */
interface PluginHubSource {
  readonly name: string;
  readonly author: string;
  /** The last part of its page's address: its file name in the runelite/plugin-hub repository's `plugins/`. */
  readonly slug: string;
}

const TZHAAR_COLO_ADDITIONS: PluginHubSource = {
  name: 'Tzhaar/Colo Additions',
  author: 'bop',
  slug: 'inf-colo-additions',
};

/**
 * The Plugin Hub plugins ours are based on or match, credited and linked under the row's description
 * so players know the real one exists. Only the Hub's: plugins modeled on ones built into RuneLite
 * (Tile Markers, Camera, Status Bars) have no Hub page, so they have no entry.
 * Tile Grid and Zuk Set Timer are left out on purpose.
 */
export const PLUGIN_HUB_SOURCES: { readonly [K in PluginKey]?: readonly PluginHubSource[] } = {
  annoyanceMute: [{ name: 'Annoyance Mute', author: 'Brooklyn', slug: 'annoyance-mute' }],
  colosseumAdditions: [TZHAAR_COLO_ADDITIONS],
  colosseumHelper: [
    { name: 'Sol Survivor', author: 'stefanws0', slug: 'sol-survivor' },
    { name: 'Fortis Colosseum', author: 'LlemonDuck', slug: 'fortis-colosseum' },
  ],
  infernoAdditions: [TZHAAR_COLO_ADDITIONS],
  tobMistakes: [{ name: 'Tob Mistake Tracker', author: 'Questing Pet', slug: 'tob-mistake-tracker' }],
  tzhaarHpTracker: [{ name: 'Tzhaar/Colo Hp Tracker', author: 'Buchus, Supalosa and Bop', slug: 'tzhaar-hp-tracker' }],
  vardorvisAdditions: [
    // The slug predates its name.
    { name: 'DT2 Boss Utilities', author: 'DominickCobb and zom', slug: 'dt2-mistake-tracker' },
    { name: 'Vardorvis Projectiles', author: 'InfernoStats', slug: 'vardorvis-projectiles' },
  ],
  attackTimerMetronome: [{ name: 'AttackTimer', author: 'ngraves95 and Lexer747', slug: 'attacktimer' }],
  bossHealthIndicators: [{ name: 'Boss Health Indicators', author: 'Rugg0064', slug: 'boss-health-indicators' }],
  compactOrbs: [{ name: 'Compact Orbs', author: 'cue', slug: 'compact-orbs' }],
  consumableCooldowns: [{ name: 'Consumable Cooldowns', author: 'Copy Pasta', slug: 'consumable-cooldowns' }],
  customMenuSwaps: [{ name: 'Custom Menu Swaps', author: 'geheur', slug: 'hotkeyable-menu-swaps' }],
  dynamicLineOfSight: [{ name: 'Dynamic line of sight', author: 'Maximuis94', slug: 'dynamic-line-of-sight' }],
  instantInventory: [{ name: 'Instant Inventory', author: 'Elg', slug: 'instant-inventory' }],
  lineMarkers: [{ name: 'Line Markers', author: 'Skretzo', slug: 'line-markers' }],
  monsterHpPercentage: [
    { name: 'Monster Hp Percentage', author: 'Le Jeffe', slug: 'monster-hp-percentage' },
    { name: 'Monster Menu HP', author: 'Ankou', slug: 'menuhp' },
  ],
  pathMarker: [{ name: 'Path Marker', author: 'GeChallengeM', slug: 'path-marker' }],
  quickPrayerPreview: [{ name: 'Quick Prayer Preview', author: 'Enriath', slug: 'quick-prayer-preview' }],
  radiusMarkers: [{ name: 'Radius Markers', author: 'Skretzo', slug: 'radius-markers' }],
  specRegenTimer: [{ name: 'Spec Regen Timer', author: 'Bram91', slug: 'spec-regen-timer' }],
  spellReminder: [
    { name: 'Spell Reminder', author: 'PortAGuy and InfernoStats', slug: 'thrall-helper' },
    { name: 'Mark of Darkness Helper', author: 'Nick2bad4u and Salverrs', slug: 'markofdarknesshelper' },
  ],
  targetTrueTile: [{ name: 'Target True Tile', author: 'Notloc', slug: 'target-true-tile' }],
  tickCounter: [{ name: 'Visual Metronome', author: 'Vincent0955', slug: 'visual-metronome' }],
  visualTicks: [{ name: 'Visual Ticks', author: 'Nerdpuff', slug: 'visual-ticks' }],
  xpDrops: [{ name: 'Customizable XP drops', author: 'L2-', slug: 'customizable-xp-drops' }],
};

export function pluginHubUrl(slug: string): string {
  return `https://runelite.net/plugin-hub/show/${slug}`;
}
