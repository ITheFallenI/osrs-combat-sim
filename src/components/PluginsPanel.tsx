import type React from 'react';
import { createContext, Fragment, memo, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ENCOUNTER_PLUGINS, encounterPluginSectionName, isEncounterPluginShown } from '../data/encounterPlugins';
import { PLUGIN_DESCRIPTIONS, type PluginKey } from '../data/pluginDescriptions';
import { PLUGIN_HUB_SOURCES, pluginHubUrl } from '../data/pluginHubSources';
import { PLUGIN_KEYBINDS } from '../data/pluginKeybinds';
import { REPLAY_PLUGIN_POLICY } from '../data/replayPluginPolicy';
import { ANTI_DRAG_DEFAULTS } from '../hooks/useAntiDrag';
import { BOSS_HEALTH_BAR_DEFAULTS } from '../hooks/useBossHealthBarSettings';
import { formatKeyName } from '../hooks/useGamePanelShortcuts';
import { type FixedLayoutScale, PERSISTED_SETTINGS_DEFAULTS } from '../hooks/usePersistedSettings';
import { useUnifiedKeybinds } from '../hooks/useUnifiedKeybinds';
import { XP_DROP_DEFAULTS } from '../hooks/useXpDropSettings';
import type { OverheadNumberPlacement } from '../render/overlay/UIOverlayRenderer';
import { INNER_ZOOM_LEVEL_MAX, INNER_ZOOM_LEVEL_MIN } from '../render/projections/Projection3D';
import { MINIMAP } from '../resourcePack';
import { pluginSearchId, settingsSearchId } from '../settingsSearch/ids';
import {
  type BossHealthIndicatorsOptions,
  DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS,
} from '../types/bossHealthIndicators';
import { type ColosseumHelperOptions, DEFAULT_COLOSSEUM_HELPER_OPTIONS } from '../types/colosseumHelper';
import {
  COMPACT_ORB_LABELS,
  COMPACT_ORBS_LAYOUT_LABELS,
  COMPACT_ORBS_LAYOUTS,
  type CompactOrbId,
  type CompactOrbsLayout,
  DEFAULT_COMPACT_ORBS_LAYOUT,
  DEFAULT_COMPACT_ORBS_ORDER,
  isDefaultCompactOrbsOrder,
  swapCompactOrbs,
} from '../types/compactOrbs';
import { type ConsumableCooldownsOptions, DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS } from '../types/consumableCooldowns';
import {
  DEFAULT_DYNAMIC_LOS_OPTIONS,
  DYNAMIC_LOS_FILL_OPACITY_MAX,
  DYNAMIC_LOS_RANGE_MAX,
  DYNAMIC_LOS_RANGE_MIN,
  DYNAMIC_LOS_WIDTH_MAX,
  DYNAMIC_LOS_WIDTH_MIN,
  DYNAMIC_LOS_WIDTH_STEP,
  type DynamicLineOfSightOptions,
} from '../types/dynamicLineOfSight';
import {
  DEFAULT_ENTITY_HIDER_OPTIONS,
  ENTITY_HIDER_OPTION_LABELS,
  type EntityHiderOptions,
} from '../types/entityHider';
import {
  DEFAULT_LEVIATHAN_ADDITIONS_OPTIONS,
  LEVIATHAN_MARKER_STYLES,
  type LeviathanAdditionsOptions,
} from '../types/leviathanAdditions';
import {
  DEFAULT_LINE_MARKER_WIDTH,
  LINE_MARKER_WIDTH_MAX,
  LINE_MARKER_WIDTH_MIN,
  LINE_MARKER_WIDTH_STEP,
  type LinePackPreset,
} from '../types/lineMarkers';
import {
  DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS,
  MONSTER_HP_FORMATS,
  MONSTER_HP_PLACEMENTS,
  type MonsterHpPercentageOptions,
} from '../types/monsterHpPercentage';
import {
  DEFAULT_HIGHLIGHT_MENU_ENTRIES,
  getNpcHighlightMenuColor,
  NPC_HIGHLIGHT_MODES,
  type NpcHighlightEntry,
  type NpcHighlightMode,
} from '../types/npcHighlight';
import {
  DEFAULT_PATH_MARKER_OPTIONS,
  PATH_MARKER_FILL_MAX,
  PATH_MARKER_WIDTH_MAX,
  PATH_MARKER_WIDTH_MIN,
  PATH_MARKER_WIDTH_STEP,
  type PathMarkerOptions,
} from '../types/pathMarker';
import {
  DEFAULT_PILLAR_ADDITIONS_OPTIONS,
  PILLAR_MARKER_STYLES,
  type PillarAdditionsOptions,
} from '../types/pillarAdditions';
import {
  DEFAULT_RADIUS_MARKERS_OPTIONS,
  RADIUS_MARKER_CUSTOM_MAX,
  RADIUS_MARKER_CUSTOM_MIN,
  RADIUS_MARKER_FILL_MAX,
  RADIUS_MARKER_WIDTH_MAX,
  RADIUS_MARKER_WIDTH_MIN,
  RADIUS_MARKER_WIDTH_STEP,
  type RadiusMarkersOptions,
} from '../types/radiusMarkers';
import { DEFAULT_SPEC_REGEN_TIMER_OPTIONS, type SpecRegenTimerOptions } from '../types/specRegenTimer';
import { DEFAULT_SPELL_REMINDER_OPTIONS, type SpellReminderOptions } from '../types/spellReminder';
import {
  DEFAULT_TARGET_TRUE_TILE_OPTIONS,
  TARGET_TRUE_TILE_FILL_MAX,
  TARGET_TRUE_TILE_WIDTH_MAX,
  TARGET_TRUE_TILE_WIDTH_MIN,
  TARGET_TRUE_TILE_WIDTH_STEP,
  type TargetTrueTileOptions,
} from '../types/targetTrueTile';
import { TILE_GRID_WIDTH_MAX, TILE_GRID_WIDTH_MIN, TILE_GRID_WIDTH_STEP } from '../types/tileGrid';
import {
  DEFAULT_TILE_INDICATOR_CONFIG,
  type TileIndicatorConfig,
  type TileIndicatorStyle,
} from '../types/tileIndicators';
import {
  DEFAULT_TILE_MARKER_WIDTH,
  TILE_MARKER_WIDTH_MAX,
  TILE_MARKER_WIDTH_MIN,
  TILE_MARKER_WIDTH_STEP,
  type TilePackPreset,
} from '../types/tileMarkers';
import {
  DEFAULT_TZHAAR_HP_TRACKER_OPTIONS,
  TZHAAR_DYNAMIC_COLORS,
  TZHAAR_HIGHLIGHT_STYLES,
  TZHAAR_HP_LOCATIONS,
  type TzhaarHpTrackerOptions,
} from '../types/tzhaarHpTracker';
import {
  DEFAULT_VARDORVIS_ADDITIONS_OPTIONS,
  HEAD_PROJECTILE_STYLES,
  type VardorvisAdditionsOptions,
} from '../types/vardorvisAdditions';
import {
  DEFAULT_VISUAL_TICKS_OPTIONS,
  VISUAL_TICK_SHAPES,
  VISUAL_TICKS_LIMITS,
  type VisualTicksNumberKey,
  type VisualTicksOptions,
} from '../types/visualTicks';
import {
  TICK_CYCLE_MAX,
  TICK_CYCLE_MIN,
  TICK_FONT_SIZE_MAX,
  TICK_FONT_SIZE_MIN,
  TICK_OFFSET_LIMIT,
  type TickColorOverrides,
} from '../util/tickColor';
import { FixedLayoutScaleField } from './FixedLayoutScaleField';
import { KeybindingsContent } from './GamePanel/KeybindingsContent';
import { PixelSprite } from './PixelSprite';
import { PANEL_SCALE_STOPS } from './panelScale';
import {
  SidebarSearchBar,
  SidebarSearchResults,
  SidebarSearchToggle,
  useSearchIds,
  useSidebarSearch,
} from './SidebarSearch';
import { useRevealInScroller } from './settingsReveal';
import { TickColorChips } from './TickColorChips';
import { TileIndicatorColorInput } from './TileIndicatorColorInput';
import { HoverHintButton } from './ui/HoverHintControl';
import { OsrsButton } from './ui/OsrsButton';
import { OsrsCheckbox } from './ui/OsrsCheckbox';
import { OsrsNumberInput } from './ui/OsrsNumberInput';
import { OsrsToggle } from './ui/OsrsToggle';
import { RevealLink } from './ui/RevealLinks';
import { SettingRow, SettingRowsLockedContext } from './ui/SettingRow';
import './PluginsPanel.css';
import { CloseButton } from './ui/CloseButton';
import { sheet } from './ui/mobileSheet';

/**
 * Emitted after plugins panel slide transition ends.
 *
 * Source: PluginsPanel overlay onTransitionEnd
 * Listeners: the Plugins tour's open and close steps (tutorial/content/plugins.ts)
 */
const TUTORIAL_PLUGINS_OPENED_EVENT = 'tutorial:plugins-opened';
const TUTORIAL_PLUGINS_CLOSED_EVENT = 'tutorial:plugins-closed';
/**
 * Dispatched by the Plugins tour (src/tutorial/content/plugins.ts) as it reaches and leaves the
 * step that shows one row opened, so the panel opens that row while it is spotlighted.
 * detail: { pluginKey, expanded }.
 */
const TUTORIAL_PLUGIN_SETTINGS_EVENT = 'tutorial:plugin-settings';

export interface PluginSettingsEventDetail {
  pluginKey?: string;
  expanded?: boolean;
}

/**
 * Returns `prev` unchanged (same reference) when the row is already in the requested
 * state, so the panel does not re-render needlessly. Exported for testing.
 */
export function applyPluginSettingsEvent(
  prev: Record<string, boolean>,
  detail: PluginSettingsEventDetail | null | undefined,
): Record<string, boolean> {
  if (!detail?.pluginKey) return prev;
  const { pluginKey, expanded = false } = detail;
  return prev[pluginKey] === expanded ? prev : { ...prev, [pluginKey]: expanded };
}

interface PluginsPanelProps {
  visible: boolean;
  onClose: () => void;
  /** Render inline inside the RuneLite sidebar instead of as a sliding overlay drawer. */
  docked?: boolean;
  /** Optional RuneLite top action (e.g. jump to RuneLite Window & Profile settings). */
  onOpenRuneliteConfig?: () => void;
  /** Optional RuneLite Scenario Builder plugin toggle & quick-open action. */
  scenarioBuilderPlugin?: {
    readonly enabled: boolean;
    readonly onToggle: () => void;
    readonly onOpen: () => void;
  };
  /** The loaded encounter (or `'lobby'`), which decides the encounter plugins shown (ENCOUNTER_PLUGINS). */
  encounterKind: string | null;
  /** Zuk Set Timer's controls: a mechanics toggle, so App owns it. Shown in its encounters only. */
  setTimer?: {
    readonly enabled: boolean;
    readonly onToggle: () => void;
  };
  showTickCounter: boolean;
  onShowTickCounterToggle: () => void;
  showTickCounterOverhead: boolean;
  onShowTickCounterOverheadToggle: () => void;
  tickCounterAbovePrayerIcon: boolean;
  onTickCounterAbovePrayerIconToggle: () => void;
  showTickCounterInfobox: boolean;
  onShowTickCounterInfoboxToggle: () => void;
  tickCounterMax: number;
  onTickCounterMaxChange: (v: number) => void;
  tickCounterFontSize: number;
  onTickCounterFontSizeChange: (v: number) => void;
  tickCounterColors: TickColorOverrides;
  onTickCounterColorsChange: (v: TickColorOverrides) => void;
  tickCounterOffsetX: number;
  tickCounterOffsetY: number;
  onTickCounterOffsetChange: (axis: 'x' | 'y', v: number) => void;
  showNpcClickbox: boolean;
  onShowNpcClickboxToggle: () => void;
  showCoordinates: boolean;
  onShowCoordinatesToggle: () => void;
  npcAttackTimerMetronomeEnabled: boolean;
  onNpcAttackTimerMetronomeToggle: () => void;
  showTickTiming: boolean;
  onShowTickTimingToggle: () => void;
  showDetailedDps: boolean;
  onShowDetailedDpsToggle: () => void;
  dpsOverlayShowDetails: boolean;
  onDpsOverlayShowDetailsToggle: () => void;
  showSoundDebug: boolean;
  onShowSoundDebugToggle: () => void;
  showCameraDebug: boolean;
  onShowCameraDebugToggle: () => void;
  showModifierKeys: boolean;
  onShowModifierKeysToggle: () => void;
  hideHardwareAccelWarning: boolean;
  onHideHardwareAccelWarningToggle: () => void;
  encounterDebugFlags: Record<string, boolean | number>;
  onSetEncounterDebugFlag: (key: string, value: boolean) => void;
  encounterDebugFlagsInfo?: readonly { key: string; label: string }[];
  encounterDebugSectionTitle?: string;
  tileMarkers: Array<{ x: number; y: number; color: string; opacity: number; label?: string }>;
  showTileMarkers: boolean;
  onToggleShowTileMarkers: () => void;
  showTileMarkerLabels: boolean;
  onToggleShowTileMarkerLabels: () => void;
  tileMarkerWidth: number;
  onTileMarkerWidthChange: (width: number) => void;
  onRemoveMarker: (x: number, y: number) => void;
  onClearAllMarkers: () => void;
  lineMarkers: Array<{
    x: number;
    y: number;
    orientation: 'horizontal' | 'vertical';
    color: string;
    opacity: number;
    label?: string;
  }>;
  showLineMarkers: boolean;
  onToggleShowLineMarkers: () => void;
  showLineMarkerLabels: boolean;
  onToggleShowLineMarkerLabels: () => void;
  lineMarkerWidth: number;
  onLineMarkerWidthChange: (width: number) => void;
  availableLinePresets: LinePackPreset[];
  activeLinePresetIds: string[];
  onToggleLinePreset: (presetId: string) => void;
  onDeactivateAllLinePresets: () => void;
  onRemoveLineMarker: (x: number, y: number, orientation: 'horizontal' | 'vertical') => void;
  onClearAllLineMarkers: () => void;
  onImportLineMarkers: () => void;
  lineImportStatus?: string;
  /**
   * A replay is drawing its recorder's markers, so both marker sections show the
   * viewer's own saved setup while editing it would change nothing on screen — and
   * "Clear All" would wipe it invisibly. The callbacks are separately inert in App;
   * this is what makes that visible instead of swallowing the click.
   */
  markersReadOnly?: boolean;
  /** A replay is drawing its recorder's settings for the plugins it carries (`ReplayPluginSettings`). */
  pluginsReadOnly?: boolean;
  /** A replay is drawing its recorder's layout (`ReplayPresentationState`). */
  layoutReadOnly?: boolean;
  /** A replay is open, whatever its recording carries: bindings show but cannot be changed. */
  replaying?: boolean;
  npcHighlights: NpcHighlightEntry[];
  showNpcHighlights: boolean;
  onToggleShowNpcHighlights: () => void;
  npcHighlightColorMenuEntries: boolean;
  onToggleNpcHighlightColorMenuEntries: () => void;
  onRemoveNpcHighlight: (npcTypeId: number, mode: NpcHighlightMode) => void;
  onRemoveAllNpcHighlightsForNpc: (npcTypeId: number) => void;
  onClearAllNpcHighlights: () => void;
  animationSmoothingEnabled: boolean;
  onAnimationSmoothingToggle: () => void;
  antiDragEnabled: boolean;
  onAntiDragToggle: () => void;
  dragOnShiftOnly: boolean;
  onDragOnShiftOnlyToggle: () => void;
  antiDragDelay: number;
  onAntiDragDelayChange: (v: number) => void;
  antiDragCtrlToDrag: boolean;
  onAntiDragCtrlToDragToggle: () => void;
  xpDropsEnabled: boolean;
  onXpDropsToggle: () => void;
  xpDropsShowPredictedHit: boolean;
  onXpDropsPredictedHitToggle: () => void;
  xpDropsGrouped: boolean;
  onXpDropsGroupedToggle: () => void;
  xpDropsShowIcons: boolean;
  onXpDropsShowIconsToggle: () => void;
  xpDropsOnTarget: boolean;
  onXpDropsOnTargetToggle: () => void;
  xpDropsOffsetX: number;
  xpDropsOffsetY: number;
  onXpDropsOffsetChange: (axis: 'x' | 'y', value: number) => void;
  xpDropsSpeed: number;
  onXpDropsSpeedChange: (v: number) => void;
  bossHealthBarEnabled: boolean;
  onBossHealthBarToggle: () => void;
  bossHealthBarShowName: boolean;
  onBossHealthBarShowNameToggle: () => void;
  bossHealthBarShowValues: boolean;
  onBossHealthBarShowValuesToggle: () => void;
  bossHealthBarShowPercentage: boolean;
  onBossHealthBarShowPercentageToggle: () => void;
  showInventoryTags: boolean;
  onToggleShowInventoryTags: () => void;
  inventoryTagCount: number;
  onClearAllInventoryTags: () => void;
  availablePresets: TilePackPreset[];
  activePresetIds: string[];
  onTogglePreset: (presetId: string) => void;
  onDeactivateAllPresets: () => void;
  onImportMarkers: () => void;
  onExportMarkers: () => void;
  onExportPreset: (presetId: string) => void;
  importExportStatus?: string;
  tileIndicatorsEnabled: boolean;
  onTileIndicatorsToggle: () => void;
  tileIndicatorConfig: TileIndicatorConfig;
  onTileIndicatorStyleChange: (
    tileType: keyof TileIndicatorConfig,
    key: keyof TileIndicatorStyle,
    value: TileIndicatorStyle[keyof TileIndicatorStyle],
  ) => void;
  cameraPluginEnabled: boolean;
  onCameraPluginToggle: () => void;
  cameraVerticalCamera: boolean;
  onCameraVerticalCameraToggle: () => void;
  cameraInvertYaw: boolean;
  onCameraInvertYawToggle: () => void;
  cameraInvertPitch: boolean;
  onCameraInvertPitchToggle: () => void;
  cameraInnerZoomLevel: number;
  onCameraInnerZoomLevelChange: (value: number) => void;
  cameraOuterZoomLimit: number;
  onCameraOuterZoomLimitChange: (v: number) => void;
  cameraSpeed: number;
  onCameraSpeedChange: (v: number) => void;
  cameraDragSpeed: number;
  onCameraDragSpeedChange: (v: number) => void;
  cameraRightClickMovesCamera: boolean;
  onCameraRightClickMovesCameraToggle: () => void;
  cameraZoomIncrement: number;
  onCameraZoomIncrementChange: (v: number) => void;
  attackTimerMetronomeEnabled: boolean;
  onAttackTimerMetronomeToggle: () => void;
  attackTimerMetronomeShowBar: boolean;
  onAttackTimerMetronomeShowBarToggle: () => void;
  attackTimerMetronomeShowTicks: boolean;
  onAttackTimerMetronomeShowTicksToggle: () => void;
  attackTimerMetronomeFontSize: number;
  onAttackTimerMetronomeFontSizeChange: (value: number) => void;
  attackTimerMetronomeAbovePrayerIcon: boolean;
  onAttackTimerMetronomeAbovePrayerIconToggle: () => void;
  attackTimerMetronomeOffsetX: number;
  attackTimerMetronomeOffsetY: number;
  onAttackTimerMetronomeOffsetChange: (axis: 'x' | 'y', value: number) => void;
  customMenuSwapsEnabled: boolean;
  onCustomMenuSwapsToggle: () => void;
  customMenuSwaps: string;
  onCustomMenuSwapsChange: (rules: string) => void;
  instantInventoryEnabled: boolean;
  onInstantInventoryToggle: () => void;
  instantPrayerEnabled: boolean;
  onInstantPrayerToggle: () => void;
  prayerEnabled: boolean;
  onPrayerToggle: () => void;
  prayerFlickOrbEnabled: boolean;
  onPrayerFlickOrbToggle: () => void;
  prayerFlickAlwaysOn: boolean;
  onPrayerFlickAlwaysOnToggle: () => void;
  prayerFlickEnabled: boolean;
  onPrayerFlickToggle: () => void;
  tickAudioMetronomeEnabled: boolean;
  onTickAudioMetronomeToggle: () => void;
  tickAudioMetronomeTock: boolean;
  onTickAudioMetronomeTockToggle: () => void;
  tickAudioMetronomeVolume: number;
  onTickAudioMetronomeVolumeChange: (volume: number) => void;
  visualTicksEnabled: boolean;
  onVisualTicksToggle: () => void;
  visualTicks: VisualTicksOptions;
  onVisualTicksChange: (options: VisualTicksOptions) => void;
  tileGridEnabled: boolean;
  onTileGridToggle: () => void;
  tileGridColor: string;
  onTileGridColorChange: (color: string) => void;
  tileGridOpacity: number;
  onTileGridOpacityChange: (opacity: number) => void;
  tileGridWidth: number;
  onTileGridWidthChange: (width: number) => void;
  dynamicLineOfSightEnabled: boolean;
  onDynamicLineOfSightToggle: () => void;
  dynamicLineOfSight: DynamicLineOfSightOptions;
  onDynamicLineOfSightChange: (options: DynamicLineOfSightOptions) => void;
  bossHealthIndicatorsEnabled?: boolean;
  onBossHealthIndicatorsToggle?: () => void;
  bossHealthIndicators?: BossHealthIndicatorsOptions;
  onBossHealthIndicatorsChange?: (options: BossHealthIndicatorsOptions) => void;
  colosseumHelperEnabled?: boolean;
  onColosseumHelperToggle?: () => void;
  colosseumHelper?: ColosseumHelperOptions;
  onColosseumHelperChange?: (options: ColosseumHelperOptions) => void;
  consumableCooldownsEnabled?: boolean;
  onConsumableCooldownsToggle?: () => void;
  consumableCooldowns?: ConsumableCooldownsOptions;
  onConsumableCooldownsChange?: (options: ConsumableCooldownsOptions) => void;
  monsterHpPercentageEnabled?: boolean;
  onMonsterHpPercentageToggle?: () => void;
  monsterHpPercentage?: MonsterHpPercentageOptions;
  onMonsterHpPercentageChange?: (options: MonsterHpPercentageOptions) => void;
  pathMarkerEnabled?: boolean;
  onPathMarkerToggle?: () => void;
  pathMarker?: PathMarkerOptions;
  onPathMarkerChange?: (options: PathMarkerOptions) => void;
  quickPrayerPreviewEnabled?: boolean;
  onQuickPrayerPreviewToggle?: () => void;
  radiusMarkersEnabled?: boolean;
  onRadiusMarkersToggle?: () => void;
  radiusMarkers?: RadiusMarkersOptions;
  onRadiusMarkersChange?: (options: RadiusMarkersOptions) => void;
  specRegenTimerEnabled?: boolean;
  onSpecRegenTimerToggle?: () => void;
  specRegenTimer?: SpecRegenTimerOptions;
  onSpecRegenTimerChange?: (options: SpecRegenTimerOptions) => void;
  spellReminderEnabled?: boolean;
  onSpellReminderToggle?: () => void;
  spellReminder?: SpellReminderOptions;
  onSpellReminderChange?: (options: SpellReminderOptions) => void;
  targetTrueTileEnabled?: boolean;
  onTargetTrueTileToggle?: () => void;
  targetTrueTile?: TargetTrueTileOptions;
  onTargetTrueTileChange?: (options: TargetTrueTileOptions) => void;
  statusBarsEnabled: boolean;
  onStatusBarsToggle: () => void;
  statusBarsShowValues: boolean;
  onStatusBarsShowValuesToggle: () => void;
  entityHiderEnabled: boolean;
  onEntityHiderToggle: () => void;
  entityHider: EntityHiderOptions;
  onEntityHiderOptionToggle: (option: keyof EntityHiderOptions) => void;
  tzhaarHpTrackerEnabled: boolean;
  tobMistakesEnabled: boolean;
  onTobMistakesToggle: () => void;
  annoyanceMuteEnabled: boolean;
  onAnnoyanceMuteToggle: () => void;
  onTzhaarHpTrackerToggle: () => void;
  tzhaarHpTracker: TzhaarHpTrackerOptions;
  onTzhaarHpTrackerChange: (options: TzhaarHpTrackerOptions) => void;
  infernoAdditionsEnabled: boolean;
  onInfernoAdditionsToggle: () => void;
  infernoAdditions: PillarAdditionsOptions;
  onInfernoAdditionsChange: (options: PillarAdditionsOptions) => void;
  colosseumAdditionsEnabled: boolean;
  onColosseumAdditionsToggle: () => void;
  colosseumAdditions: PillarAdditionsOptions;
  onColosseumAdditionsChange: (options: PillarAdditionsOptions) => void;
  leviathanAdditionsEnabled: boolean;
  onLeviathanAdditionsToggle: () => void;
  leviathanAdditions: LeviathanAdditionsOptions;
  onLeviathanAdditionsChange: (options: LeviathanAdditionsOptions) => void;
  vardorvisAdditionsEnabled: boolean;
  onVardorvisAdditionsToggle: () => void;
  vardorvisAdditions: VardorvisAdditionsOptions;
  onVardorvisAdditionsChange: (options: VardorvisAdditionsOptions) => void;
  uiScale: number;
  onUiScaleChange: (scale: number) => void;
  /** Stretched Mode's size for the Fixed layout, shown in place of the UI scale there. */
  fixedLayoutScale: FixedLayoutScale;
  onFixedLayoutScaleChange: (scale: FixedLayoutScale) => void;
  fixedLayoutIntegerScaling: boolean;
  onFixedLayoutIntegerScalingChange: (enabled: boolean) => void;
  stretchedModePluginEnabled: boolean;
  onStretchedModePluginToggle: () => void;
  autoOverlayScaleEnabled: boolean;
  onAutoOverlayScaleToggle: () => void;
  /** Minimap ignores Compact Orbs here, so this grays the row out rather than offering a dead toggle. */
  fixedLayout?: boolean;
  /**
   * Mobile ignores Compact Orbs too, and sizes its chrome from Interface scaling rather than
   * UI scale, so both are grayed out as in fixed.
   */
  mobileLayout?: boolean;
  compactOrbsEnabled: boolean;
  onCompactOrbsToggle: () => void;
  compactOrbsLayout: CompactOrbsLayout;
  onCompactOrbsLayoutChange: (layout: CompactOrbsLayout) => void;
  compactOrbsOrder: CompactOrbId[];
  onCompactOrbsOrderChange: (order: CompactOrbId[]) => void;
}
interface PluginToggleProps {
  label: string;
  /**
   * The row's key: its description (data/pluginDescriptions.ts) and its settings-search anchor,
   * `plugins.<pluginKey>`. A reveal of the row or of one of its options expands it under the same key.
   */
  pluginKey: PluginKey;
  isOn?: boolean;
  onToggle?: () => void;
  /** Every row opens: its body starts with what the plugin does, then its options if it has any. */
  expanded?: boolean;
  onToggleExpand: () => void;
  /** Leaves the row readable and expandable, but refuses the toggle. */
  toggleDisabled?: boolean;
  /** The row's own line while a replay locks it, for one that does not show the recorder's settings. */
  replayNote?: string;
  /**
   * Search ids of options this row will not show when it opens (an encounter with no presets),
   * so a reveal can say so while the row is still collapsed and its options unmounted.
   */
  absentOptions?: readonly string[];
  /**
   * Where an encounter plugin acts ("Inferno, Colosseum"), shown under its name. Not part of the
   * name: the tour and tests find a row by its exact label.
   */
  scope?: string;
}

/** What the replay on screen stands in for, which with each plugin's policy decides the locked rows. */
interface ReplayLocks {
  readonly snapshot: boolean;
  readonly markers: boolean;
  readonly layout: boolean;
  readonly unavailable: boolean;
}

const ReplayLocksContext = createContext<ReplayLocks>({
  snapshot: false,
  markers: false,
  layout: false,
  unavailable: false,
});

/** The policy that locks `pluginKey`'s row now, or null while its settings are the viewer's to edit. */
function useReplayLock(pluginKey: PluginKey): keyof ReplayLocks | null {
  const locks = useContext(ReplayLocksContext);
  const policy = REPLAY_PLUGIN_POLICY[pluginKey];
  // A mixed row stays open: its own recorded options lock one by one.
  if (policy === 'viewer' || policy === 'mixed') return null;
  return locks[policy] ? policy : null;
}

const PluginRow: React.FC<PluginToggleProps & { children?: React.ReactNode }> = ({
  label,
  pluginKey,
  isOn,
  onToggle,
  expanded,
  onToggleExpand,
  toggleDisabled,
  replayNote,
  absentOptions,
  scope,
  children,
}) => {
  const scopeId = useId();
  const replayLock = useReplayLock(pluginKey);
  const hubSources = PLUGIN_HUB_SOURCES[pluginKey];
  const lockedNote =
    replayLock === null || replayLock === 'markers'
      ? null
      : replayLock === 'unavailable'
        ? 'Not available in replays.'
        : (replayNote ?? "This replay is using its recorder's settings.");
  return (
    // The className stays constant: the Plugins tour expands the row it spotlights, and a className
    // React rewrites drops Driver's `driver-active-element`, leaving the row's controls inert.
    <div
      className="plugin-row"
      data-expanded={expanded ? 'true' : undefined}
      data-search-id={pluginSearchId(pluginKey)}
      data-search-absent={absentOptions?.length ? absentOptions.join(' ') : undefined}
    >
      <div className="plugin-header">
        <button
          type="button"
          className={scope ? 'plugin-title-btn plugin-title-btn--scoped' : 'plugin-title-btn'}
          onClick={onToggleExpand}
          aria-expanded={!!expanded}
          aria-label={scope ? label : undefined}
          aria-describedby={scope ? scopeId : undefined}
        >
          <svg
            className="plugin-caret"
            width="10"
            height="10"
            viewBox="0 0 10 10"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M3 1.5L7 5L3 8.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {scope ? (
            <span className="plugin-title-text">
              <span className="plugin-name">{label}</span>
              <span className="plugin-scope" id={scopeId}>
                {scope}
              </span>
            </span>
          ) : (
            <span className="plugin-name">{label}</span>
          )}
        </button>
        {onToggle && (
          <OsrsToggle
            checked={!!isOn}
            onChange={() => onToggle()}
            disabled={toggleDisabled || replayLock !== null}
            size="default"
            accessibleLabel={label}
          />
        )}
      </div>
      {expanded && (
        // What the plugin does leads, in one sentence (data/pluginDescriptions.ts): shown here and
        // not in the closed list, which stays a list of names. Full strength while off (dimming
        // would also cost the text its LCD antialiasing): the options stay readable and editable,
        // and the note, only where there are options to change, says when they take effect.
        <div className="plugin-body">
          <p className="plugin-description">{PLUGIN_DESCRIPTIONS[pluginKey]}</p>
          {hubSources && (
            <p className="plugin-credit">
              Based on the RuneLite {hubSources.length > 1 ? 'plugins' : 'plugin'}{' '}
              {hubSources.map(({ name, author, slug }, index) => (
                <Fragment key={slug}>
                  {index > 0 && ', and '}
                  <a href={pluginHubUrl(slug)} target="_blank" rel="noopener noreferrer" tabIndex={-1}>
                    {name}
                  </a>{' '}
                  by {author}
                </Fragment>
              ))}
              .
            </p>
          )}
          {lockedNote !== null ? (
            <p className="plugin-off-note">{lockedNote}</p>
          ) : (
            replayLock === null &&
            children &&
            onToggle &&
            isOn === false && <p className="plugin-off-note">Plugin is off. Changes apply when enabled.</p>
          )}
          {/* Locks the setting rows. A control outside one is disabled on its own, so links, export and
              a list's scrolling still work. */}
          <SettingRowsLockedContext.Provider value={replayLock !== null}>{children}</SettingRowsLockedContext.Provider>
        </div>
      )}
    </div>
  );
};

type PluginGroupId = 'encounter' | 'combatTimers' | 'prayerHud' | 'tilesEntities' | 'controlsCamera' | 'developer';

const PLUGIN_GROUP_BY_KEY: Readonly<Partial<Record<PluginKey, PluginGroupId>>> = {
  annoyanceMute: 'encounter',
  colosseumAdditions: 'encounter',
  colosseumHelper: 'encounter',
  infernoAdditions: 'encounter',
  leviathanAdditions: 'encounter',
  tobMistakes: 'encounter',
  tzhaarHpTracker: 'encounter',
  setTimer: 'encounter',
  vardorvisAdditions: 'encounter',
  attackTimerMetronome: 'combatTimers',
  bossHealthBar: 'combatTimers',
  bossHealthIndicators: 'combatTimers',
  consumableCooldowns: 'combatTimers',
  dpsOverlay: 'combatTimers',
  monsterHpPercentage: 'combatTimers',
  specRegenTimer: 'combatTimers',
  spellReminder: 'combatTimers',
  tickAudioMetronome: 'combatTimers',
  tickCounter: 'combatTimers',
  visualTicks: 'combatTimers',
  compactOrbs: 'prayerHud',
  inventoryTags: 'prayerHud',
  prayer: 'prayerHud',
  prayerFlickHelper: 'prayerHud',
  quickPrayerPreview: 'prayerHud',
  statusBars: 'prayerHud',
  stretchedMode: 'prayerHud',
  xpDrops: 'prayerHud',
  dynamicLineOfSight: 'tilesEntities',
  entityHider: 'tilesEntities',
  lineMarkers: 'tilesEntities',
  npcHighlights: 'tilesEntities',
  pathMarker: 'tilesEntities',
  radiusMarkers: 'tilesEntities',
  targetTrueTile: 'tilesEntities',
  tileGrid: 'tilesEntities',
  tileIndicators: 'tilesEntities',
  tileMarkers: 'tilesEntities',
  animationSmoothing: 'controlsCamera',
  antiDrag: 'controlsCamera',
  camera: 'controlsCamera',
  customMenuSwaps: 'controlsCamera',
  instantInventory: 'controlsCamera',
  debugOverlays: 'developer',
};

interface PluginGroupProps {
  readonly groupId: PluginGroupId;
  readonly title: string;
  readonly activeCount?: number;
  readonly totalCount?: number;
  readonly collapsed: boolean;
  readonly onToggleCollapse: () => void;
  readonly children: React.ReactNode;
}

const PluginGroup: React.FC<PluginGroupProps> = ({
  groupId,
  title,
  activeCount,
  totalCount,
  collapsed,
  onToggleCollapse,
  children,
}) => (
  <section className="plugins-group" data-group-id={groupId} data-collapsed={collapsed ? 'true' : undefined}>
    <h3 className="plugins-group-heading">
      <button type="button" className="plugins-group-toggle" onClick={onToggleCollapse} aria-expanded={!collapsed}>
        <svg
          className="plugins-group-caret"
          width="9"
          height="9"
          viewBox="0 0 10 10"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M3 1.5L7 5L3 8.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="plugins-group-label">{title}</span>
        {activeCount !== undefined && totalCount !== undefined && (
          <span className="plugins-group-count">
            {activeCount}/{totalCount}
          </span>
        )}
      </button>
    </h3>
    <div className="plugins-group-body" hidden={collapsed}>
      {children}
    </div>
  </section>
);

function blockNonLeftClick(e: React.MouseEvent) {
  if (e.button !== 0) {
    e.preventDefault();
    e.stopPropagation();
  }
}

/** The x and y number fields of an "Offset" row. */
function OffsetFields({
  x,
  y,
  disabled,
  onChange,
}: {
  x: number;
  y: number;
  disabled: boolean;
  onChange: (axis: 'x' | 'y', value: number) => void;
}) {
  return (
    <div className={`tick-offset-fields${disabled ? ' is-disabled' : ''}`}>
      {(
        [
          ['x', x],
          ['y', y],
        ] as const
      ).map(([axis, value]) => (
        <span className="tick-offset-field" key={axis}>
          <span className="tick-offset-axis" aria-hidden="true">
            {axis}
          </span>
          <OsrsNumberInput
            min={-TICK_OFFSET_LIMIT}
            max={TICK_OFFSET_LIMIT}
            fieldWidth={34}
            value={value}
            disabled={disabled}
            onMouseDown={blockNonLeftClick}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              if (!Number.isNaN(val) && Math.abs(val) <= TICK_OFFSET_LIMIT) {
                onChange(axis, val);
              }
            }}
          />
        </span>
      ))}
    </div>
  );
}

/** Placement controls shared by every plugin that draws a number over the player's head. */
function OverheadNumberPlacementRows({
  pluginKey,
  placement,
  defaults,
  disabled,
  onAbovePrayerIconToggle,
  onOffsetChange,
  onFontSizeChange,
}: {
  /** The owning plugin's row key, for the rows' settings-search anchors. */
  pluginKey: string;
  placement: OverheadNumberPlacement;
  defaults: OverheadNumberPlacement;
  disabled: boolean;
  onAbovePrayerIconToggle: () => void;
  onOffsetChange: (axis: 'x' | 'y', value: number) => void;
  onFontSizeChange: (value: number) => void;
}) {
  return (
    <>
      <SettingRow
        searchId={pluginSearchId(pluginKey, 'Show Above Prayer Icon')}
        isModified={placement.abovePrayerIcon !== defaults.abovePrayerIcon}
        onReset={() => {
          if (placement.abovePrayerIcon !== defaults.abovePrayerIcon) onAbovePrayerIconToggle();
        }}
      >
        <OsrsCheckbox
          label="Show Above Prayer Icon"
          checked={placement.abovePrayerIcon}
          onChange={() => onAbovePrayerIconToggle()}
          disabled={disabled}
        />
      </SettingRow>

      <SettingRow
        searchId={pluginSearchId(pluginKey, 'Offset')}
        isModified={placement.offsetX !== defaults.offsetX || placement.offsetY !== defaults.offsetY}
        onReset={() => {
          onOffsetChange('x', defaults.offsetX);
          onOffsetChange('y', defaults.offsetY);
        }}
      >
        <div className="plugin-setting-row">
          <span className="plugin-setting-label">Offset:</span>
          <OffsetFields x={placement.offsetX} y={placement.offsetY} disabled={disabled} onChange={onOffsetChange} />
        </div>
      </SettingRow>

      <SettingRow
        searchId={pluginSearchId(pluginKey, 'Font Size')}
        isModified={placement.fontSize !== defaults.fontSize}
        onReset={() => onFontSizeChange(defaults.fontSize)}
      >
        <div className="plugin-setting-row">
          <span className="plugin-setting-label">Font Size:</span>
          <OsrsNumberInput
            min={TICK_FONT_SIZE_MIN}
            max={TICK_FONT_SIZE_MAX}
            value={placement.fontSize}
            disabled={disabled}
            onMouseDown={blockNonLeftClick}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              if (!Number.isNaN(val) && val >= TICK_FONT_SIZE_MIN && val <= TICK_FONT_SIZE_MAX) {
                onFontSizeChange(val);
              }
            }}
          />
        </div>
      </SettingRow>
    </>
  );
}

/**
 * Auto sizing, the secondary control under the UI scale. The label says what it sizes; the
 * detail (which surfaces, and that it follows the screen) is in the tooltip.
 */
function AutoOverlaySizeSetting({
  enabled,
  onToggle,
  disabled,
}: {
  enabled: boolean;
  onToggle: () => void;
  disabled: boolean;
}) {
  return (
    <div
      className="overlay-size-setting"
      title="Makes the menus, replay bar, panels and plugin overlays larger on bigger screens."
    >
      <SettingRow
        isModified={!enabled}
        onReset={() => !enabled && onToggle()}
        hideReset={disabled}
        searchId={pluginSearchId('stretchedMode', 'Auto-size interface and overlays')}
      >
        <OsrsCheckbox
          label="Auto-size interface and overlays"
          checked={enabled}
          onChange={onToggle}
          disabled={disabled}
        />
      </SettingRow>
    </div>
  );
}

/**
 * The shape of a compact-orbs layout, drawn as the four orb positions. Reading
 * the arrangement is the whole decision, so the glyph shows it directly rather
 * than framing it in a screen outline.
 */
/** Inferno Additions' and Colosseum Additions' options: the same set, each plugin its own values. */
function PillarAdditionsSettings({
  pluginKey,
  options,
  onChange,
}: {
  pluginKey: 'infernoAdditions' | 'colosseumAdditions';
  options: PillarAdditionsOptions;
  onChange: (options: PillarAdditionsOptions) => void;
}) {
  const defaults = DEFAULT_PILLAR_ADDITIONS_OPTIONS;
  return (
    <>
      {(
        [
          ['hidePillars', 'Hide pillars'],
          ['markPillarTiles', 'Mark pillar tiles'],
        ] as const
      ).map(([key, label]) => (
        <SettingRow
          key={key}
          isModified={options[key] !== defaults[key]}
          onReset={() => onChange({ ...options, [key]: defaults[key] })}
          searchId={pluginSearchId(pluginKey, label)}
        >
          <OsrsCheckbox
            label={label}
            checked={options[key]}
            onChange={() => onChange({ ...options, [key]: !options[key] })}
          />
        </SettingRow>
      ))}
      <div className="plugin-group" data-search-id={pluginSearchId(pluginKey, 'Pillar marker style')}>
        <div className="plugin-group-label">Pillar marker style</div>
        <SettingRow
          // Anchored on its group, so a reveal marks the title with it.
          searchId={null}
          isModified={options.pillarMarkerStyle !== defaults.pillarMarkerStyle}
          onReset={() => onChange({ ...options, pillarMarkerStyle: defaults.pillarMarkerStyle })}
        >
          <select
            value={options.pillarMarkerStyle}
            onChange={(event) => {
              const pillarMarkerStyle = PILLAR_MARKER_STYLES.find(
                (option) => option.value === event.target.value,
              )?.value;
              if (pillarMarkerStyle) onChange({ ...options, pillarMarkerStyle });
            }}
            className="select-input"
            aria-label="Pillar marker style"
          >
            {PILLAR_MARKER_STYLES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </SettingRow>
      </div>
      <SettingRow
        isModified={options.pillarTileColor !== defaults.pillarTileColor}
        onReset={() => onChange({ ...options, pillarTileColor: defaults.pillarTileColor })}
        searchId={pluginSearchId(pluginKey, 'Pillar tile color')}
      >
        <div className="plugin-setting-row">
          <span className="plugin-setting-label">Pillar tile color:</span>
          <TileIndicatorColorInput
            color={options.pillarTileColor}
            onCommit={(color) => onChange({ ...options, pillarTileColor: color.toLowerCase() })}
            onMouseDown={blockNonLeftClick}
          />
        </div>
      </SettingRow>
      <SettingRow
        isModified={options.pillarTileOpacity !== defaults.pillarTileOpacity}
        onReset={() => onChange({ ...options, pillarTileOpacity: defaults.pillarTileOpacity })}
        searchId={pluginSearchId(pluginKey, 'Opacity')}
      >
        <div className="plugin-setting-row">
          <span className="plugin-setting-label">Opacity (%):</span>
          <OsrsNumberInput
            min={0}
            max={100}
            value={Math.round(options.pillarTileOpacity * 100)}
            onMouseDown={blockNonLeftClick}
            onChange={(event) => {
              const percent = parseInt(event.target.value, 10);
              if (!Number.isNaN(percent) && percent >= 0 && percent <= 100) {
                onChange({ ...options, pillarTileOpacity: percent / 100 });
              }
            }}
          />
        </div>
      </SettingRow>
    </>
  );
}

/** Leviathan Additions' options: each changes only what is drawn. */
function LeviathanAdditionsSettings({
  options,
  onChange,
}: {
  options: LeviathanAdditionsOptions;
  onChange: (options: LeviathanAdditionsOptions) => void;
}) {
  const defaults = DEFAULT_LEVIATHAN_ADDITIONS_OPTIONS;
  const row = (key: keyof LeviathanAdditionsOptions) => ({
    isModified: options[key] !== defaults[key],
    onReset: () => onChange({ ...options, [key]: defaults[key] }),
  });
  const section = (
    title: string,
    styleKey: 'tornadoMarker' | 'pathfinderArea',
    colorKey: 'tornadoColor' | 'pathfinderColor',
    colorLabel: string,
  ) => (
    <div className="plugin-group" data-search-id={pluginSearchId('leviathanAdditions', title)}>
      <div className="plugin-group-label">{title}</div>
      {/* Anchored on its group, so a reveal marks the title with it. */}
      <SettingRow searchId={null} {...row(styleKey)}>
        <select
          value={options[styleKey]}
          onChange={(event) => {
            const style = LEVIATHAN_MARKER_STYLES.find((option) => option.value === event.target.value)?.value;
            if (style) onChange({ ...options, [styleKey]: style });
          }}
          className="select-input"
          aria-label={title}
        >
          {LEVIATHAN_MARKER_STYLES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </SettingRow>
      <SettingRow searchId={pluginSearchId('leviathanAdditions', colorLabel)} {...row(colorKey)}>
        <div className="plugin-setting-row">
          <span className="plugin-setting-label">Color:</span>
          <TileIndicatorColorInput
            color={options[colorKey]}
            onCommit={(next) => onChange({ ...options, [colorKey]: next.toLowerCase() })}
            onMouseDown={blockNonLeftClick}
          />
        </div>
      </SettingRow>
    </div>
  );
  return (
    <>
      {section('Tornado', 'tornadoMarker', 'tornadoColor', 'Tornado color')}
      {section('Pathfinder area', 'pathfinderArea', 'pathfinderColor', 'Pathfinder color')}
    </>
  );
}

/** Visual Ticks' options and its restart key. */
function VisualTicksSettings({
  options,
  onChange,
  keybindingsReadOnly,
}: {
  options: VisualTicksOptions;
  onChange: (options: VisualTicksOptions) => void;
  keybindingsReadOnly: boolean;
}) {
  const defaults = DEFAULT_VISUAL_TICKS_OPTIONS;
  const row = (key: keyof VisualTicksOptions) => ({
    isModified: options[key] !== defaults[key],
    onReset: () => onChange({ ...options, [key]: defaults[key] }),
  });
  const numberRow = (key: VisualTicksNumberKey, label: string, disabled = false) => {
    const [min, max] = VISUAL_TICKS_LIMITS[key];
    return (
      <SettingRow searchId={pluginSearchId('visualTicks', label)} {...row(key)}>
        <div className="plugin-setting-row">
          <span className="plugin-setting-label">{label}:</span>
          <OsrsNumberInput
            min={min}
            max={max}
            value={options[key]}
            disabled={disabled}
            onMouseDown={blockNonLeftClick}
            onChange={(event) => {
              const next = parseInt(event.target.value, 10);
              if (!Number.isNaN(next) && next >= min && next <= max) onChange({ ...options, [key]: next });
            }}
          />
        </div>
      </SettingRow>
    );
  };
  const colorRow = (key: 'tickColor' | 'currentTickColor' | 'numberColor' | 'currentNumberColor', label: string) => (
    <SettingRow searchId={pluginSearchId('visualTicks', label)} {...row(key)}>
      <div className="plugin-setting-row">
        <span className="plugin-setting-label">{label}:</span>
        <TileIndicatorColorInput
          color={options[key]}
          onCommit={(color) => onChange({ ...options, [key]: color.toLowerCase() })}
          onMouseDown={blockNonLeftClick}
        />
      </div>
    </SettingRow>
  );
  const noShape = options.shape === 'none';
  return (
    <>
      {numberRow('tickCount', 'Number of ticks')}
      {numberRow('perRow', 'Ticks per row')}
      <div className="plugin-group" data-search-id={pluginSearchId('visualTicks', 'Shape')}>
        <div className="plugin-group-label">Shape</div>
        {/* Anchored on its group, so a reveal marks the title with it. */}
        <SettingRow searchId={null} {...row('shape')}>
          <select
            value={options.shape}
            onChange={(event) => {
              const shape = VISUAL_TICK_SHAPES.find((option) => option.value === event.target.value)?.value;
              if (shape) onChange({ ...options, shape });
            }}
            className="select-input"
            aria-label="Shape"
          >
            {VISUAL_TICK_SHAPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </SettingRow>
        {numberRow('size', 'Size', noShape)}
        {colorRow('tickColor', 'Color')}
        {colorRow('currentTickColor', 'Current tick color')}
        {numberRow('horizontalSpacing', 'Horizontal spacing')}
        {numberRow('verticalSpacing', 'Vertical spacing')}
      </div>
      <div className="plugin-group">
        <div className="plugin-group-label">Numbers</div>
        <SettingRow searchId={pluginSearchId('visualTicks', 'Show numbers')} {...row('showNumbers')}>
          <OsrsCheckbox
            label="Show numbers"
            checked={options.showNumbers}
            onChange={() => onChange({ ...options, showNumbers: !options.showNumbers })}
          />
        </SettingRow>
        {numberRow('numberSize', 'Number size', !options.showNumbers)}
        {colorRow('numberColor', 'Number color')}
        {colorRow('currentNumberColor', 'Current number color')}
      </div>
      <div data-search-id={pluginSearchId('visualTicks', 'Shortcut')}>
        <KeybindingsContent group={PLUGIN_KEYBINDS.visualTicksReset.group} readOnly={keybindingsReadOnly} />
      </div>
    </>
  );
}

/** Vardorvis Additions' options: each changes only what is drawn. */
function VardorvisAdditionsSettings({
  options,
  onChange,
}: {
  options: VardorvisAdditionsOptions;
  onChange: (options: VardorvisAdditionsOptions) => void;
}) {
  const defaults = DEFAULT_VARDORVIS_ADDITIONS_OPTIONS;
  const checkbox = (
    key: 'hidePillars' | 'drawPillars' | 'replaceHeadProjectiles' | 'hideGroundClutter',
    label: string,
    disabled = false,
  ) => (
    <SettingRow
      isModified={options[key] !== defaults[key]}
      onReset={() => onChange({ ...options, [key]: defaults[key] })}
      searchId={pluginSearchId('vardorvisAdditions', label)}
    >
      <OsrsCheckbox
        label={label}
        checked={options[key]}
        disabled={disabled}
        onChange={() => onChange({ ...options, [key]: !options[key] })}
      />
    </SettingRow>
  );
  return (
    <>
      {checkbox('hidePillars', 'Hide pillars')}
      {checkbox('drawPillars', 'Draw pillars', !options.hidePillars)}
      {checkbox('replaceHeadProjectiles', 'Replace head projectiles')}
      <div className="plugin-group" data-search-id={pluginSearchId('vardorvisAdditions', 'Projectile style')}>
        <div className="plugin-group-label">Projectile style</div>
        <SettingRow
          // Anchored on its group, so a reveal marks the title with it.
          searchId={null}
          isModified={options.headProjectileStyle !== defaults.headProjectileStyle}
          onReset={() => onChange({ ...options, headProjectileStyle: defaults.headProjectileStyle })}
        >
          <select
            value={options.headProjectileStyle}
            disabled={!options.replaceHeadProjectiles}
            onChange={(event) => {
              const headProjectileStyle = HEAD_PROJECTILE_STYLES.find(
                (option) => option.value === event.target.value,
              )?.value;
              if (headProjectileStyle) onChange({ ...options, headProjectileStyle });
            }}
            className="select-input"
            aria-label="Projectile style"
          >
            {HEAD_PROJECTILE_STYLES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </SettingRow>
      </div>
      {checkbox('hideGroundClutter', 'Hide ground clutter')}
    </>
  );
}

function CompactOrbsLayoutGlyph({ layout }: { layout: CompactOrbsLayout }) {
  const dots: readonly (readonly [number, number])[] =
    layout === 'vertical'
      ? [
          [9, 2.8],
          [9, 7.2],
          [9, 11.6],
          [9, 16],
        ]
      : layout === 'horizontal'
        ? [
            [6.2, 6.2],
            [6.2, 11.8],
            [11.8, 6.2],
            [11.8, 11.8],
          ]
        : [
            [2.8, 9],
            [7.2, 9],
            [11.6, 9],
            [16, 9],
          ];
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true" focusable="false">
      {dots.map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.7" fill="currentColor" />
      ))}
    </svg>
  );
}

const D = PERSISTED_SETTINGS_DEFAULTS;
const AD = ANTI_DRAG_DEFAULTS;
const TID = DEFAULT_TILE_INDICATOR_CONFIG;

const PluginsPanelContent: React.FC<PluginsPanelProps> = ({
  visible,
  onClose,
  docked = false,
  onOpenRuneliteConfig,
  scenarioBuilderPlugin,
  encounterKind,
  setTimer,
  showTickCounter,
  onShowTickCounterToggle,
  showTickCounterOverhead,
  onShowTickCounterOverheadToggle,
  tickCounterAbovePrayerIcon,
  onTickCounterAbovePrayerIconToggle,
  showTickCounterInfobox,
  onShowTickCounterInfoboxToggle,
  tickCounterMax,
  onTickCounterMaxChange,
  tickCounterFontSize,
  onTickCounterFontSizeChange,
  tickCounterColors,
  onTickCounterColorsChange,
  tickCounterOffsetX,
  tickCounterOffsetY,
  onTickCounterOffsetChange,
  showNpcClickbox,
  onShowNpcClickboxToggle,
  showCoordinates,
  onShowCoordinatesToggle,
  npcAttackTimerMetronomeEnabled,
  onNpcAttackTimerMetronomeToggle,
  showTickTiming,
  onShowTickTimingToggle,
  showDetailedDps,
  onShowDetailedDpsToggle,
  dpsOverlayShowDetails,
  onDpsOverlayShowDetailsToggle,
  showSoundDebug,
  onShowSoundDebugToggle,
  showCameraDebug,
  onShowCameraDebugToggle,
  showModifierKeys,
  onShowModifierKeysToggle,
  hideHardwareAccelWarning,
  onHideHardwareAccelWarningToggle,
  encounterDebugFlags,
  onSetEncounterDebugFlag,
  encounterDebugFlagsInfo = [],
  encounterDebugSectionTitle,
  tileMarkers,
  showTileMarkers,
  onToggleShowTileMarkers,
  showTileMarkerLabels,
  onToggleShowTileMarkerLabels,
  tileMarkerWidth,
  onTileMarkerWidthChange,
  onRemoveMarker,
  onClearAllMarkers,
  lineMarkers,
  showLineMarkers,
  onToggleShowLineMarkers,
  showLineMarkerLabels,
  onToggleShowLineMarkerLabels,
  lineMarkerWidth,
  onLineMarkerWidthChange,
  availableLinePresets,
  activeLinePresetIds,
  onToggleLinePreset,
  onDeactivateAllLinePresets,
  onRemoveLineMarker,
  onClearAllLineMarkers,
  onImportLineMarkers,
  lineImportStatus,
  markersReadOnly = false,
  pluginsReadOnly = false,
  layoutReadOnly = false,
  replaying = false,
  npcHighlights,
  showNpcHighlights,
  onToggleShowNpcHighlights,
  npcHighlightColorMenuEntries,
  onToggleNpcHighlightColorMenuEntries,
  onRemoveNpcHighlight,
  onRemoveAllNpcHighlightsForNpc,
  onClearAllNpcHighlights,
  animationSmoothingEnabled,
  onAnimationSmoothingToggle,
  antiDragEnabled,
  onAntiDragToggle,
  dragOnShiftOnly,
  onDragOnShiftOnlyToggle,
  antiDragDelay,
  onAntiDragDelayChange,
  antiDragCtrlToDrag,
  onAntiDragCtrlToDragToggle,
  xpDropsEnabled,
  onXpDropsToggle,
  xpDropsShowPredictedHit,
  onXpDropsPredictedHitToggle,
  xpDropsGrouped,
  onXpDropsGroupedToggle,
  xpDropsShowIcons,
  onXpDropsShowIconsToggle,
  xpDropsOnTarget,
  onXpDropsOnTargetToggle,
  xpDropsOffsetX,
  xpDropsOffsetY,
  onXpDropsOffsetChange,
  xpDropsSpeed,
  onXpDropsSpeedChange,
  bossHealthBarEnabled,
  onBossHealthBarToggle,
  bossHealthBarShowName,
  onBossHealthBarShowNameToggle,
  bossHealthBarShowValues,
  onBossHealthBarShowValuesToggle,
  bossHealthBarShowPercentage,
  onBossHealthBarShowPercentageToggle,
  showInventoryTags,
  onToggleShowInventoryTags,
  inventoryTagCount,
  onClearAllInventoryTags,
  availablePresets,
  activePresetIds,
  onTogglePreset,
  onDeactivateAllPresets,
  onImportMarkers,
  onExportMarkers,
  onExportPreset,
  importExportStatus,
  tileIndicatorsEnabled,
  onTileIndicatorsToggle,
  tileIndicatorConfig,
  onTileIndicatorStyleChange,
  cameraPluginEnabled,
  onCameraPluginToggle,
  cameraVerticalCamera,
  onCameraVerticalCameraToggle,
  cameraInvertYaw,
  onCameraInvertYawToggle,
  cameraInvertPitch,
  onCameraInvertPitchToggle,
  cameraInnerZoomLevel,
  onCameraInnerZoomLevelChange,
  cameraOuterZoomLimit,
  onCameraOuterZoomLimitChange,
  cameraSpeed,
  onCameraSpeedChange,
  cameraDragSpeed,
  onCameraDragSpeedChange,
  cameraRightClickMovesCamera,
  onCameraRightClickMovesCameraToggle,
  cameraZoomIncrement,
  onCameraZoomIncrementChange,
  attackTimerMetronomeEnabled,
  onAttackTimerMetronomeToggle,
  attackTimerMetronomeShowBar,
  onAttackTimerMetronomeShowBarToggle,
  attackTimerMetronomeShowTicks,
  onAttackTimerMetronomeShowTicksToggle,
  attackTimerMetronomeFontSize,
  onAttackTimerMetronomeFontSizeChange,
  attackTimerMetronomeAbovePrayerIcon,
  onAttackTimerMetronomeAbovePrayerIconToggle,
  attackTimerMetronomeOffsetX,
  attackTimerMetronomeOffsetY,
  onAttackTimerMetronomeOffsetChange,
  customMenuSwapsEnabled,
  onCustomMenuSwapsToggle,
  customMenuSwaps,
  onCustomMenuSwapsChange,
  instantInventoryEnabled,
  onInstantInventoryToggle,
  instantPrayerEnabled,
  onInstantPrayerToggle,
  prayerEnabled,
  onPrayerToggle,
  prayerFlickOrbEnabled,
  onPrayerFlickOrbToggle,
  prayerFlickAlwaysOn,
  onPrayerFlickAlwaysOnToggle,
  prayerFlickEnabled,
  onPrayerFlickToggle,
  tickAudioMetronomeEnabled,
  onTickAudioMetronomeToggle,
  tickAudioMetronomeTock,
  onTickAudioMetronomeTockToggle,
  tickAudioMetronomeVolume,
  onTickAudioMetronomeVolumeChange,
  visualTicksEnabled,
  onVisualTicksToggle,
  visualTicks,
  onVisualTicksChange,
  tileGridEnabled,
  onTileGridToggle,
  tileGridColor,
  onTileGridColorChange,
  tileGridOpacity,
  onTileGridOpacityChange,
  tileGridWidth,
  onTileGridWidthChange,
  dynamicLineOfSightEnabled,
  onDynamicLineOfSightToggle,
  dynamicLineOfSight,
  onDynamicLineOfSightChange,
  bossHealthIndicatorsEnabled = false,
  onBossHealthIndicatorsToggle = () => {},
  bossHealthIndicators = DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS,
  onBossHealthIndicatorsChange = () => {},
  colosseumHelperEnabled = false,
  onColosseumHelperToggle = () => {},
  colosseumHelper = DEFAULT_COLOSSEUM_HELPER_OPTIONS,
  onColosseumHelperChange = () => {},
  consumableCooldownsEnabled = false,
  onConsumableCooldownsToggle = () => {},
  consumableCooldowns = DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS,
  onConsumableCooldownsChange = () => {},
  monsterHpPercentageEnabled = false,
  onMonsterHpPercentageToggle = () => {},
  monsterHpPercentage = DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS,
  onMonsterHpPercentageChange = () => {},
  pathMarkerEnabled = false,
  onPathMarkerToggle = () => {},
  pathMarker = DEFAULT_PATH_MARKER_OPTIONS,
  onPathMarkerChange = () => {},
  quickPrayerPreviewEnabled = false,
  onQuickPrayerPreviewToggle = () => {},
  radiusMarkersEnabled = false,
  onRadiusMarkersToggle = () => {},
  radiusMarkers = DEFAULT_RADIUS_MARKERS_OPTIONS,
  onRadiusMarkersChange = () => {},
  specRegenTimerEnabled = false,
  onSpecRegenTimerToggle = () => {},
  specRegenTimer = DEFAULT_SPEC_REGEN_TIMER_OPTIONS,
  onSpecRegenTimerChange = () => {},
  spellReminderEnabled = false,
  onSpellReminderToggle = () => {},
  spellReminder = DEFAULT_SPELL_REMINDER_OPTIONS,
  onSpellReminderChange = () => {},
  targetTrueTileEnabled = false,
  onTargetTrueTileToggle = () => {},
  targetTrueTile = DEFAULT_TARGET_TRUE_TILE_OPTIONS,
  onTargetTrueTileChange = () => {},
  statusBarsEnabled,
  onStatusBarsToggle,
  statusBarsShowValues,
  onStatusBarsShowValuesToggle,
  entityHiderEnabled,
  onEntityHiderToggle,
  entityHider,
  onEntityHiderOptionToggle,
  tzhaarHpTrackerEnabled,
  tobMistakesEnabled,
  onTobMistakesToggle,
  annoyanceMuteEnabled,
  onAnnoyanceMuteToggle,
  onTzhaarHpTrackerToggle,
  tzhaarHpTracker,
  onTzhaarHpTrackerChange,
  infernoAdditionsEnabled,
  onInfernoAdditionsToggle,
  infernoAdditions,
  onInfernoAdditionsChange,
  colosseumAdditionsEnabled,
  onColosseumAdditionsToggle,
  colosseumAdditions,
  onColosseumAdditionsChange,
  leviathanAdditionsEnabled,
  onLeviathanAdditionsToggle,
  leviathanAdditions,
  onLeviathanAdditionsChange,
  vardorvisAdditionsEnabled,
  onVardorvisAdditionsToggle,
  vardorvisAdditions,
  onVardorvisAdditionsChange,
  uiScale,
  onUiScaleChange,
  fixedLayoutScale,
  onFixedLayoutScaleChange,
  fixedLayoutIntegerScaling,
  onFixedLayoutIntegerScalingChange,
  stretchedModePluginEnabled,
  onStretchedModePluginToggle,
  autoOverlayScaleEnabled,
  onAutoOverlayScaleToggle,
  fixedLayout = false,
  mobileLayout = false,
  compactOrbsEnabled,
  onCompactOrbsToggle,
  compactOrbsLayout,
  onCompactOrbsLayoutChange,
  compactOrbsOrder,
  onCompactOrbsOrderChange,
}) => {
  const layoutKey = formatKeyName(useUnifiedKeybinds().ui.adjustLayout);
  const [expandedPlugins, setExpandedPlugins] = useState<Record<string, boolean>>({});
  const [collapsedGroups, setCollapsedGroups] = useState<Partial<Record<PluginGroupId, boolean>>>({});
  const contentRef = useRef<HTMLDivElement>(null);
  const search = useSidebarSearch('plugins', visible);
  const { fieldId, resultsId } = useSearchIds();
  // A reveal of `plugins.<key>` or one of its options opens its group and row, then scrolls to the target.
  useRevealInScroller('plugins', contentRef, (id) => {
    const pluginKey = id.split('.')[1] as PluginKey | undefined;
    if (!pluginKey) return;
    const groupId = PLUGIN_GROUP_BY_KEY[pluginKey];
    if (groupId) {
      setCollapsedGroups((prev) => (prev[groupId] ? { ...prev, [groupId]: false } : prev));
    }
    setExpandedPlugins((prev) => applyPluginSettingsEvent(prev, { pluginKey, expanded: true }));
  });
  const [editingWidth, setEditingWidth] = useState<Record<string, string>>({});
  const [editingLineWidth, setEditingLineWidth] = useState<string | null>(null);
  const [editingTileWidth, setEditingTileWidth] = useState<string | null>(null);
  const [editingGridWidth, setEditingGridWidth] = useState<string | null>(null);
  // The orb awaiting a swap partner, or null when nothing is picked. Keyed by
  // orb id rather than slot index so a layout switch or a cross-tab order
  // update cannot leave the pick aimed at a different orb.
  const [compactOrbSwapPick, setCompactOrbSwapPick] = useState<CompactOrbId | null>(null);
  // Fixed and Mobile size their chrome from the client frame: neither honors Compact Orbs or UI scale.
  const pinnedLayout = fixedLayout || mobileLayout;
  const showHpTracker = isEncounterPluginShown('tzhaarHpTracker', encounterKind);
  const showInfernoAdditions = isEncounterPluginShown('infernoAdditions', encounterKind);
  const showColosseumAdditions = isEncounterPluginShown('colosseumAdditions', encounterKind);
  const showColosseumHelper = isEncounterPluginShown('colosseumHelper', encounterKind);
  const showSetTimer = !!setTimer && isEncounterPluginShown('setTimer', encounterKind);
  const showLeviathanAdditions = isEncounterPluginShown('leviathanAdditions', encounterKind);
  const showVardorvisAdditions = isEncounterPluginShown('vardorvisAdditions', encounterKind);
  const showAnnoyanceMute = isEncounterPluginShown('annoyanceMute', encounterKind);
  const showTobMistakes = isEncounterPluginShown('tobMistakes', encounterKind);
  const hasEncounterPlugins =
    showHpTracker ||
    showInfernoAdditions ||
    showColosseumAdditions ||
    showColosseumHelper ||
    showSetTimer ||
    showLeviathanAdditions ||
    showVardorvisAdditions ||
    showTobMistakes ||
    showAnnoyanceMute;
  const encounterSectionName = hasEncounterPlugins ? encounterPluginSectionName(encounterKind) : null;
  const shownEncounterRows: readonly [boolean, boolean][] = [
    [showAnnoyanceMute, annoyanceMuteEnabled],
    [showColosseumAdditions, colosseumAdditionsEnabled],
    [showColosseumHelper, colosseumHelperEnabled],
    [showInfernoAdditions, infernoAdditionsEnabled],
    [showLeviathanAdditions, leviathanAdditionsEnabled],
    [showTobMistakes, tobMistakesEnabled],
    [showHpTracker, tzhaarHpTrackerEnabled],
    [showSetTimer, Boolean(setTimer?.enabled)],
    [showVardorvisAdditions, vardorvisAdditionsEnabled],
  ];
  const encounterActiveCount = shownEncounterRows.filter(([shown, on]) => shown && on).length;
  const encounterTotalCount = shownEncounterRows.filter(([shown]) => shown).length;
  const combatTimersActive = [
    attackTimerMetronomeEnabled,
    bossHealthBarEnabled,
    bossHealthIndicatorsEnabled,
    consumableCooldownsEnabled,
    showDetailedDps,
    monsterHpPercentageEnabled,
    specRegenTimerEnabled,
    spellReminderEnabled,
    tickAudioMetronomeEnabled,
    showTickCounter,
    visualTicksEnabled,
  ].filter(Boolean).length;
  const prayerHudActive = [
    compactOrbsEnabled,
    showInventoryTags,
    prayerEnabled,
    prayerFlickEnabled,
    quickPrayerPreviewEnabled,
    statusBarsEnabled,
    stretchedModePluginEnabled,
    xpDropsEnabled,
  ].filter(Boolean).length;
  const tilesEntitiesActive = [
    dynamicLineOfSightEnabled,
    entityHiderEnabled,
    showLineMarkers,
    showNpcHighlights,
    pathMarkerEnabled,
    radiusMarkersEnabled,
    targetTrueTileEnabled,
    tileGridEnabled,
    tileIndicatorsEnabled,
    showTileMarkers,
  ].filter(Boolean).length;
  const controlsCameraActive = [
    animationSmoothingEnabled,
    antiDragEnabled,
    cameraPluginEnabled,
    customMenuSwapsEnabled,
    instantInventoryEnabled,
  ].filter(Boolean).length;

  // A pick made before the layout changed would otherwise sit armed behind the disabled slots and
  // complete a swap on the first click after switching back.
  useEffect(() => {
    if (pinnedLayout) setCompactOrbSwapPick(null);
  }, [pinnedLayout]);

  const toggleExpand = (plugin: string) => {
    setExpandedPlugins((prev) => ({
      ...prev,
      [plugin]: !prev[plugin],
    }));
  };

  const toggleGroup = (groupId: PluginGroupId) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  // Let the Plugins tour open and close the row it shows as its step is spotlighted, so the player
  // sees an open row (its description and options) without finding the arrow first.
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<PluginSettingsEventDetail>).detail;
      if (detail?.expanded && detail.pluginKey) {
        const groupId = PLUGIN_GROUP_BY_KEY[detail.pluginKey as PluginKey];
        if (groupId) {
          setCollapsedGroups((prev) => (prev[groupId] ? { ...prev, [groupId]: false } : prev));
        }
      }
      setExpandedPlugins((prev) => applyPluginSettingsEvent(prev, detail));
    };
    window.addEventListener(TUTORIAL_PLUGIN_SETTINGS_EVENT, handler);
    return () => window.removeEventListener(TUTORIAL_PLUGIN_SETTINGS_EVENT, handler);
  }, []);

  const npcHighlightGroups = (() => {
    const groups = new Map<number, { npcName: string; entries: NpcHighlightEntry[] }>();
    for (const highlight of npcHighlights) {
      const group = groups.get(highlight.npcTypeId);
      if (group) {
        group.entries.push(highlight);
      } else {
        groups.set(highlight.npcTypeId, { npcName: highlight.npcName, entries: [highlight] });
      }
    }
    return [...groups.entries()].map(([npcTypeId, group]) => ({ npcTypeId, ...group }));
  })();

  const modeLabelByValue = new Map(NPC_HIGHLIGHT_MODES.map((mode) => [mode.value, mode.label]));

  const compactOrbIcons: Record<CompactOrbId, string> = {
    hitpoints: MINIMAP.orbHitpointsIcon,
    prayer: MINIMAP.orbPrayerIcon,
    run: MINIMAP.orbRunIcon,
    special: MINIMAP.orbSpecialIcon,
  };

  const replayLocks = useMemo<ReplayLocks>(
    () => ({
      snapshot: pluginsReadOnly,
      markers: markersReadOnly,
      layout: layoutReadOnly,
      unavailable: replaying,
    }),
    [pluginsReadOnly, markersReadOnly, layoutReadOnly, replaying],
  );

  return (
    <ReplayLocksContext.Provider value={replayLocks}>
      {/* Text-free sibling carrying the panel's cast shadow, so .plugins-overlay
          stays a provably-opaque layer and keeps subpixel/bilevel text AA.
          See the note in SettingsSidebar.css. */}
      {!docked && <div className={`plugins-overlay-shadow ${visible ? 'open' : ''}`} aria-hidden="true" />}
      <aside
        className={`plugins-overlay${docked ? ' plugins-overlay--docked' : ''} ${visible ? 'open' : ''}`}
        {...(docked ? {} : sheet.drawer)}
        inert={!visible ? true : undefined}
        onTransitionEnd={(e) => {
          if (docked || e.target !== e.currentTarget || e.propertyName !== 'transform') return;
          window.dispatchEvent(
            new CustomEvent(visible ? TUTORIAL_PLUGINS_OPENED_EVENT : TUTORIAL_PLUGINS_CLOSED_EVENT),
          );
        }}
      >
        <div className="panel-header">
          <h2 className="panel-title">{docked ? 'Configuration' : 'Plugins'}</h2>
          <div className="panel-header-icons">
            <SidebarSearchToggle search={search} fieldId={fieldId} />
            {!docked && (
              <>
                {/* Dismissing the sidebar is not one of its actions, so it stands apart from them; and
                    an X in a header needs no hint. */}
                <span className="panel-header-divider" aria-hidden="true" />
                <CloseButton
                  className="panel-close-button"
                  {...sheet.close}
                  onClick={onClose}
                  aria-label="Close plugins"
                />
              </>
            )}
          </div>
        </div>

        <SidebarSearchBar
          search={search}
          fieldId={fieldId}
          resultsId={resultsId}
          className="drawer-search-bar--plugins"
        />

        <div className="drawer-search-body">
          {/* Covered, not unmounted, while searching: clearing returns to the same place. */}
          <div className="plugins-content" ref={contentRef} inert={search.active ? true : undefined}>
            {docked && onOpenRuneliteConfig && (
              <div className="rl-pinned-core-row">
                <button type="button" className="rl-pinned-core-btn" onClick={onOpenRuneliteConfig}>
                  <img src="/assets/runelite/runelite_16.png" alt="" className="rl-pinned-core-icon" />
                  <span className="rl-pinned-core-label">RuneLite</span>
                  <img src="/assets/runelite/config_icon.png" alt="" className="rl-pinned-core-gear" />
                </button>
                {scenarioBuilderPlugin && (
                  <div className="rl-pinned-plugin-row">
                    <button
                      type="button"
                      className="rl-pinned-core-btn"
                      style={{ flex: 1 }}
                      onClick={scenarioBuilderPlugin.onOpen}
                      title="Open Colosseum / Inferno Scenario Builder"
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="#dc8a00"
                        strokeWidth="1.3"
                        aria-hidden="true"
                      >
                        <rect x="2" y="2" width="12" height="12" rx="1" />
                        <path d="M6 2v12M10 2v12M2 6h12M2 10h12" />
                      </svg>
                      <span className="rl-pinned-core-label">Scenario Builder</span>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Toggle Scenario Builder plugin"
                      aria-checked={scenarioBuilderPlugin.enabled}
                      className={`rl-switch${scenarioBuilderPlugin.enabled ? ' rl-switch--on' : ''}`}
                      onClick={scenarioBuilderPlugin.onToggle}
                    />
                  </div>
                )}
              </div>
            )}
            {encounterSectionName && (
              <PluginGroup
                groupId="encounter"
                title={encounterSectionName}
                activeCount={encounterActiveCount}
                totalCount={encounterTotalCount}
                collapsed={!!collapsedGroups.encounter}
                onToggleCollapse={() => toggleGroup('encounter')}
              >
                {showAnnoyanceMute && (
                  <PluginRow
                    label="Annoyance Mute"
                    pluginKey="annoyanceMute"
                    scope={ENCOUNTER_PLUGINS.annoyanceMute.label}
                    isOn={annoyanceMuteEnabled}
                    onToggle={onAnnoyanceMuteToggle}
                    expanded={expandedPlugins.annoyanceMute}
                    onToggleExpand={() => toggleExpand('annoyanceMute')}
                  />
                )}

                {showColosseumAdditions && (
                  <PluginRow
                    label="Colosseum Additions"
                    pluginKey="colosseumAdditions"
                    scope={ENCOUNTER_PLUGINS.colosseumAdditions.label}
                    isOn={colosseumAdditionsEnabled}
                    onToggle={onColosseumAdditionsToggle}
                    expanded={expandedPlugins.colosseumAdditions}
                    onToggleExpand={() => toggleExpand('colosseumAdditions')}
                  >
                    <PillarAdditionsSettings
                      pluginKey="colosseumAdditions"
                      options={colosseumAdditions}
                      onChange={onColosseumAdditionsChange}
                    />
                  </PluginRow>
                )}

                {showColosseumHelper && (
                  <PluginRow
                    label="Sol Survivor"
                    pluginKey="colosseumHelper"
                    scope={ENCOUNTER_PLUGINS.colosseumHelper.label}
                    isOn={colosseumHelperEnabled}
                    onToggle={onColosseumHelperToggle}
                    expanded={expandedPlugins.colosseumHelper}
                    onToggleExpand={() => toggleExpand('colosseumHelper')}
                  >
                    <SettingRow
                      isModified={
                        colosseumHelper.showWaveTickCounter !== DEFAULT_COLOSSEUM_HELPER_OPTIONS.showWaveTickCounter
                      }
                      onReset={() =>
                        onColosseumHelperChange({
                          ...colosseumHelper,
                          showWaveTickCounter: DEFAULT_COLOSSEUM_HELPER_OPTIONS.showWaveTickCounter,
                        })
                      }
                      searchId={pluginSearchId('colosseumHelper', 'Elapsed ticks')}
                    >
                      <OsrsCheckbox
                        label="Show elapsed wave ticks"
                        checked={colosseumHelper.showWaveTickCounter}
                        onChange={() =>
                          onColosseumHelperChange({
                            ...colosseumHelper,
                            showWaveTickCounter: !colosseumHelper.showWaveTickCounter,
                          })
                        }
                      />
                    </SettingRow>
                    <SettingRow
                      isModified={
                        colosseumHelper.showReinforcementTimer !==
                        DEFAULT_COLOSSEUM_HELPER_OPTIONS.showReinforcementTimer
                      }
                      onReset={() =>
                        onColosseumHelperChange({
                          ...colosseumHelper,
                          showReinforcementTimer: DEFAULT_COLOSSEUM_HELPER_OPTIONS.showReinforcementTimer,
                        })
                      }
                      searchId={pluginSearchId('colosseumHelper', 'Reinforcement timer')}
                    >
                      <OsrsCheckbox
                        label="Reinforcement timer (T+66)"
                        checked={colosseumHelper.showReinforcementTimer}
                        onChange={() =>
                          onColosseumHelperChange({
                            ...colosseumHelper,
                            showReinforcementTimer: !colosseumHelper.showReinforcementTimer,
                          })
                        }
                      />
                    </SettingRow>
                    <SettingRow
                      isModified={
                        colosseumHelper.reinforcementInTicks !== DEFAULT_COLOSSEUM_HELPER_OPTIONS.reinforcementInTicks
                      }
                      onReset={() =>
                        onColosseumHelperChange({
                          ...colosseumHelper,
                          reinforcementInTicks: DEFAULT_COLOSSEUM_HELPER_OPTIONS.reinforcementInTicks,
                        })
                      }
                      searchId={pluginSearchId('colosseumHelper', 'Show in ticks')}
                    >
                      <OsrsCheckbox
                        label="Show reinforcement timer in ticks"
                        checked={colosseumHelper.reinforcementInTicks}
                        onChange={() =>
                          onColosseumHelperChange({
                            ...colosseumHelper,
                            reinforcementInTicks: !colosseumHelper.reinforcementInTicks,
                          })
                        }
                      />
                    </SettingRow>
                    <SettingRow
                      isModified={colosseumHelper.showDoomCounter !== DEFAULT_COLOSSEUM_HELPER_OPTIONS.showDoomCounter}
                      onReset={() =>
                        onColosseumHelperChange({
                          ...colosseumHelper,
                          showDoomCounter: DEFAULT_COLOSSEUM_HELPER_OPTIONS.showDoomCounter,
                        })
                      }
                      searchId={pluginSearchId('colosseumHelper', 'Doom stacks')}
                    >
                      <OsrsCheckbox
                        label="Doom stacks infobox"
                        checked={colosseumHelper.showDoomCounter}
                        onChange={() =>
                          onColosseumHelperChange({
                            ...colosseumHelper,
                            showDoomCounter: !colosseumHelper.showDoomCounter,
                          })
                        }
                      />
                    </SettingRow>
                    <SettingRow
                      isModified={
                        colosseumHelper.showMistakeCounter !== DEFAULT_COLOSSEUM_HELPER_OPTIONS.showMistakeCounter
                      }
                      onReset={() =>
                        onColosseumHelperChange({
                          ...colosseumHelper,
                          showMistakeCounter: DEFAULT_COLOSSEUM_HELPER_OPTIONS.showMistakeCounter,
                        })
                      }
                      searchId={pluginSearchId('colosseumHelper', 'Mistake counter')}
                    >
                      <OsrsCheckbox
                        label="Off-prayer mistake counter"
                        checked={colosseumHelper.showMistakeCounter}
                        onChange={() =>
                          onColosseumHelperChange({
                            ...colosseumHelper,
                            showMistakeCounter: !colosseumHelper.showMistakeCounter,
                          })
                        }
                      />
                    </SettingRow>
                  </PluginRow>
                )}

                {showInfernoAdditions && (
                  <PluginRow
                    label="Inferno Additions"
                    pluginKey="infernoAdditions"
                    scope={ENCOUNTER_PLUGINS.infernoAdditions.label}
                    isOn={infernoAdditionsEnabled}
                    onToggle={onInfernoAdditionsToggle}
                    expanded={expandedPlugins.infernoAdditions}
                    onToggleExpand={() => toggleExpand('infernoAdditions')}
                  >
                    <PillarAdditionsSettings
                      pluginKey="infernoAdditions"
                      options={infernoAdditions}
                      onChange={onInfernoAdditionsChange}
                    />
                  </PluginRow>
                )}

                {showLeviathanAdditions && (
                  <PluginRow
                    label="Leviathan Additions"
                    pluginKey="leviathanAdditions"
                    scope={ENCOUNTER_PLUGINS.leviathanAdditions.label}
                    isOn={leviathanAdditionsEnabled}
                    onToggle={onLeviathanAdditionsToggle}
                    expanded={expandedPlugins.leviathanAdditions}
                    onToggleExpand={() => toggleExpand('leviathanAdditions')}
                  >
                    <LeviathanAdditionsSettings options={leviathanAdditions} onChange={onLeviathanAdditionsChange} />
                  </PluginRow>
                )}

                {showTobMistakes && (
                  <PluginRow
                    label="ToB Mistake Tracker"
                    pluginKey="tobMistakes"
                    scope={ENCOUNTER_PLUGINS.tobMistakes.label}
                    isOn={tobMistakesEnabled}
                    onToggle={onTobMistakesToggle}
                    expanded={expandedPlugins.tobMistakes}
                    onToggleExpand={() => toggleExpand('tobMistakes')}
                  />
                )}

                {showHpTracker && (
                  <PluginRow
                    label="TzHaar HP Tracker"
                    pluginKey="tzhaarHpTracker"
                    scope={ENCOUNTER_PLUGINS.tzhaarHpTracker.label}
                    isOn={tzhaarHpTrackerEnabled}
                    onToggle={onTzhaarHpTrackerToggle}
                    expanded={expandedPlugins.tzhaarHpTracker}
                    onToggleExpand={() => toggleExpand('tzhaarHpTracker')}
                  >
                    <div className="plugin-group" data-search-id={pluginSearchId('tzhaarHpTracker', 'Show HP')}>
                      <div className="plugin-group-label">Show HP</div>
                      <SettingRow
                        // Anchored on its group, so a reveal marks the title with it.
                        searchId={null}
                        isModified={tzhaarHpTracker.showHp !== DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.showHp}
                        onReset={() =>
                          onTzhaarHpTrackerChange({
                            ...tzhaarHpTracker,
                            showHp: DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.showHp,
                          })
                        }
                      >
                        <select
                          value={tzhaarHpTracker.showHp}
                          onChange={(event) => {
                            const showHp = TZHAAR_HP_LOCATIONS.find(
                              (option) => option.value === event.target.value,
                            )?.value;
                            if (showHp) onTzhaarHpTrackerChange({ ...tzhaarHpTracker, showHp });
                          }}
                          className="select-input"
                          aria-label="Show HP"
                        >
                          {TZHAAR_HP_LOCATIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </SettingRow>
                    </div>
                    <div className="plugin-group" data-search-id={pluginSearchId('tzhaarHpTracker', 'Highlight style')}>
                      <div className="plugin-group-label">Highlight style</div>
                      <SettingRow
                        // Anchored on its group, so a reveal marks the title with it.
                        searchId={null}
                        isModified={tzhaarHpTracker.highlightStyle !== DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.highlightStyle}
                        onReset={() =>
                          onTzhaarHpTrackerChange({
                            ...tzhaarHpTracker,
                            highlightStyle: DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.highlightStyle,
                          })
                        }
                      >
                        <select
                          value={tzhaarHpTracker.highlightStyle}
                          onChange={(event) => {
                            const highlightStyle = TZHAAR_HIGHLIGHT_STYLES.find(
                              (option) => option.value === event.target.value,
                            )?.value;
                            if (highlightStyle) onTzhaarHpTrackerChange({ ...tzhaarHpTracker, highlightStyle });
                          }}
                          className="select-input"
                          aria-label="Highlight style"
                        >
                          {TZHAAR_HIGHLIGHT_STYLES.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </SettingRow>
                    </div>
                    <div
                      className="plugin-group"
                      data-search-id={pluginSearchId('tzhaarHpTracker', 'Dynamic HP color')}
                    >
                      <div className="plugin-group-label">Dynamic HP color</div>
                      <SettingRow
                        // Anchored on its group, so a reveal marks the title with it.
                        searchId={null}
                        isModified={tzhaarHpTracker.dynamicColor !== DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.dynamicColor}
                        onReset={() =>
                          onTzhaarHpTrackerChange({
                            ...tzhaarHpTracker,
                            dynamicColor: DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.dynamicColor,
                          })
                        }
                      >
                        <select
                          value={tzhaarHpTracker.dynamicColor}
                          onChange={(event) => {
                            const dynamicColor = TZHAAR_DYNAMIC_COLORS.find(
                              (option) => option.value === event.target.value,
                            )?.value;
                            if (dynamicColor) onTzhaarHpTrackerChange({ ...tzhaarHpTracker, dynamicColor });
                          }}
                          className="select-input"
                          aria-label="Dynamic HP color"
                        >
                          {TZHAAR_DYNAMIC_COLORS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </SettingRow>
                    </div>
                    <SettingRow
                      isModified={tzhaarHpTracker.recolorMenu !== DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.recolorMenu}
                      onReset={() =>
                        onTzhaarHpTrackerChange({
                          ...tzhaarHpTracker,
                          recolorMenu: DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.recolorMenu,
                        })
                      }
                      searchId={pluginSearchId('tzhaarHpTracker', 'Recolor menu')}
                    >
                      <OsrsCheckbox
                        label="Recolor menu"
                        checked={tzhaarHpTracker.recolorMenu}
                        onChange={() =>
                          onTzhaarHpTrackerChange({ ...tzhaarHpTracker, recolorMenu: !tzhaarHpTracker.recolorMenu })
                        }
                      />
                    </SettingRow>
                    <SettingRow
                      isModified={tzhaarHpTracker.hideDead !== DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.hideDead}
                      onReset={() =>
                        onTzhaarHpTrackerChange({
                          ...tzhaarHpTracker,
                          hideDead: DEFAULT_TZHAAR_HP_TRACKER_OPTIONS.hideDead,
                        })
                      }
                      searchId={pluginSearchId('tzhaarHpTracker', 'Hide dead NPCs')}
                    >
                      <OsrsCheckbox
                        label="Hide dead NPCs"
                        checked={tzhaarHpTracker.hideDead}
                        onChange={() =>
                          onTzhaarHpTrackerChange({ ...tzhaarHpTracker, hideDead: !tzhaarHpTracker.hideDead })
                        }
                      />
                    </SettingRow>
                  </PluginRow>
                )}

                {showSetTimer && setTimer && (
                  <PluginRow
                    label="Zuk Set Timer"
                    pluginKey="setTimer"
                    scope={ENCOUNTER_PLUGINS.setTimer.label}
                    isOn={setTimer.enabled}
                    onToggle={setTimer.onToggle}
                    expanded={expandedPlugins.setTimer}
                    onToggleExpand={() => toggleExpand('setTimer')}
                  >
                    <div data-search-id={pluginSearchId('setTimer', 'Shortcuts')}>
                      <KeybindingsContent group={PLUGIN_KEYBINDS.zukSetTimerAdvance.group} readOnly={replaying} />
                    </div>
                  </PluginRow>
                )}

                {showVardorvisAdditions && (
                  <PluginRow
                    label="Vardorvis Additions"
                    pluginKey="vardorvisAdditions"
                    scope={ENCOUNTER_PLUGINS.vardorvisAdditions.label}
                    isOn={vardorvisAdditionsEnabled}
                    onToggle={onVardorvisAdditionsToggle}
                    expanded={expandedPlugins.vardorvisAdditions}
                    onToggleExpand={() => toggleExpand('vardorvisAdditions')}
                  >
                    <VardorvisAdditionsSettings options={vardorvisAdditions} onChange={onVardorvisAdditionsChange} />
                  </PluginRow>
                )}
              </PluginGroup>
            )}

            <PluginGroup
              groupId="combatTimers"
              title="Combat & Timers"
              activeCount={combatTimersActive}
              totalCount={11}
              collapsed={!!collapsedGroups.combatTimers}
              onToggleCollapse={() => toggleGroup('combatTimers')}
            >
              <PluginRow
                label="Attack Timer Metronome"
                pluginKey="attackTimerMetronome"
                isOn={attackTimerMetronomeEnabled}
                onToggle={onAttackTimerMetronomeToggle}
                expanded={expandedPlugins.attackTimerMetronome}
                onToggleExpand={() => toggleExpand('attackTimerMetronome')}
              >
                <SettingRow
                  isModified={attackTimerMetronomeShowBar !== D.attackTimerMetronomeShowBar}
                  onReset={() => {
                    if (attackTimerMetronomeShowBar !== D.attackTimerMetronomeShowBar)
                      onAttackTimerMetronomeShowBarToggle();
                  }}
                  searchId={pluginSearchId('attackTimerMetronome', 'Show Attack Bar')}
                >
                  <OsrsCheckbox
                    label="Show Attack Bar"
                    checked={attackTimerMetronomeShowBar}
                    onChange={() => onAttackTimerMetronomeShowBarToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={attackTimerMetronomeShowTicks !== D.attackTimerMetronomeShowTicks}
                  onReset={() => {
                    if (attackTimerMetronomeShowTicks !== D.attackTimerMetronomeShowTicks) {
                      onAttackTimerMetronomeShowTicksToggle();
                    }
                  }}
                  searchId={pluginSearchId('attackTimerMetronome', 'Show Attack Cooldown Ticks')}
                >
                  <OsrsCheckbox
                    label="Show Attack Cooldown Ticks"
                    checked={attackTimerMetronomeShowTicks}
                    onChange={() => onAttackTimerMetronomeShowTicksToggle()}
                  />
                </SettingRow>
                <OverheadNumberPlacementRows
                  pluginKey="attackTimerMetronome"
                  placement={{
                    fontSize: attackTimerMetronomeFontSize,
                    abovePrayerIcon: attackTimerMetronomeAbovePrayerIcon,
                    offsetX: attackTimerMetronomeOffsetX,
                    offsetY: attackTimerMetronomeOffsetY,
                  }}
                  defaults={{
                    fontSize: D.attackTimerMetronomeFontSize,
                    abovePrayerIcon: D.attackTimerMetronomeAbovePrayerIcon,
                    offsetX: D.attackTimerMetronomeOffsetX,
                    offsetY: D.attackTimerMetronomeOffsetY,
                  }}
                  disabled={!attackTimerMetronomeShowTicks}
                  onAbovePrayerIconToggle={onAttackTimerMetronomeAbovePrayerIconToggle}
                  onOffsetChange={onAttackTimerMetronomeOffsetChange}
                  onFontSizeChange={onAttackTimerMetronomeFontSizeChange}
                />
              </PluginRow>

              <PluginRow
                label="Boss Health Bar"
                pluginKey="bossHealthBar"
                isOn={bossHealthBarEnabled}
                onToggle={onBossHealthBarToggle}
                expanded={expandedPlugins.bossHealthBar}
                onToggleExpand={() => toggleExpand('bossHealthBar')}
              >
                <SettingRow
                  isModified={bossHealthBarShowName !== BOSS_HEALTH_BAR_DEFAULTS.showName}
                  onReset={() => {
                    if (bossHealthBarShowName !== BOSS_HEALTH_BAR_DEFAULTS.showName) onBossHealthBarShowNameToggle();
                  }}
                  searchId={pluginSearchId('bossHealthBar', 'Show boss name')}
                >
                  <OsrsCheckbox
                    label="Show boss name"
                    checked={bossHealthBarShowName}
                    onChange={() => onBossHealthBarShowNameToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={bossHealthBarShowValues !== BOSS_HEALTH_BAR_DEFAULTS.showValues}
                  onReset={() => {
                    if (bossHealthBarShowValues !== BOSS_HEALTH_BAR_DEFAULTS.showValues)
                      onBossHealthBarShowValuesToggle();
                  }}
                  searchId={pluginSearchId('bossHealthBar', 'Show hitpoints')}
                >
                  <OsrsCheckbox
                    label="Show hitpoints"
                    checked={bossHealthBarShowValues}
                    onChange={() => onBossHealthBarShowValuesToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={bossHealthBarShowPercentage !== BOSS_HEALTH_BAR_DEFAULTS.showPercentage}
                  onReset={() => {
                    if (bossHealthBarShowPercentage !== BOSS_HEALTH_BAR_DEFAULTS.showPercentage)
                      onBossHealthBarShowPercentageToggle();
                  }}
                  searchId={pluginSearchId('bossHealthBar', 'Show percentage')}
                >
                  <OsrsCheckbox
                    label="Show percentage"
                    checked={bossHealthBarShowPercentage}
                    onChange={() => onBossHealthBarShowPercentageToggle()}
                  />
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Boss Health Indicators"
                pluginKey="bossHealthIndicators"
                isOn={bossHealthIndicatorsEnabled}
                onToggle={onBossHealthIndicatorsToggle}
                expanded={expandedPlugins.bossHealthIndicators}
                onToggleExpand={() => toggleExpand('bossHealthIndicators')}
              >
                <SettingRow
                  isModified={
                    bossHealthIndicators.showBossThresholds !==
                    DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.showBossThresholds
                  }
                  onReset={() =>
                    onBossHealthIndicatorsChange({
                      ...bossHealthIndicators,
                      showBossThresholds: DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.showBossThresholds,
                    })
                  }
                  searchId={pluginSearchId('bossHealthIndicators', 'Boss phase markers')}
                >
                  <OsrsCheckbox
                    label="Boss phase markers"
                    checked={bossHealthIndicators.showBossThresholds}
                    onChange={() =>
                      onBossHealthIndicatorsChange({
                        ...bossHealthIndicators,
                        showBossThresholds: !bossHealthIndicators.showBossThresholds,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={
                    bossHealthIndicators.customPercentages !== DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.customPercentages
                  }
                  onReset={() =>
                    onBossHealthIndicatorsChange({
                      ...bossHealthIndicators,
                      customPercentages: DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.customPercentages,
                    })
                  }
                  searchId={pluginSearchId('bossHealthIndicators', 'Custom percentages')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Custom %:</span>
                    <input
                      type="text"
                      className="osrs-number-input"
                      style={{ width: 96, textAlign: 'left', paddingInline: 6 }}
                      placeholder="25, 50, 75"
                      aria-label="Custom percentages"
                      value={bossHealthIndicators.customPercentages}
                      onChange={(e) =>
                        onBossHealthIndicatorsChange({
                          ...bossHealthIndicators,
                          customPercentages: e.target.value,
                        })
                      }
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={
                    bossHealthIndicators.markerColor.toLowerCase() !==
                    DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.markerColor
                  }
                  onReset={() =>
                    onBossHealthIndicatorsChange({
                      ...bossHealthIndicators,
                      markerColor: DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.markerColor,
                    })
                  }
                  searchId={pluginSearchId('bossHealthIndicators', 'Marker color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Marker color:</span>
                    <TileIndicatorColorInput
                      color={bossHealthIndicators.markerColor}
                      onCommit={(color) =>
                        onBossHealthIndicatorsChange({ ...bossHealthIndicators, markerColor: color.toLowerCase() })
                      }
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={bossHealthIndicators.showLabels !== DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.showLabels}
                  onReset={() =>
                    onBossHealthIndicatorsChange({
                      ...bossHealthIndicators,
                      showLabels: DEFAULT_BOSS_HEALTH_INDICATORS_OPTIONS.showLabels,
                    })
                  }
                  searchId={pluginSearchId('bossHealthIndicators', 'Show labels')}
                >
                  <OsrsCheckbox
                    label="Show labels"
                    checked={bossHealthIndicators.showLabels}
                    onChange={() =>
                      onBossHealthIndicatorsChange({
                        ...bossHealthIndicators,
                        showLabels: !bossHealthIndicators.showLabels,
                      })
                    }
                  />
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Consumable Cooldowns"
                pluginKey="consumableCooldowns"
                isOn={consumableCooldownsEnabled}
                onToggle={onConsumableCooldownsToggle}
                expanded={expandedPlugins.consumableCooldowns}
                onToggleExpand={() => toggleExpand('consumableCooldowns')}
              >
                <SettingRow
                  isModified={consumableCooldowns.showFood !== DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showFood}
                  onReset={() =>
                    onConsumableCooldownsChange({
                      ...consumableCooldowns,
                      showFood: DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showFood,
                    })
                  }
                  searchId={pluginSearchId('consumableCooldowns', 'Show food')}
                >
                  <OsrsCheckbox
                    label="Show food"
                    checked={consumableCooldowns.showFood}
                    onChange={() =>
                      onConsumableCooldownsChange({
                        ...consumableCooldowns,
                        showFood: !consumableCooldowns.showFood,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={consumableCooldowns.showComboFood !== DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showComboFood}
                  onReset={() =>
                    onConsumableCooldownsChange({
                      ...consumableCooldowns,
                      showComboFood: DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showComboFood,
                    })
                  }
                  searchId={pluginSearchId('consumableCooldowns', 'Show combo food')}
                >
                  <OsrsCheckbox
                    label="Show combo food"
                    checked={consumableCooldowns.showComboFood}
                    onChange={() =>
                      onConsumableCooldownsChange({
                        ...consumableCooldowns,
                        showComboFood: !consumableCooldowns.showComboFood,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={consumableCooldowns.showPotions !== DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showPotions}
                  onReset={() =>
                    onConsumableCooldownsChange({
                      ...consumableCooldowns,
                      showPotions: DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showPotions,
                    })
                  }
                  searchId={pluginSearchId('consumableCooldowns', 'Show potions')}
                >
                  <OsrsCheckbox
                    label="Show potions"
                    checked={consumableCooldowns.showPotions}
                    onChange={() =>
                      onConsumableCooldownsChange({
                        ...consumableCooldowns,
                        showPotions: !consumableCooldowns.showPotions,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={consumableCooldowns.showTicks !== DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showTicks}
                  onReset={() =>
                    onConsumableCooldownsChange({
                      ...consumableCooldowns,
                      showTicks: DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.showTicks,
                    })
                  }
                  searchId={pluginSearchId('consumableCooldowns', 'Display in ticks')}
                >
                  <OsrsCheckbox
                    label="Display in ticks"
                    checked={consumableCooldowns.showTicks}
                    onChange={() =>
                      onConsumableCooldownsChange({
                        ...consumableCooldowns,
                        showTicks: !consumableCooldowns.showTicks,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={
                    consumableCooldowns.textColor.toLowerCase() !== DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.textColor
                  }
                  onReset={() =>
                    onConsumableCooldownsChange({
                      ...consumableCooldowns,
                      textColor: DEFAULT_CONSUMABLE_COOLDOWNS_OPTIONS.textColor,
                    })
                  }
                  searchId={pluginSearchId('consumableCooldowns', 'Text color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Text color:</span>
                    <TileIndicatorColorInput
                      color={consumableCooldowns.textColor}
                      onCommit={(color) =>
                        onConsumableCooldownsChange({ ...consumableCooldowns, textColor: color.toLowerCase() })
                      }
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="DPS Overlay"
                pluginKey="dpsOverlay"
                isOn={showDetailedDps}
                onToggle={onShowDetailedDpsToggle}
                expanded={expandedPlugins.dpsOverlay}
                onToggleExpand={() => toggleExpand('dpsOverlay')}
              >
                <SettingRow
                  isModified={dpsOverlayShowDetails !== D.dpsOverlayShowDetails}
                  onReset={() => {
                    if (dpsOverlayShowDetails !== D.dpsOverlayShowDetails) onDpsOverlayShowDetailsToggle();
                  }}
                  searchId={pluginSearchId('dpsOverlay', 'Detailed DPS')}
                >
                  <OsrsCheckbox
                    label="Detailed DPS"
                    checked={dpsOverlayShowDetails}
                    onChange={() => onDpsOverlayShowDetailsToggle()}
                  />
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Monster Health Percentage"
                pluginKey="monsterHpPercentage"
                isOn={monsterHpPercentageEnabled}
                onToggle={onMonsterHpPercentageToggle}
                expanded={expandedPlugins.monsterHpPercentage}
                onToggleExpand={() => toggleExpand('monsterHpPercentage')}
              >
                <div className="plugin-group" data-search-id={pluginSearchId('monsterHpPercentage', 'Format')}>
                  <div className="plugin-group-label">Format</div>
                  <SettingRow
                    // Anchored on its group, so a reveal marks the title with it.
                    searchId={null}
                    isModified={monsterHpPercentage.format !== DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.format}
                    onReset={() =>
                      onMonsterHpPercentageChange({
                        ...monsterHpPercentage,
                        format: DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.format,
                      })
                    }
                  >
                    <select
                      value={monsterHpPercentage.format}
                      onChange={(event) => {
                        const format = MONSTER_HP_FORMATS.find((option) => option.value === event.target.value)?.value;
                        if (format) onMonsterHpPercentageChange({ ...monsterHpPercentage, format });
                      }}
                      className="select-input"
                      aria-label="Monster HP format"
                    >
                      {MONSTER_HP_FORMATS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </SettingRow>
                </div>
                <SettingRow
                  isModified={monsterHpPercentage.showDecimals !== DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.showDecimals}
                  onReset={() =>
                    onMonsterHpPercentageChange({
                      ...monsterHpPercentage,
                      showDecimals: DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.showDecimals,
                    })
                  }
                  searchId={pluginSearchId('monsterHpPercentage', 'Show decimals')}
                >
                  <OsrsCheckbox
                    label="Show decimals"
                    checked={monsterHpPercentage.showDecimals}
                    onChange={() =>
                      onMonsterHpPercentageChange({
                        ...monsterHpPercentage,
                        showDecimals: !monsterHpPercentage.showDecimals,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={monsterHpPercentage.hideFullHp !== DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.hideFullHp}
                  onReset={() =>
                    onMonsterHpPercentageChange({
                      ...monsterHpPercentage,
                      hideFullHp: DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.hideFullHp,
                    })
                  }
                  searchId={pluginSearchId('monsterHpPercentage', 'Hide undamaged')}
                >
                  <OsrsCheckbox
                    label="Hide full HP"
                    checked={monsterHpPercentage.hideFullHp}
                    onChange={() =>
                      onMonsterHpPercentageChange({
                        ...monsterHpPercentage,
                        hideFullHp: !monsterHpPercentage.hideFullHp,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={monsterHpPercentage.colorByHp !== DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.colorByHp}
                  onReset={() =>
                    onMonsterHpPercentageChange({
                      ...monsterHpPercentage,
                      colorByHp: DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.colorByHp,
                    })
                  }
                  searchId={pluginSearchId('monsterHpPercentage', 'Color by health')}
                >
                  <OsrsCheckbox
                    label="Color by HP"
                    checked={monsterHpPercentage.colorByHp}
                    onChange={() =>
                      onMonsterHpPercentageChange({
                        ...monsterHpPercentage,
                        colorByHp: !monsterHpPercentage.colorByHp,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={monsterHpPercentage.showInMenu !== DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.showInMenu}
                  onReset={() =>
                    onMonsterHpPercentageChange({
                      ...monsterHpPercentage,
                      showInMenu: DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.showInMenu,
                    })
                  }
                  searchId={pluginSearchId('monsterHpPercentage', 'Show in menu')}
                >
                  <OsrsCheckbox
                    label="Show in menu & hover"
                    checked={monsterHpPercentage.showInMenu}
                    onChange={() =>
                      onMonsterHpPercentageChange({
                        ...monsterHpPercentage,
                        showInMenu: !monsterHpPercentage.showInMenu,
                      })
                    }
                  />
                </SettingRow>
                <div className="plugin-group" data-search-id={pluginSearchId('monsterHpPercentage', 'Placement')}>
                  <div className="plugin-group-label">Placement</div>
                  <SettingRow
                    // Anchored on its group, so a reveal marks the title with it.
                    searchId={null}
                    isModified={monsterHpPercentage.placement !== DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.placement}
                    onReset={() =>
                      onMonsterHpPercentageChange({
                        ...monsterHpPercentage,
                        placement: DEFAULT_MONSTER_HP_PERCENTAGE_OPTIONS.placement,
                      })
                    }
                  >
                    <select
                      value={monsterHpPercentage.placement}
                      onChange={(event) => {
                        const placement = MONSTER_HP_PLACEMENTS.find(
                          (option) => option.value === event.target.value,
                        )?.value;
                        if (placement) onMonsterHpPercentageChange({ ...monsterHpPercentage, placement });
                      }}
                      className="select-input"
                      aria-label="Monster HP placement"
                    >
                      {MONSTER_HP_PLACEMENTS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </SettingRow>
                </div>
              </PluginRow>

              <PluginRow
                label="Spec Regen Timer"
                pluginKey="specRegenTimer"
                isOn={specRegenTimerEnabled}
                onToggle={onSpecRegenTimerToggle}
                expanded={expandedPlugins.specRegenTimer}
                onToggleExpand={() => toggleExpand('specRegenTimer')}
              >
                <SettingRow
                  isModified={specRegenTimer.showNextRegen !== DEFAULT_SPEC_REGEN_TIMER_OPTIONS.showNextRegen}
                  onReset={() =>
                    onSpecRegenTimerChange({
                      ...specRegenTimer,
                      showNextRegen: DEFAULT_SPEC_REGEN_TIMER_OPTIONS.showNextRegen,
                    })
                  }
                  searchId={pluginSearchId('specRegenTimer', 'Show next regen')}
                >
                  <OsrsCheckbox
                    label="Show next +10% in tooltip"
                    checked={specRegenTimer.showNextRegen}
                    onChange={() =>
                      onSpecRegenTimerChange({
                        ...specRegenTimer,
                        showNextRegen: !specRegenTimer.showNextRegen,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={specRegenTimer.showFullRegen !== DEFAULT_SPEC_REGEN_TIMER_OPTIONS.showFullRegen}
                  onReset={() =>
                    onSpecRegenTimerChange({
                      ...specRegenTimer,
                      showFullRegen: DEFAULT_SPEC_REGEN_TIMER_OPTIONS.showFullRegen,
                    })
                  }
                  searchId={pluginSearchId('specRegenTimer', 'Show full regen')}
                >
                  <OsrsCheckbox
                    label="Show full 100% in tooltip"
                    checked={specRegenTimer.showFullRegen}
                    onChange={() =>
                      onSpecRegenTimerChange({
                        ...specRegenTimer,
                        showFullRegen: !specRegenTimer.showFullRegen,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={specRegenTimer.showInfobox !== DEFAULT_SPEC_REGEN_TIMER_OPTIONS.showInfobox}
                  onReset={() =>
                    onSpecRegenTimerChange({
                      ...specRegenTimer,
                      showInfobox: DEFAULT_SPEC_REGEN_TIMER_OPTIONS.showInfobox,
                    })
                  }
                  searchId={pluginSearchId('specRegenTimer', 'Show infobox')}
                >
                  <OsrsCheckbox
                    label="Show regen infobox"
                    checked={specRegenTimer.showInfobox}
                    onChange={() =>
                      onSpecRegenTimerChange({
                        ...specRegenTimer,
                        showInfobox: !specRegenTimer.showInfobox,
                      })
                    }
                  />
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Spell Reminder"
                pluginKey="spellReminder"
                isOn={spellReminderEnabled}
                onToggle={onSpellReminderToggle}
                expanded={expandedPlugins.spellReminder}
                onToggleExpand={() => toggleExpand('spellReminder')}
              >
                <SettingRow
                  isModified={spellReminder.showThrallTimer !== DEFAULT_SPELL_REMINDER_OPTIONS.showThrallTimer}
                  onReset={() =>
                    onSpellReminderChange({
                      ...spellReminder,
                      showThrallTimer: DEFAULT_SPELL_REMINDER_OPTIONS.showThrallTimer,
                    })
                  }
                  searchId={pluginSearchId('spellReminder', 'Active thrall timer')}
                >
                  <OsrsCheckbox
                    label="Active thrall timer"
                    checked={spellReminder.showThrallTimer}
                    onChange={() =>
                      onSpellReminderChange({
                        ...spellReminder,
                        showThrallTimer: !spellReminder.showThrallTimer,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={spellReminder.remindThrall !== DEFAULT_SPELL_REMINDER_OPTIONS.remindThrall}
                  onReset={() =>
                    onSpellReminderChange({
                      ...spellReminder,
                      remindThrall: DEFAULT_SPELL_REMINDER_OPTIONS.remindThrall,
                    })
                  }
                  searchId={pluginSearchId('spellReminder', 'Thrall alert')}
                >
                  <OsrsCheckbox
                    label="Remind when thrall expires"
                    checked={spellReminder.remindThrall}
                    onChange={() =>
                      onSpellReminderChange({
                        ...spellReminder,
                        remindThrall: !spellReminder.remindThrall,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={spellReminder.remindDeathCharge !== DEFAULT_SPELL_REMINDER_OPTIONS.remindDeathCharge}
                  onReset={() =>
                    onSpellReminderChange({
                      ...spellReminder,
                      remindDeathCharge: DEFAULT_SPELL_REMINDER_OPTIONS.remindDeathCharge,
                    })
                  }
                  searchId={pluginSearchId('spellReminder', 'Death Charge alert')}
                >
                  <OsrsCheckbox
                    label="Remind when Death Charge is ready"
                    checked={spellReminder.remindDeathCharge}
                    onChange={() =>
                      onSpellReminderChange({
                        ...spellReminder,
                        remindDeathCharge: !spellReminder.remindDeathCharge,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={
                    spellReminder.remindMarkOfDarkness !== DEFAULT_SPELL_REMINDER_OPTIONS.remindMarkOfDarkness
                  }
                  onReset={() =>
                    onSpellReminderChange({
                      ...spellReminder,
                      remindMarkOfDarkness: DEFAULT_SPELL_REMINDER_OPTIONS.remindMarkOfDarkness,
                    })
                  }
                  searchId={pluginSearchId('spellReminder', 'Mark of Darkness alert')}
                >
                  <OsrsCheckbox
                    label="Remind when Mark of Darkness expires"
                    checked={spellReminder.remindMarkOfDarkness}
                    onChange={() =>
                      onSpellReminderChange({
                        ...spellReminder,
                        remindMarkOfDarkness: !spellReminder.remindMarkOfDarkness,
                      })
                    }
                  />
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Tick Audio Metronome"
                pluginKey="tickAudioMetronome"
                isOn={tickAudioMetronomeEnabled}
                onToggle={onTickAudioMetronomeToggle}
                expanded={expandedPlugins.tickAudioMetronome}
                onToggleExpand={() => toggleExpand('tickAudioMetronome')}
              >
                <SettingRow
                  isModified={tickAudioMetronomeTock !== D.tickAudioMetronomeTock}
                  onReset={() => {
                    if (tickAudioMetronomeTock !== D.tickAudioMetronomeTock) onTickAudioMetronomeTockToggle();
                  }}
                  searchId={pluginSearchId('tickAudioMetronome', 'Alternate tick and tock')}
                >
                  <OsrsCheckbox
                    label="Alternate tick and tock"
                    checked={tickAudioMetronomeTock}
                    onChange={() => onTickAudioMetronomeTockToggle()}
                  />
                </SettingRow>

                <SettingRow
                  isModified={tickAudioMetronomeVolume !== D.tickAudioMetronomeVolume}
                  onReset={() => onTickAudioMetronomeVolumeChange(D.tickAudioMetronomeVolume)}
                  searchId={pluginSearchId('tickAudioMetronome', 'Volume')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Volume (%):</span>
                    <OsrsNumberInput
                      min={0}
                      max={100}
                      value={Math.round(tickAudioMetronomeVolume * 100)}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val) && val >= 0 && val <= 100) {
                          onTickAudioMetronomeVolumeChange(val / 100);
                        }
                      }}
                    />
                  </div>
                </SettingRow>
                <p className="tick-metronome-hint">Also scaled by Master Volume in the game panel's Audio settings.</p>
              </PluginRow>

              <PluginRow
                label="Tick Counter"
                pluginKey="tickCounter"
                isOn={showTickCounter}
                onToggle={onShowTickCounterToggle}
                expanded={expandedPlugins.tickCounter}
                onToggleExpand={() => toggleExpand('tickCounter')}
              >
                <SettingRow
                  isModified={showTickCounterInfobox !== D.showTickCounterInfobox}
                  onReset={() => {
                    if (showTickCounterInfobox !== D.showTickCounterInfobox) onShowTickCounterInfoboxToggle();
                  }}
                  searchId={pluginSearchId('tickCounter', 'Show Infobox')}
                >
                  <OsrsCheckbox
                    label="Show Infobox"
                    checked={showTickCounterInfobox}
                    onChange={() => onShowTickCounterInfoboxToggle()}
                  />
                </SettingRow>
                {/* Where it sits and how it is drawn are shared by every infobox, so they live in one place. */}
                <RevealLink target={settingsSearchId('Interface', 'Infobox appearance')} className="plugin-reveal-link">
                  Infobox position and appearance
                </RevealLink>

                <SettingRow
                  isModified={showTickCounterOverhead !== D.showTickCounterOverhead}
                  onReset={() => {
                    if (showTickCounterOverhead !== D.showTickCounterOverhead) onShowTickCounterOverheadToggle();
                  }}
                  searchId={pluginSearchId('tickCounter', 'Show Above Head')}
                >
                  <OsrsCheckbox
                    label="Show Above Head"
                    checked={showTickCounterOverhead}
                    onChange={() => onShowTickCounterOverheadToggle()}
                  />
                </SettingRow>

                <OverheadNumberPlacementRows
                  pluginKey="tickCounter"
                  placement={{
                    fontSize: tickCounterFontSize,
                    abovePrayerIcon: tickCounterAbovePrayerIcon,
                    offsetX: tickCounterOffsetX,
                    offsetY: tickCounterOffsetY,
                  }}
                  defaults={{
                    fontSize: D.tickCounterFontSize,
                    abovePrayerIcon: D.tickCounterAbovePrayerIcon,
                    offsetX: D.tickCounterOffsetX,
                    offsetY: D.tickCounterOffsetY,
                  }}
                  disabled={!showTickCounterOverhead}
                  onAbovePrayerIconToggle={onTickCounterAbovePrayerIconToggle}
                  onOffsetChange={onTickCounterOffsetChange}
                  onFontSizeChange={onTickCounterFontSizeChange}
                />

                <SettingRow
                  isModified={tickCounterMax !== D.tickCounterMax}
                  onReset={() => onTickCounterMaxChange(D.tickCounterMax)}
                  searchId={pluginSearchId('tickCounter', 'Cycle Length')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Cycle Length:</span>
                    <OsrsNumberInput
                      min={TICK_CYCLE_MIN}
                      max={TICK_CYCLE_MAX}
                      value={tickCounterMax}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val) && val >= TICK_CYCLE_MIN && val <= TICK_CYCLE_MAX) {
                          onTickCounterMaxChange(val);
                        }
                      }}
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  isModified={Object.keys(tickCounterColors).length > 0}
                  onReset={() => onTickCounterColorsChange(D.tickCounterColors)}
                  searchId={pluginSearchId('tickCounter', 'Colors')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Colors:</span>
                    <TickColorChips
                      max={tickCounterMax}
                      colors={tickCounterColors}
                      onChange={onTickCounterColorsChange}
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>
                <div data-search-id={pluginSearchId('tickCounter', 'Shortcut')}>
                  <KeybindingsContent group={PLUGIN_KEYBINDS.visualTicksReset.group} readOnly={replaying} />
                </div>
              </PluginRow>

              <PluginRow
                label="Visual Ticks"
                pluginKey="visualTicks"
                isOn={visualTicksEnabled}
                onToggle={onVisualTicksToggle}
                expanded={expandedPlugins.visualTicks}
                onToggleExpand={() => toggleExpand('visualTicks')}
              >
                <VisualTicksSettings
                  options={visualTicks}
                  onChange={onVisualTicksChange}
                  keybindingsReadOnly={replaying}
                />
              </PluginRow>
            </PluginGroup>

            <PluginGroup
              groupId="prayerHud"
              title="Prayer & HUD"
              activeCount={prayerHudActive}
              totalCount={8}
              collapsed={!!collapsedGroups.prayerHud}
              onToggleCollapse={() => toggleGroup('prayerHud')}
            >
              <PluginRow
                label="Compact Orbs"
                pluginKey="compactOrbs"
                isOn={compactOrbsEnabled}
                onToggle={onCompactOrbsToggle}
                expanded={expandedPlugins.compactOrbs}
                onToggleExpand={() => toggleExpand('compactOrbs')}
                toggleDisabled={pinnedLayout}
              >
                {pinnedLayout && (
                  <div className="plugin-unavailable-note">
                    {fixedLayout ? 'Fixed mode' : 'Mobile'} keeps the client's own orb arrangement.
                  </div>
                )}
                <SettingRow
                  isModified={compactOrbsLayout !== DEFAULT_COMPACT_ORBS_LAYOUT}
                  onReset={() => onCompactOrbsLayoutChange(DEFAULT_COMPACT_ORBS_LAYOUT)}
                  hideReset={pinnedLayout}
                  searchId={pluginSearchId('compactOrbs', 'Layout')}
                >
                  <div className="compact-orbs-field">
                    <div className="compact-orbs-field-label">Layout</div>
                    <div className="compact-orbs-segmented" role="radiogroup" aria-label="Compact orbs layout">
                      {COMPACT_ORBS_LAYOUTS.map((option) => (
                        /* biome-ignore lint/a11y/useSemanticElements: intentional ARIA radiogroup; a native radio cannot render the segmented glyph styling. */
                        <button
                          key={option}
                          type="button"
                          role="radio"
                          aria-checked={compactOrbsLayout === option}
                          className={`compact-orbs-segment${compactOrbsLayout === option ? ' is-active' : ''}`}
                          onClick={() => onCompactOrbsLayoutChange(option)}
                          disabled={pinnedLayout}
                        >
                          <CompactOrbsLayoutGlyph layout={option} />
                          <span className="compact-orbs-segment__label">{COMPACT_ORBS_LAYOUT_LABELS[option]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </SettingRow>

                <SettingRow
                  isModified={!isDefaultCompactOrbsOrder(compactOrbsOrder)}
                  onReset={() => {
                    setCompactOrbSwapPick(null);
                    onCompactOrbsOrderChange([...DEFAULT_COMPACT_ORBS_ORDER]);
                  }}
                  hideReset={pinnedLayout}
                  searchId={pluginSearchId('compactOrbs', 'Orb order')}
                >
                  <div className="compact-orbs-field">
                    <div className="compact-orbs-field-label">Orb order</div>
                    <div className={`compact-orbs-slots compact-orbs-slots--${compactOrbsLayout}`}>
                      {compactOrbsOrder.map((orbId, index) => (
                        <HoverHintButton
                          key={orbId}
                          type="button"
                          className={`compact-orbs-slot${compactOrbSwapPick === orbId ? ' is-selected' : ''}`}
                          aria-pressed={compactOrbSwapPick === orbId}
                          aria-label={`${COMPACT_ORB_LABELS[orbId]}, position ${index + 1}`}
                          hint={COMPACT_ORB_LABELS[orbId]}
                          onClick={() => {
                            if (compactOrbSwapPick === null || compactOrbSwapPick === orbId) {
                              setCompactOrbSwapPick(compactOrbSwapPick === orbId ? null : orbId);
                              return;
                            }
                            const from = compactOrbsOrder.indexOf(compactOrbSwapPick);
                            onCompactOrbsOrderChange(swapCompactOrbs(compactOrbsOrder, from, index));
                            setCompactOrbSwapPick(null);
                          }}
                          disabled={pinnedLayout}
                        >
                          <PixelSprite src={compactOrbIcons[orbId]} alt="" aria-hidden width={22} height={22} />
                        </HoverHintButton>
                      ))}
                    </div>
                    {!pinnedLayout && (
                      <div className="compact-orbs-hint">
                        {compactOrbSwapPick === null
                          ? 'Click two orbs to swap their positions.'
                          : `Click another orb to swap it with ${COMPACT_ORB_LABELS[compactOrbSwapPick]}.`}
                      </div>
                    )}
                  </div>
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Inventory Tags"
                pluginKey="inventoryTags"
                isOn={showInventoryTags}
                onToggle={onToggleShowInventoryTags}
                expanded={expandedPlugins.inventoryTags}
                onToggleExpand={() => toggleExpand('inventoryTags')}
              >
                <div className="tile-marker-panel">
                  <div className="tile-marker-section">
                    <div
                      className="tile-marker-header"
                      data-search-id={pluginSearchId('inventoryTags', 'Tagged Items')}
                    >
                      <span className="tile-marker-title">Tagged Items</span>
                      <div className="tile-marker-count-badge">{inventoryTagCount}</div>
                    </div>
                    {/* All four of these hints read "<object> to <verb>" and are kept short enough to
                    sit on one line in a 246px chip beside the 102px cap. A longer phrasing wraps
                    to two lines, which reads as a defect next to its single-line siblings. */}
                    <div className="tile-marker-panel-empty">
                      <kbd className="kbd">Shift + Right-click</kbd> an item to tag
                    </div>
                    <div className="tile-marker-panel-actions">
                      <button
                        type="button"
                        className="tile-marker-panel-clear-btn"
                        onClick={onClearAllInventoryTags}
                        disabled={pluginsReadOnly || inventoryTagCount === 0}
                      >
                        Clear All
                      </button>
                    </div>
                  </div>
                </div>
              </PluginRow>

              <PluginRow
                label="Prayer"
                pluginKey="prayer"
                isOn={prayerEnabled}
                onToggle={onPrayerToggle}
                expanded={expandedPlugins.prayer}
                onToggleExpand={() => toggleExpand('prayer')}
              >
                <SettingRow
                  isModified={prayerFlickOrbEnabled !== D.prayerFlickOrbEnabled}
                  onReset={() => {
                    if (prayerFlickOrbEnabled !== D.prayerFlickOrbEnabled) onPrayerFlickOrbToggle();
                  }}
                  searchId={pluginSearchId('prayer', 'Pray flick on prayer orb')}
                >
                  <OsrsCheckbox
                    label="Pray flick on prayer orb"
                    checked={prayerFlickOrbEnabled}
                    onChange={() => onPrayerFlickOrbToggle()}
                  />
                </SettingRow>

                <SettingRow
                  isModified={prayerFlickAlwaysOn !== D.prayerFlickAlwaysOn}
                  onReset={() => {
                    if (prayerFlickAlwaysOn !== D.prayerFlickAlwaysOn) onPrayerFlickAlwaysOnToggle();
                  }}
                  searchId={pluginSearchId('prayer', 'Never hide pray flick')}
                >
                  <OsrsCheckbox
                    label="Never hide pray flick"
                    checked={prayerFlickAlwaysOn}
                    onChange={() => onPrayerFlickAlwaysOnToggle()}
                  />
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Prayer Flick Helper"
                pluginKey="prayerFlickHelper"
                isOn={prayerFlickEnabled}
                onToggle={onPrayerFlickToggle}
                expanded={expandedPlugins.prayerFlickHelper}
                onToggleExpand={() => toggleExpand('prayerFlickHelper')}
              />

              <PluginRow
                label="Quick Prayer Preview"
                pluginKey="quickPrayerPreview"
                isOn={quickPrayerPreviewEnabled}
                onToggle={onQuickPrayerPreviewToggle}
                expanded={expandedPlugins.quickPrayerPreview}
                onToggleExpand={() => toggleExpand('quickPrayerPreview')}
              />

              <PluginRow
                label="Status Bars"
                pluginKey="statusBars"
                isOn={statusBarsEnabled}
                onToggle={onStatusBarsToggle}
                expanded={expandedPlugins.statusBars}
                onToggleExpand={() => toggleExpand('statusBars')}
              >
                <SettingRow
                  isModified={statusBarsShowValues !== D.statusBarsShowValues}
                  onReset={() => {
                    if (statusBarsShowValues !== D.statusBarsShowValues) onStatusBarsShowValuesToggle();
                  }}
                  searchId={pluginSearchId('statusBars', 'Show values')}
                >
                  <OsrsCheckbox
                    label="Show values"
                    checked={statusBarsShowValues}
                    onChange={() => onStatusBarsShowValuesToggle()}
                  />
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Stretched Mode"
                pluginKey="stretchedMode"
                isOn={stretchedModePluginEnabled}
                onToggle={onStretchedModePluginToggle}
                expanded={expandedPlugins.stretchedMode}
                onToggleExpand={() => toggleExpand('stretchedMode')}
                replayNote="This replay is drawn at its recorded size. Your settings below apply when it ends."
              >
                {/* One scale per layout, as in RuneLite's Stretched Mode: the UI scale for the
                resizable layouts, the client's own multiple for Fixed. Mobile has its own setting
                in Settings, so it gets a pointer there instead of a dead control. */}
                {fixedLayout ? (
                  <FixedLayoutScaleField
                    fixedLayoutScale={fixedLayoutScale}
                    onFixedLayoutScaleChange={onFixedLayoutScaleChange}
                    integerScaling={fixedLayoutIntegerScaling}
                    onIntegerScalingChange={onFixedLayoutIntegerScalingChange}
                    disabled={layoutReadOnly}
                  />
                ) : mobileLayout ? (
                  <div className="stretched-mode-field" data-search-id={pluginSearchId('stretchedMode', 'UI scale')}>
                    <div className="plugin-group-label">UI scale</div>
                    {/* The whole line is the link, so a narrow panel wraps it as one sentence. */}
                    <p className="stretched-mode-hint">
                      <RevealLink target={settingsSearchId('Mobile', 'Interface scaling')}>
                        Edit mobile interface size in Settings
                      </RevealLink>
                    </p>
                  </div>
                ) : (
                  /* One group: its heading carries the exact value (the custom input), the picker the
                 common stops, and a single line under it says how else to set it. What the scale
                 covers is in the heading's tooltip. */
                  <div className="stretched-mode-field" data-search-id={pluginSearchId('stretchedMode', 'UI scale')}>
                    <div className="stretched-mode-heading">
                      <label
                        className="plugin-group-label"
                        htmlFor="stretched-mode-custom-scale"
                        title="Sizes the game panel, minimap and orbs. Infoboxes, tooltips and menus grow less."
                      >
                        UI scale
                      </label>
                      <OsrsNumberInput
                        id="stretched-mode-custom-scale"
                        value={Math.round(uiScale * 100)}
                        min={100}
                        max={300}
                        step={1}
                        fieldWidth={38}
                        suffix="%"
                        disabled={layoutReadOnly}
                        onMouseDown={blockNonLeftClick}
                        onChange={(event) => {
                          const percent = Number.parseFloat(event.target.value);
                          if (Number.isFinite(percent) && percent >= 100 && percent <= 300) {
                            onUiScaleChange(percent / 100);
                          }
                        }}
                      />
                    </div>
                    <div className="stretched-mode-segmented" role="radiogroup" aria-label="Interface scaling">
                      {PANEL_SCALE_STOPS.map((stop) => (
                        /* biome-ignore lint/a11y/useSemanticElements: matches the Compact Orbs picker above; a native radio cannot carry the segmented styling. */
                        <button
                          key={stop}
                          type="button"
                          role="radio"
                          aria-checked={uiScale === stop}
                          className={`stretched-mode-segment${uiScale === stop ? ' is-active' : ''}`}
                          disabled={layoutReadOnly}
                          onClick={() => onUiScaleChange(stop)}
                        >
                          {Math.round(stop * 100)}
                        </button>
                      ))}
                    </div>
                    {layoutKey && (
                      <p className="stretched-mode-hint">
                        <kbd className="kbd">{`${layoutKey} + Scroll`}</kbd> over the game UI
                      </p>
                    )}
                  </div>
                )}
                <AutoOverlaySizeSetting
                  enabled={autoOverlayScaleEnabled}
                  onToggle={onAutoOverlayScaleToggle}
                  disabled={layoutReadOnly}
                />
              </PluginRow>

              <PluginRow
                label="XP Drops"
                pluginKey="xpDrops"
                isOn={xpDropsEnabled}
                onToggle={onXpDropsToggle}
                expanded={expandedPlugins.xpDrops}
                onToggleExpand={() => toggleExpand('xpDrops')}
              >
                <SettingRow
                  isModified={xpDropsShowPredictedHit !== XP_DROP_DEFAULTS.showPredictedHit}
                  onReset={() => {
                    if (xpDropsShowPredictedHit !== XP_DROP_DEFAULTS.showPredictedHit) onXpDropsPredictedHitToggle();
                  }}
                  searchId={pluginSearchId('xpDrops', 'Show predicted hit')}
                >
                  <OsrsCheckbox
                    label="Show predicted hit"
                    checked={xpDropsShowPredictedHit}
                    onChange={() => onXpDropsPredictedHitToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={xpDropsGrouped !== XP_DROP_DEFAULTS.grouped}
                  onReset={() => {
                    if (xpDropsGrouped !== XP_DROP_DEFAULTS.grouped) onXpDropsGroupedToggle();
                  }}
                  searchId={pluginSearchId('xpDrops', 'Group XP drops')}
                >
                  <OsrsCheckbox
                    label="Group XP drops"
                    checked={xpDropsGrouped}
                    onChange={() => onXpDropsGroupedToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={xpDropsShowIcons !== XP_DROP_DEFAULTS.showIcons}
                  onReset={() => {
                    if (xpDropsShowIcons !== XP_DROP_DEFAULTS.showIcons) onXpDropsShowIconsToggle();
                  }}
                  searchId={pluginSearchId('xpDrops', 'Show skill icons')}
                >
                  <OsrsCheckbox
                    label="Show skill icons"
                    checked={xpDropsShowIcons}
                    onChange={() => onXpDropsShowIconsToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={xpDropsOnTarget !== XP_DROP_DEFAULTS.onTarget}
                  onReset={() => {
                    if (xpDropsOnTarget !== XP_DROP_DEFAULTS.onTarget) onXpDropsOnTargetToggle();
                  }}
                  searchId={pluginSearchId('xpDrops', 'Show on target')}
                >
                  <OsrsCheckbox
                    label="Show on target"
                    checked={xpDropsOnTarget}
                    onChange={() => onXpDropsOnTargetToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={
                    xpDropsOffsetX !== XP_DROP_DEFAULTS.offsetX || xpDropsOffsetY !== XP_DROP_DEFAULTS.offsetY
                  }
                  onReset={() => {
                    onXpDropsOffsetChange('x', XP_DROP_DEFAULTS.offsetX);
                    onXpDropsOffsetChange('y', XP_DROP_DEFAULTS.offsetY);
                  }}
                  searchId={pluginSearchId('xpDrops', 'Offset')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Offset:</span>
                    <OffsetFields
                      x={xpDropsOffsetX}
                      y={xpDropsOffsetY}
                      disabled={!xpDropsOnTarget}
                      onChange={onXpDropsOffsetChange}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={xpDropsSpeed !== XP_DROP_DEFAULTS.speed}
                  onReset={() => onXpDropsSpeedChange(XP_DROP_DEFAULTS.speed)}
                  searchId={pluginSearchId('xpDrops', 'Speed')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Speed:</span>
                    <OsrsNumberInput
                      min={0}
                      max={200}
                      value={xpDropsSpeed}
                      fieldWidth={40}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10);
                        if (!Number.isNaN(v)) onXpDropsSpeedChange(v);
                      }}
                    />
                    <span className="plugin-setting-label" style={{ marginLeft: 2 }}>
                      px/s
                    </span>
                  </div>
                </SettingRow>
              </PluginRow>
            </PluginGroup>

            <PluginGroup
              groupId="tilesEntities"
              title="Tiles, LoS & Entities"
              activeCount={tilesEntitiesActive}
              totalCount={10}
              collapsed={!!collapsedGroups.tilesEntities}
              onToggleCollapse={() => toggleGroup('tilesEntities')}
            >
              <PluginRow
                label="Dynamic Line of Sight"
                pluginKey="dynamicLineOfSight"
                isOn={dynamicLineOfSightEnabled}
                onToggle={onDynamicLineOfSightToggle}
                expanded={expandedPlugins.dynamicLineOfSight}
                onToggleExpand={() => toggleExpand('dynamicLineOfSight')}
              >
                <SettingRow
                  isModified={dynamicLineOfSight.showPlayerLos !== DEFAULT_DYNAMIC_LOS_OPTIONS.showPlayerLos}
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      showPlayerLos: DEFAULT_DYNAMIC_LOS_OPTIONS.showPlayerLos,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'Player LoS')}
                >
                  <OsrsCheckbox
                    label="Player LoS (weapon + Myopia)"
                    checked={dynamicLineOfSight.showPlayerLos}
                    onChange={() =>
                      onDynamicLineOfSightChange({
                        ...dynamicLineOfSight,
                        showPlayerLos: !dynamicLineOfSight.showPlayerLos,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  isModified={dynamicLineOfSight.showHoverNpcLos !== DEFAULT_DYNAMIC_LOS_OPTIONS.showHoverNpcLos}
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      showHoverNpcLos: DEFAULT_DYNAMIC_LOS_OPTIONS.showHoverNpcLos,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'Hovered NPC LoS')}
                >
                  <OsrsCheckbox
                    label="Hovered NPC LoS"
                    checked={dynamicLineOfSight.showHoverNpcLos}
                    onChange={() =>
                      onDynamicLineOfSightChange({
                        ...dynamicLineOfSight,
                        showHoverNpcLos: !dynamicLineOfSight.showHoverNpcLos,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  isModified={dynamicLineOfSight.showHoverTileLos !== DEFAULT_DYNAMIC_LOS_OPTIONS.showHoverTileLos}
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      showHoverTileLos: DEFAULT_DYNAMIC_LOS_OPTIONS.showHoverTileLos,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'Hovered Tile LoS')}
                >
                  <OsrsCheckbox
                    label="Hovered Tile LoS"
                    checked={dynamicLineOfSight.showHoverTileLos}
                    onChange={() =>
                      onDynamicLineOfSightChange({
                        ...dynamicLineOfSight,
                        showHoverTileLos: !dynamicLineOfSight.showHoverTileLos,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  isModified={dynamicLineOfSight.showNpcLos !== DEFAULT_DYNAMIC_LOS_OPTIONS.showNpcLos}
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      showNpcLos: DEFAULT_DYNAMIC_LOS_OPTIONS.showNpcLos,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'All Ranged NPCs')}
                >
                  <OsrsCheckbox
                    label="All Ranged / Magic NPCs LoS"
                    checked={dynamicLineOfSight.showNpcLos}
                    onChange={() =>
                      onDynamicLineOfSightChange({
                        ...dynamicLineOfSight,
                        showNpcLos: !dynamicLineOfSight.showNpcLos,
                      })
                    }
                  />
                </SettingRow>

                <SettingRow
                  isModified={dynamicLineOfSight.rangeOverride !== DEFAULT_DYNAMIC_LOS_OPTIONS.rangeOverride}
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      rangeOverride: DEFAULT_DYNAMIC_LOS_OPTIONS.rangeOverride,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'Range Override')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">
                      Range ({dynamicLineOfSight.rangeOverride === 0 ? 'Auto' : `${dynamicLineOfSight.rangeOverride}t`}
                      ):
                    </span>
                    <OsrsNumberInput
                      min={DYNAMIC_LOS_RANGE_MIN}
                      max={DYNAMIC_LOS_RANGE_MAX}
                      step={1}
                      value={dynamicLineOfSight.rangeOverride}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val) && val >= DYNAMIC_LOS_RANGE_MIN && val <= DYNAMIC_LOS_RANGE_MAX) {
                          onDynamicLineOfSightChange({ ...dynamicLineOfSight, rangeOverride: val });
                        }
                      }}
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  isModified={dynamicLineOfSight.playerColor.toLowerCase() !== DEFAULT_DYNAMIC_LOS_OPTIONS.playerColor}
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      playerColor: DEFAULT_DYNAMIC_LOS_OPTIONS.playerColor,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'Player Color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Player color:</span>
                    <TileIndicatorColorInput
                      color={dynamicLineOfSight.playerColor}
                      onCommit={(color) =>
                        onDynamicLineOfSightChange({ ...dynamicLineOfSight, playerColor: color.toLowerCase() })
                      }
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  isModified={dynamicLineOfSight.hoverColor.toLowerCase() !== DEFAULT_DYNAMIC_LOS_OPTIONS.hoverColor}
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      hoverColor: DEFAULT_DYNAMIC_LOS_OPTIONS.hoverColor,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'Hover Color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Hover tile color:</span>
                    <TileIndicatorColorInput
                      color={dynamicLineOfSight.hoverColor}
                      onCommit={(color) =>
                        onDynamicLineOfSightChange({ ...dynamicLineOfSight, hoverColor: color.toLowerCase() })
                      }
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  isModified={dynamicLineOfSight.npcColor.toLowerCase() !== DEFAULT_DYNAMIC_LOS_OPTIONS.npcColor}
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      npcColor: DEFAULT_DYNAMIC_LOS_OPTIONS.npcColor,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'NPC Color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">NPC color:</span>
                    <TileIndicatorColorInput
                      color={dynamicLineOfSight.npcColor}
                      onCommit={(color) =>
                        onDynamicLineOfSightChange({ ...dynamicLineOfSight, npcColor: color.toLowerCase() })
                      }
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  isModified={
                    Math.abs(dynamicLineOfSight.fillOpacity - DEFAULT_DYNAMIC_LOS_OPTIONS.fillOpacity) > 0.005
                  }
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      fillOpacity: DEFAULT_DYNAMIC_LOS_OPTIONS.fillOpacity,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'Fill Opacity')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Fill opacity (%):</span>
                    <OsrsNumberInput
                      min={0}
                      max={Math.round(DYNAMIC_LOS_FILL_OPACITY_MAX * 100)}
                      value={Math.round(dynamicLineOfSight.fillOpacity * 100)}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val) && val >= 0 && val <= Math.round(DYNAMIC_LOS_FILL_OPACITY_MAX * 100)) {
                          onDynamicLineOfSightChange({ ...dynamicLineOfSight, fillOpacity: val / 100 });
                        }
                      }}
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  isModified={
                    Math.abs(dynamicLineOfSight.outlineWidth - DEFAULT_DYNAMIC_LOS_OPTIONS.outlineWidth) > 0.01
                  }
                  onReset={() =>
                    onDynamicLineOfSightChange({
                      ...dynamicLineOfSight,
                      outlineWidth: DEFAULT_DYNAMIC_LOS_OPTIONS.outlineWidth,
                    })
                  }
                  searchId={pluginSearchId('dynamicLineOfSight', 'Outline Width')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Outline width:</span>
                    <OsrsNumberInput
                      min={DYNAMIC_LOS_WIDTH_MIN}
                      max={DYNAMIC_LOS_WIDTH_MAX}
                      step={DYNAMIC_LOS_WIDTH_STEP}
                      value={dynamicLineOfSight.outlineWidth}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!Number.isNaN(val) && val >= DYNAMIC_LOS_WIDTH_MIN && val <= DYNAMIC_LOS_WIDTH_MAX) {
                          onDynamicLineOfSightChange({ ...dynamicLineOfSight, outlineWidth: val });
                        }
                      }}
                    />
                  </div>
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Entity Hider"
                pluginKey="entityHider"
                isOn={entityHiderEnabled}
                onToggle={onEntityHiderToggle}
                expanded={expandedPlugins.entityHider}
                onToggleExpand={() => toggleExpand('entityHider')}
              >
                {ENTITY_HIDER_OPTION_LABELS.map(({ key, label }) => (
                  <SettingRow
                    key={key}
                    isModified={entityHider[key] !== DEFAULT_ENTITY_HIDER_OPTIONS[key]}
                    onReset={() => {
                      if (entityHider[key] !== DEFAULT_ENTITY_HIDER_OPTIONS[key]) onEntityHiderOptionToggle(key);
                    }}
                    searchId={pluginSearchId('entityHider', label)}
                  >
                    <OsrsCheckbox
                      label={label}
                      checked={entityHider[key]}
                      onChange={() => onEntityHiderOptionToggle(key)}
                    />
                  </SettingRow>
                ))}
              </PluginRow>

              <PluginRow
                label="Line Markers"
                pluginKey="lineMarkers"
                absentOptions={availableLinePresets.length > 0 ? undefined : [pluginSearchId('lineMarkers', 'Presets')]}
                isOn={showLineMarkers}
                onToggle={onToggleShowLineMarkers}
                expanded={expandedPlugins.lineMarkers}
                onToggleExpand={() => toggleExpand('lineMarkers')}
              >
                <div className="tile-marker-panel">
                  {markersReadOnly && (
                    <div className="tile-marker-io-status">This replay is drawing its own markers.</div>
                  )}
                  {availableLinePresets.length > 0 && (
                    <div className="tile-preset-section">
                      <div className="tile-preset-header" data-search-id={pluginSearchId('lineMarkers', 'Presets')}>
                        <span className="tile-preset-title">Presets</span>
                        <div className="tile-preset-bulk-actions">
                          <OsrsButton
                            variant="small"
                            onClick={onDeactivateAllLinePresets}
                            disabled={
                              markersReadOnly || !availableLinePresets.some((p) => activeLinePresetIds.includes(p.id))
                            }
                          >
                            Clear
                          </OsrsButton>
                        </div>
                      </div>
                      <div className="tile-preset-list">
                        {availableLinePresets.map((preset) => {
                          const isActive = activeLinePresetIds.includes(preset.id);
                          return (
                            <div
                              key={preset.id}
                              className={`tile-preset-item ${isActive ? 'active' : ''}`}
                              title={preset.description}
                            >
                              <button
                                type="button"
                                className="tile-preset-item-toggle"
                                disabled={markersReadOnly}
                                onClick={() => onToggleLinePreset(preset.id)}
                              >
                                <div className="tile-preset-item-info">
                                  <span className="tile-preset-item-name">{preset.name}</span>
                                  <span className="tile-preset-item-count">
                                    {preset.summary ?? `${preset.lines.length} lines`}
                                  </span>
                                </div>
                              </button>
                              <OsrsToggle
                                checked={isActive}
                                onChange={() => onToggleLinePreset(preset.id)}
                                disabled={markersReadOnly}
                                size="small"
                              />
                              {preset.link && (
                                <a
                                  href={preset.link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="tile-preset-item-link"
                                  title="Watch tutorial"
                                >
                                  <span className="tile-preset-link-icon" aria-hidden="true">
                                    &#9654;
                                  </span>
                                  <span className="tile-preset-link-text">Tutorial</span>
                                </a>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="tile-marker-section">
                    <div className="tile-marker-header" data-search-id={pluginSearchId('lineMarkers', 'Your Lines')}>
                      <span className="tile-marker-title">Your Lines</span>
                      <div className="tile-marker-count-badge">{lineMarkers.length}</div>
                    </div>

                    <div className="tile-marker-panel-list">
                      {lineMarkers.length === 0 ? (
                        <div className="tile-marker-panel-empty">
                          <kbd className="kbd">Shift + Right-click</kbd> a tile edge to mark
                        </div>
                      ) : (
                        lineMarkers.map((line) => (
                          <div key={`${line.orientation}:${line.x},${line.y}`} className="tile-marker-panel-item">
                            <span className="tile-marker-panel-item-info">
                              <span
                                className="tile-marker-panel-item-swatch"
                                style={{
                                  backgroundColor: line.color,
                                  opacity: line.opacity,
                                  flexShrink: 0,
                                }}
                              />
                              <span
                                className="tile-marker-panel-item-text"
                                title={
                                  line.label
                                    ? `${line.orientation === 'horizontal' ? 'H' : 'V'} [${line.x}, ${line.y}] "${line.label}"`
                                    : `${line.orientation === 'horizontal' ? 'H' : 'V'} [${line.x}, ${line.y}]`
                                }
                              >
                                {line.orientation === 'horizontal' ? 'H' : 'V'} [{line.x}, {line.y}]
                                {line.label ? ` "${line.label}"` : ''}
                              </span>
                            </span>
                            <HoverHintButton
                              type="button"
                              className="tile-marker-panel-remove-btn"
                              disabled={markersReadOnly}
                              onClick={() => onRemoveLineMarker(line.x, line.y, line.orientation)}
                              aria-label="Remove line"
                            >
                              <span>&times;</span>
                            </HoverHintButton>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="tile-marker-panel-actions">
                      <div className="tile-marker-io-actions">
                        <OsrsButton
                          className="tile-marker-panel-clear-btn"
                          onClick={onClearAllLineMarkers}
                          disabled={markersReadOnly || lineMarkers.length === 0}
                        >
                          Clear All
                        </OsrsButton>
                        <OsrsButton
                          variant="small"
                          className="tile-marker-io-btn"
                          onClick={onImportLineMarkers}
                          disabled={markersReadOnly}
                        >
                          Import
                        </OsrsButton>
                      </div>
                      {lineImportStatus && <div className="tile-marker-io-status">{lineImportStatus}</div>}
                    </div>
                  </div>

                  <div className="plugin-section-divider">
                    <span className="plugin-section-title">Options</span>
                  </div>
                  <div className="plugin-options-stack">
                    <SettingRow
                      isModified={!showLineMarkerLabels}
                      onReset={onToggleShowLineMarkerLabels}
                      hideReset={markersReadOnly}
                      searchId={pluginSearchId('lineMarkers', 'Show Labels')}
                    >
                      <OsrsCheckbox
                        label="Show Labels"
                        checked={showLineMarkerLabels}
                        onChange={() => onToggleShowLineMarkerLabels()}
                        disabled={markersReadOnly}
                      />
                    </SettingRow>
                    <SettingRow
                      isModified={Math.abs(lineMarkerWidth - DEFAULT_LINE_MARKER_WIDTH) > 0.01}
                      onReset={() => {
                        onLineMarkerWidthChange(DEFAULT_LINE_MARKER_WIDTH);
                        setEditingLineWidth(null);
                      }}
                      hideReset={markersReadOnly}
                      searchId={pluginSearchId('lineMarkers', 'Line width')}
                    >
                      <div className="plugin-setting-row">
                        <span className="plugin-setting-label">Line width:</span>
                        <OsrsNumberInput
                          min={LINE_MARKER_WIDTH_MIN}
                          max={LINE_MARKER_WIDTH_MAX}
                          step={LINE_MARKER_WIDTH_STEP}
                          value={editingLineWidth ?? String(lineMarkerWidth)}
                          disabled={markersReadOnly}
                          onMouseDown={blockNonLeftClick}
                          onChange={(e) => {
                            // Commit as the value changes so stepping the arrows or typing
                            // redraws immediately; the draft only holds values too
                            // incomplete or out of range to apply ("", "0.", "12").
                            const raw = e.target.value;
                            setEditingLineWidth(raw);
                            const v = parseFloat(raw);
                            if (Number.isFinite(v) && v >= LINE_MARKER_WIDTH_MIN && v <= LINE_MARKER_WIDTH_MAX) {
                              onLineMarkerWidthChange(v);
                            }
                          }}
                          onBlur={() => setEditingLineWidth(null)}
                        />
                      </div>
                    </SettingRow>
                  </div>
                </div>
              </PluginRow>

              <PluginRow
                label="NPC Highlights"
                pluginKey="npcHighlights"
                isOn={showNpcHighlights}
                onToggle={onToggleShowNpcHighlights}
                expanded={expandedPlugins.npcHighlights}
                onToggleExpand={() => toggleExpand('npcHighlights')}
              >
                <div className="tile-marker-panel">
                  <div className="tile-marker-section">
                    <div
                      className="tile-marker-header"
                      data-search-id={pluginSearchId('npcHighlights', 'Highlighted NPCs')}
                    >
                      <span className="tile-marker-title">Highlighted NPCs</span>
                      <div className="tile-marker-count-badge">{npcHighlightGroups.length}</div>
                    </div>

                    <div className="tile-marker-panel-list">
                      {npcHighlightGroups.length === 0 ? (
                        <div className="tile-marker-panel-empty">
                          <kbd className="kbd">Shift + Right-click</kbd> an NPC to highlight
                        </div>
                      ) : (
                        npcHighlightGroups.map((group) => (
                          <div key={group.npcTypeId} className="tile-marker-panel-item">
                            <span className="tile-marker-panel-item-info">
                              {/* Resolved the same way the menu and hover text resolve it, so the
                              swatch cannot show one color while the NPC's name is painted another. */}
                              <span
                                className="tile-marker-panel-item-swatch"
                                style={{
                                  backgroundColor: getNpcHighlightMenuColor(npcHighlights, group.npcTypeId),
                                  flexShrink: 0,
                                }}
                              />
                              <span className="tile-marker-panel-item-text" title={group.npcName}>
                                {group.npcName}
                              </span>
                              <span className="npc-highlight-modes">
                                {group.entries.map((entry) => (
                                  <OsrsButton
                                    key={`${entry.npcTypeId}-${entry.mode}`}
                                    variant="small"
                                    className="npc-highlight-chip"
                                    disabled={pluginsReadOnly}
                                    onClick={() => onRemoveNpcHighlight(entry.npcTypeId, entry.mode)}
                                  >
                                    {modeLabelByValue.get(entry.mode) ?? entry.mode} &times;
                                  </OsrsButton>
                                ))}
                              </span>
                            </span>
                            <HoverHintButton
                              type="button"
                              className="tile-marker-panel-remove-btn"
                              disabled={pluginsReadOnly}
                              onClick={() => onRemoveAllNpcHighlightsForNpc(group.npcTypeId)}
                              aria-label="Remove all highlight modes for this NPC"
                              hint="Remove NPC highlights"
                            >
                              <span>&times;</span>
                            </HoverHintButton>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="tile-marker-panel-actions">
                      <OsrsButton
                        className="tile-marker-panel-clear-btn"
                        onClick={onClearAllNpcHighlights}
                        disabled={pluginsReadOnly || npcHighlightGroups.length === 0}
                      >
                        Clear All
                      </OsrsButton>
                    </div>
                  </div>

                  <div className="npc-highlight-options">
                    <SettingRow
                      isModified={npcHighlightColorMenuEntries !== DEFAULT_HIGHLIGHT_MENU_ENTRIES}
                      onReset={() => {
                        if (npcHighlightColorMenuEntries !== DEFAULT_HIGHLIGHT_MENU_ENTRIES)
                          onToggleNpcHighlightColorMenuEntries();
                      }}
                      searchId={pluginSearchId('npcHighlights', 'Color menu and hover text')}
                    >
                      <OsrsCheckbox
                        label="Color menu and hover text"
                        checked={npcHighlightColorMenuEntries}
                        onChange={() => onToggleNpcHighlightColorMenuEntries()}
                      />
                    </SettingRow>
                  </div>
                </div>
              </PluginRow>

              <PluginRow
                label="Path Marker"
                pluginKey="pathMarker"
                isOn={pathMarkerEnabled}
                onToggle={onPathMarkerToggle}
                expanded={expandedPlugins.pathMarker}
                onToggleExpand={() => toggleExpand('pathMarker')}
              >
                <SettingRow
                  isModified={pathMarker.showDestinationPath !== DEFAULT_PATH_MARKER_OPTIONS.showDestinationPath}
                  onReset={() =>
                    onPathMarkerChange({
                      ...pathMarker,
                      showDestinationPath: DEFAULT_PATH_MARKER_OPTIONS.showDestinationPath,
                    })
                  }
                  searchId={pluginSearchId('pathMarker', 'Destination path')}
                >
                  <OsrsCheckbox
                    label="Destination path"
                    checked={pathMarker.showDestinationPath}
                    onChange={() =>
                      onPathMarkerChange({
                        ...pathMarker,
                        showDestinationPath: !pathMarker.showDestinationPath,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={pathMarker.showHoveredPath !== DEFAULT_PATH_MARKER_OPTIONS.showHoveredPath}
                  onReset={() =>
                    onPathMarkerChange({
                      ...pathMarker,
                      showHoveredPath: DEFAULT_PATH_MARKER_OPTIONS.showHoveredPath,
                    })
                  }
                  searchId={pluginSearchId('pathMarker', 'Hovered path')}
                >
                  <OsrsCheckbox
                    label="Hovered tile path"
                    checked={pathMarker.showHoveredPath}
                    onChange={() =>
                      onPathMarkerChange({
                        ...pathMarker,
                        showHoveredPath: !pathMarker.showHoveredPath,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={
                    pathMarker.destinationColor.toLowerCase() !== DEFAULT_PATH_MARKER_OPTIONS.destinationColor
                  }
                  onReset={() =>
                    onPathMarkerChange({
                      ...pathMarker,
                      destinationColor: DEFAULT_PATH_MARKER_OPTIONS.destinationColor,
                    })
                  }
                  searchId={pluginSearchId('pathMarker', 'Destination color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Destination color:</span>
                    <TileIndicatorColorInput
                      color={pathMarker.destinationColor}
                      onCommit={(color) => onPathMarkerChange({ ...pathMarker, destinationColor: color.toLowerCase() })}
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={pathMarker.hoveredColor.toLowerCase() !== DEFAULT_PATH_MARKER_OPTIONS.hoveredColor}
                  onReset={() =>
                    onPathMarkerChange({
                      ...pathMarker,
                      hoveredColor: DEFAULT_PATH_MARKER_OPTIONS.hoveredColor,
                    })
                  }
                  searchId={pluginSearchId('pathMarker', 'Hovered color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Hovered color:</span>
                    <TileIndicatorColorInput
                      color={pathMarker.hoveredColor}
                      onCommit={(color) => onPathMarkerChange({ ...pathMarker, hoveredColor: color.toLowerCase() })}
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={Math.abs(pathMarker.fillOpacity - DEFAULT_PATH_MARKER_OPTIONS.fillOpacity) > 0.005}
                  onReset={() =>
                    onPathMarkerChange({
                      ...pathMarker,
                      fillOpacity: DEFAULT_PATH_MARKER_OPTIONS.fillOpacity,
                    })
                  }
                  searchId={pluginSearchId('pathMarker', 'Fill opacity')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">
                      Fill opacity ({Math.round(pathMarker.fillOpacity * 100)}%):
                    </span>
                    <OsrsNumberInput
                      min={0}
                      max={Math.round(PATH_MARKER_FILL_MAX * 100)}
                      step={5}
                      value={Math.round(pathMarker.fillOpacity * 100)}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const pct = parseFloat(e.target.value);
                        if (Number.isFinite(pct) && pct >= 0 && pct <= PATH_MARKER_FILL_MAX * 100) {
                          onPathMarkerChange({ ...pathMarker, fillOpacity: pct / 100 });
                        }
                      }}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={pathMarker.outlineWidth !== DEFAULT_PATH_MARKER_OPTIONS.outlineWidth}
                  onReset={() =>
                    onPathMarkerChange({
                      ...pathMarker,
                      outlineWidth: DEFAULT_PATH_MARKER_OPTIONS.outlineWidth,
                    })
                  }
                  searchId={pluginSearchId('pathMarker', 'Outline width')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Outline width:</span>
                    <OsrsNumberInput
                      min={PATH_MARKER_WIDTH_MIN}
                      max={PATH_MARKER_WIDTH_MAX}
                      step={PATH_MARKER_WIDTH_STEP}
                      value={pathMarker.outlineWidth}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (Number.isFinite(val) && val >= PATH_MARKER_WIDTH_MIN && val <= PATH_MARKER_WIDTH_MAX) {
                          onPathMarkerChange({ ...pathMarker, outlineWidth: val });
                        }
                      }}
                    />
                  </div>
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Radius Markers"
                pluginKey="radiusMarkers"
                isOn={radiusMarkersEnabled}
                onToggle={onRadiusMarkersToggle}
                expanded={expandedPlugins.radiusMarkers}
                onToggleExpand={() => toggleExpand('radiusMarkers')}
              >
                <SettingRow
                  isModified={radiusMarkers.showAttackRange !== DEFAULT_RADIUS_MARKERS_OPTIONS.showAttackRange}
                  onReset={() =>
                    onRadiusMarkersChange({
                      ...radiusMarkers,
                      showAttackRange: DEFAULT_RADIUS_MARKERS_OPTIONS.showAttackRange,
                    })
                  }
                  searchId={pluginSearchId('radiusMarkers', 'Attack range')}
                >
                  <OsrsCheckbox
                    label="Attack range"
                    checked={radiusMarkers.showAttackRange}
                    onChange={() =>
                      onRadiusMarkersChange({
                        ...radiusMarkers,
                        showAttackRange: !radiusMarkers.showAttackRange,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={radiusMarkers.showMeleeRange !== DEFAULT_RADIUS_MARKERS_OPTIONS.showMeleeRange}
                  onReset={() =>
                    onRadiusMarkersChange({
                      ...radiusMarkers,
                      showMeleeRange: DEFAULT_RADIUS_MARKERS_OPTIONS.showMeleeRange,
                    })
                  }
                  searchId={pluginSearchId('radiusMarkers', 'Melee range')}
                >
                  <OsrsCheckbox
                    label="Melee range (1 tile)"
                    checked={radiusMarkers.showMeleeRange}
                    onChange={() =>
                      onRadiusMarkersChange({
                        ...radiusMarkers,
                        showMeleeRange: !radiusMarkers.showMeleeRange,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={radiusMarkers.onlyTarget !== DEFAULT_RADIUS_MARKERS_OPTIONS.onlyTarget}
                  onReset={() =>
                    onRadiusMarkersChange({
                      ...radiusMarkers,
                      onlyTarget: DEFAULT_RADIUS_MARKERS_OPTIONS.onlyTarget,
                    })
                  }
                  searchId={pluginSearchId('radiusMarkers', 'Target only')}
                >
                  <OsrsCheckbox
                    label="Target NPC only"
                    checked={radiusMarkers.onlyTarget}
                    onChange={() =>
                      onRadiusMarkersChange({
                        ...radiusMarkers,
                        onlyTarget: !radiusMarkers.onlyTarget,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={radiusMarkers.customRadius !== DEFAULT_RADIUS_MARKERS_OPTIONS.customRadius}
                  onReset={() =>
                    onRadiusMarkersChange({
                      ...radiusMarkers,
                      customRadius: DEFAULT_RADIUS_MARKERS_OPTIONS.customRadius,
                    })
                  }
                  searchId={pluginSearchId('radiusMarkers', 'Custom radius')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">
                      Custom ({radiusMarkers.customRadius === 0 ? 'Off' : `${radiusMarkers.customRadius}t`}):
                    </span>
                    <OsrsNumberInput
                      min={RADIUS_MARKER_CUSTOM_MIN}
                      max={RADIUS_MARKER_CUSTOM_MAX}
                      step={1}
                      value={radiusMarkers.customRadius}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val) && val >= RADIUS_MARKER_CUSTOM_MIN && val <= RADIUS_MARKER_CUSTOM_MAX) {
                          onRadiusMarkersChange({ ...radiusMarkers, customRadius: val });
                        }
                      }}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={radiusMarkers.attackColor.toLowerCase() !== DEFAULT_RADIUS_MARKERS_OPTIONS.attackColor}
                  onReset={() =>
                    onRadiusMarkersChange({
                      ...radiusMarkers,
                      attackColor: DEFAULT_RADIUS_MARKERS_OPTIONS.attackColor,
                    })
                  }
                  searchId={pluginSearchId('radiusMarkers', 'Attack color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Attack color:</span>
                    <TileIndicatorColorInput
                      color={radiusMarkers.attackColor}
                      onCommit={(color) =>
                        onRadiusMarkersChange({ ...radiusMarkers, attackColor: color.toLowerCase() })
                      }
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={radiusMarkers.meleeColor.toLowerCase() !== DEFAULT_RADIUS_MARKERS_OPTIONS.meleeColor}
                  onReset={() =>
                    onRadiusMarkersChange({
                      ...radiusMarkers,
                      meleeColor: DEFAULT_RADIUS_MARKERS_OPTIONS.meleeColor,
                    })
                  }
                  searchId={pluginSearchId('radiusMarkers', 'Melee color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Melee color:</span>
                    <TileIndicatorColorInput
                      color={radiusMarkers.meleeColor}
                      onCommit={(color) => onRadiusMarkersChange({ ...radiusMarkers, meleeColor: color.toLowerCase() })}
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={radiusMarkers.customColor.toLowerCase() !== DEFAULT_RADIUS_MARKERS_OPTIONS.customColor}
                  onReset={() =>
                    onRadiusMarkersChange({
                      ...radiusMarkers,
                      customColor: DEFAULT_RADIUS_MARKERS_OPTIONS.customColor,
                    })
                  }
                  searchId={pluginSearchId('radiusMarkers', 'Custom color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Custom color:</span>
                    <TileIndicatorColorInput
                      color={radiusMarkers.customColor}
                      onCommit={(color) =>
                        onRadiusMarkersChange({ ...radiusMarkers, customColor: color.toLowerCase() })
                      }
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={Math.abs(radiusMarkers.fillOpacity - DEFAULT_RADIUS_MARKERS_OPTIONS.fillOpacity) > 0.005}
                  onReset={() =>
                    onRadiusMarkersChange({
                      ...radiusMarkers,
                      fillOpacity: DEFAULT_RADIUS_MARKERS_OPTIONS.fillOpacity,
                    })
                  }
                  searchId={pluginSearchId('radiusMarkers', 'Fill opacity')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">
                      Fill opacity ({Math.round(radiusMarkers.fillOpacity * 100)}%):
                    </span>
                    <OsrsNumberInput
                      min={0}
                      max={Math.round(RADIUS_MARKER_FILL_MAX * 100)}
                      step={5}
                      value={Math.round(radiusMarkers.fillOpacity * 100)}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const pct = parseFloat(e.target.value);
                        if (Number.isFinite(pct) && pct >= 0 && pct <= RADIUS_MARKER_FILL_MAX * 100) {
                          onRadiusMarkersChange({ ...radiusMarkers, fillOpacity: pct / 100 });
                        }
                      }}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={radiusMarkers.outlineWidth !== DEFAULT_RADIUS_MARKERS_OPTIONS.outlineWidth}
                  onReset={() =>
                    onRadiusMarkersChange({
                      ...radiusMarkers,
                      outlineWidth: DEFAULT_RADIUS_MARKERS_OPTIONS.outlineWidth,
                    })
                  }
                  searchId={pluginSearchId('radiusMarkers', 'Outline width')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Outline width:</span>
                    <OsrsNumberInput
                      min={RADIUS_MARKER_WIDTH_MIN}
                      max={RADIUS_MARKER_WIDTH_MAX}
                      step={RADIUS_MARKER_WIDTH_STEP}
                      value={radiusMarkers.outlineWidth}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (Number.isFinite(val) && val >= RADIUS_MARKER_WIDTH_MIN && val <= RADIUS_MARKER_WIDTH_MAX) {
                          onRadiusMarkersChange({ ...radiusMarkers, outlineWidth: val });
                        }
                      }}
                    />
                  </div>
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Target True Tile"
                pluginKey="targetTrueTile"
                isOn={targetTrueTileEnabled}
                onToggle={onTargetTrueTileToggle}
                expanded={expandedPlugins.targetTrueTile}
                onToggleExpand={() => toggleExpand('targetTrueTile')}
              >
                <SettingRow
                  isModified={targetTrueTile.color.toLowerCase() !== DEFAULT_TARGET_TRUE_TILE_OPTIONS.color}
                  onReset={() =>
                    onTargetTrueTileChange({
                      ...targetTrueTile,
                      color: DEFAULT_TARGET_TRUE_TILE_OPTIONS.color,
                    })
                  }
                  searchId={pluginSearchId('targetTrueTile', 'Color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Color:</span>
                    <TileIndicatorColorInput
                      color={targetTrueTile.color}
                      onCommit={(color) => onTargetTrueTileChange({ ...targetTrueTile, color: color.toLowerCase() })}
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={
                    Math.abs(targetTrueTile.fillOpacity - DEFAULT_TARGET_TRUE_TILE_OPTIONS.fillOpacity) > 0.005
                  }
                  onReset={() =>
                    onTargetTrueTileChange({
                      ...targetTrueTile,
                      fillOpacity: DEFAULT_TARGET_TRUE_TILE_OPTIONS.fillOpacity,
                    })
                  }
                  searchId={pluginSearchId('targetTrueTile', 'Fill opacity')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">
                      Fill opacity ({Math.round(targetTrueTile.fillOpacity * 100)}%):
                    </span>
                    <OsrsNumberInput
                      min={0}
                      max={Math.round(TARGET_TRUE_TILE_FILL_MAX * 100)}
                      step={5}
                      value={Math.round(targetTrueTile.fillOpacity * 100)}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const pct = parseFloat(e.target.value);
                        if (Number.isFinite(pct) && pct >= 0 && pct <= TARGET_TRUE_TILE_FILL_MAX * 100) {
                          onTargetTrueTileChange({ ...targetTrueTile, fillOpacity: pct / 100 });
                        }
                      }}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={targetTrueTile.outlineWidth !== DEFAULT_TARGET_TRUE_TILE_OPTIONS.outlineWidth}
                  onReset={() =>
                    onTargetTrueTileChange({
                      ...targetTrueTile,
                      outlineWidth: DEFAULT_TARGET_TRUE_TILE_OPTIONS.outlineWidth,
                    })
                  }
                  searchId={pluginSearchId('targetTrueTile', 'Outline width')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Outline width:</span>
                    <OsrsNumberInput
                      min={TARGET_TRUE_TILE_WIDTH_MIN}
                      max={TARGET_TRUE_TILE_WIDTH_MAX}
                      step={TARGET_TRUE_TILE_WIDTH_STEP}
                      value={targetTrueTile.outlineWidth}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (
                          Number.isFinite(val) &&
                          val >= TARGET_TRUE_TILE_WIDTH_MIN &&
                          val <= TARGET_TRUE_TILE_WIDTH_MAX
                        ) {
                          onTargetTrueTileChange({ ...targetTrueTile, outlineWidth: val });
                        }
                      }}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  isModified={targetTrueTile.keepLastTarget !== DEFAULT_TARGET_TRUE_TILE_OPTIONS.keepLastTarget}
                  onReset={() =>
                    onTargetTrueTileChange({
                      ...targetTrueTile,
                      keepLastTarget: DEFAULT_TARGET_TRUE_TILE_OPTIONS.keepLastTarget,
                    })
                  }
                  searchId={pluginSearchId('targetTrueTile', 'Keep last target')}
                >
                  <OsrsCheckbox
                    label="Keep last target"
                    checked={targetTrueTile.keepLastTarget}
                    onChange={() =>
                      onTargetTrueTileChange({
                        ...targetTrueTile,
                        keepLastTarget: !targetTrueTile.keepLastTarget,
                      })
                    }
                  />
                </SettingRow>
                <SettingRow
                  isModified={targetTrueTile.cornersOnly !== DEFAULT_TARGET_TRUE_TILE_OPTIONS.cornersOnly}
                  onReset={() =>
                    onTargetTrueTileChange({
                      ...targetTrueTile,
                      cornersOnly: DEFAULT_TARGET_TRUE_TILE_OPTIONS.cornersOnly,
                    })
                  }
                  searchId={pluginSearchId('targetTrueTile', 'Corners only')}
                >
                  <OsrsCheckbox
                    label="Corners only"
                    checked={targetTrueTile.cornersOnly}
                    onChange={() =>
                      onTargetTrueTileChange({
                        ...targetTrueTile,
                        cornersOnly: !targetTrueTile.cornersOnly,
                      })
                    }
                  />
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Tile Grid"
                pluginKey="tileGrid"
                isOn={tileGridEnabled}
                onToggle={onTileGridToggle}
                expanded={expandedPlugins.tileGrid}
                onToggleExpand={() => toggleExpand('tileGrid')}
              >
                <SettingRow
                  isModified={tileGridColor.toLowerCase() !== D.tileGridColor}
                  onReset={() => onTileGridColorChange(D.tileGridColor)}
                  searchId={pluginSearchId('tileGrid', 'Color')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Color:</span>
                    <TileIndicatorColorInput
                      color={tileGridColor}
                      onCommit={(color) => onTileGridColorChange(color.toLowerCase())}
                      onMouseDown={blockNonLeftClick}
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  isModified={tileGridOpacity !== D.tileGridOpacity}
                  onReset={() => onTileGridOpacityChange(D.tileGridOpacity)}
                  searchId={pluginSearchId('tileGrid', 'Opacity')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Opacity (%):</span>
                    <OsrsNumberInput
                      min={0}
                      max={100}
                      value={Math.round(tileGridOpacity * 100)}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val) && val >= 0 && val <= 100) {
                          onTileGridOpacityChange(val / 100);
                        }
                      }}
                    />
                  </div>
                </SettingRow>

                <SettingRow
                  isModified={Math.abs(tileGridWidth - D.tileGridWidth) > 0.01}
                  onReset={() => {
                    onTileGridWidthChange(D.tileGridWidth);
                    setEditingGridWidth(null);
                  }}
                  searchId={pluginSearchId('tileGrid', 'Line width')}
                >
                  <div className="plugin-setting-row">
                    <span className="plugin-setting-label">Line width:</span>
                    <OsrsNumberInput
                      min={TILE_GRID_WIDTH_MIN}
                      max={TILE_GRID_WIDTH_MAX}
                      step={TILE_GRID_WIDTH_STEP}
                      value={editingGridWidth ?? String(tileGridWidth)}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        // As Line Markers: commit each in-range value so the grid redraws as it
                        // changes; the draft holds the incomplete ones ("", "0.").
                        const raw = e.target.value;
                        setEditingGridWidth(raw);
                        const v = parseFloat(raw);
                        if (Number.isFinite(v) && v >= TILE_GRID_WIDTH_MIN && v <= TILE_GRID_WIDTH_MAX) {
                          onTileGridWidthChange(v);
                        }
                      }}
                      onBlur={() => setEditingGridWidth(null)}
                    />
                  </div>
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Tile Indicators"
                pluginKey="tileIndicators"
                isOn={tileIndicatorsEnabled}
                onToggle={onTileIndicatorsToggle}
                expanded={expandedPlugins.tileIndicators}
                onToggleExpand={() => toggleExpand('tileIndicators')}
              >
                <div className="ti-group">
                  {(['trueTile', 'hoverTile', 'destinationTile'] as const).map((tileType) => {
                    const style = tileIndicatorConfig[tileType];
                    const defaults = TID[tileType];
                    const label =
                      tileType === 'trueTile'
                        ? 'True Tile'
                        : tileType === 'hoverTile'
                          ? 'Hover Tile'
                          : 'Destination Tile';
                    const editingW = editingWidth[tileType];
                    const effectiveWidth = editingW != null ? parseFloat(String(editingW)) : style.width;
                    const isWidthModified =
                      !Number.isNaN(effectiveWidth) && Math.abs(effectiveWidth - defaults.width) > 0.01;
                    const isAnyModified =
                      style.color !== defaults.color ||
                      isWidthModified ||
                      style.cornerOnly !== defaults.cornerOnly ||
                      style.enabled !== defaults.enabled;
                    return (
                      <SettingRow
                        key={tileType}
                        searchId={pluginSearchId('tileIndicators', label)}
                        isModified={isAnyModified}
                        onReset={() => {
                          onTileIndicatorStyleChange(tileType, 'color', defaults.color);
                          onTileIndicatorStyleChange(tileType, 'width', defaults.width);
                          onTileIndicatorStyleChange(tileType, 'cornerOnly', defaults.cornerOnly);
                          onTileIndicatorStyleChange(tileType, 'enabled', defaults.enabled);
                          setEditingWidth((prev) => {
                            const next = { ...prev };
                            delete next[tileType];
                            return next;
                          });
                        }}
                      >
                        <div className="ti-item">
                          <div className="ti-header">
                            <TileIndicatorColorInput
                              color={style.color}
                              onCommit={(color) => onTileIndicatorStyleChange(tileType, 'color', color)}
                              onMouseDown={blockNonLeftClick}
                            />
                            <span className="ti-label">{label}</span>
                            <OsrsToggle
                              checked={style.enabled}
                              onChange={() => onTileIndicatorStyleChange(tileType, 'enabled', !style.enabled)}
                              size="small"
                            />
                          </div>
                          <div className="ti-controls" style={{ opacity: style.enabled ? 1 : 0.4 }}>
                            <div className="ti-control-group">
                              <span className="ti-control-label">Width:</span>
                              <OsrsNumberInput
                                min={0.5}
                                max={10}
                                step={0.5}
                                value={editingWidth[tileType] ?? String(style.width)}
                                onMouseDown={blockNonLeftClick}
                                onChange={(e) => setEditingWidth((prev) => ({ ...prev, [tileType]: e.target.value }))}
                                onBlur={(e) => {
                                  const v = parseFloat(e.target.value);
                                  if (!Number.isNaN(v) && v >= 0.5 && v <= 10) {
                                    onTileIndicatorStyleChange(tileType, 'width', v);
                                  }
                                  setEditingWidth((prev) => {
                                    const next = { ...prev };
                                    delete next[tileType];
                                    return next;
                                  });
                                }}
                              />
                            </div>
                            <OsrsCheckbox
                              label="Corners only"
                              checked={style.cornerOnly}
                              onChange={() => onTileIndicatorStyleChange(tileType, 'cornerOnly', !style.cornerOnly)}
                            />
                          </div>
                        </div>
                      </SettingRow>
                    );
                  })}
                </div>
              </PluginRow>

              <PluginRow
                label="Tile Markers"
                pluginKey="tileMarkers"
                absentOptions={availablePresets.length > 0 ? undefined : [pluginSearchId('tileMarkers', 'Presets')]}
                isOn={showTileMarkers}
                onToggle={onToggleShowTileMarkers}
                expanded={expandedPlugins.tileMarkers}
                onToggleExpand={() => toggleExpand('tileMarkers')}
              >
                <div className="tile-marker-panel">
                  {markersReadOnly && (
                    <div className="tile-marker-io-status">This replay is drawing its own markers.</div>
                  )}
                  {availablePresets.length > 0 && (
                    <div className="tile-preset-section">
                      <div className="tile-preset-header" data-search-id={pluginSearchId('tileMarkers', 'Presets')}>
                        <span className="tile-preset-title">Presets</span>
                        <div className="tile-preset-bulk-actions">
                          <OsrsButton
                            variant="small"
                            onClick={onDeactivateAllPresets}
                            disabled={markersReadOnly || !availablePresets.some((p) => activePresetIds.includes(p.id))}
                          >
                            Clear
                          </OsrsButton>
                        </div>
                      </div>
                      <div className="tile-preset-list">
                        {availablePresets.map((preset) => {
                          const isActive = activePresetIds.includes(preset.id);
                          return (
                            <div key={preset.id} className={`tile-preset-item ${isActive ? 'active' : ''}`}>
                              <div className="tile-preset-item-toggle" title={preset.description}>
                                <button
                                  type="button"
                                  className="tile-preset-item-toggle"
                                  disabled={markersReadOnly}
                                  onClick={() => onTogglePreset(preset.id)}
                                >
                                  <div className="tile-preset-item-info">
                                    <span className="tile-preset-item-name">{preset.name}</span>
                                    <span className="tile-preset-item-count">{preset.markers.length} tiles</span>
                                  </div>
                                </button>
                                <OsrsToggle
                                  checked={isActive}
                                  onChange={() => onTogglePreset(preset.id)}
                                  disabled={markersReadOnly}
                                  size="small"
                                />
                                {preset.link && (
                                  <a
                                    href={preset.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="tile-preset-item-link"
                                    title="Watch tutorial"
                                  >
                                    <span className="tile-preset-link-icon" aria-hidden="true">
                                      &#9654;
                                    </span>
                                    <span className="tile-preset-link-text">Tutorial</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  className="tile-preset-export-btn"
                                  title="Export preset as RuneLite ground markers"
                                  onClick={() => onExportPreset(preset.id)}
                                >
                                  Export
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="tile-marker-section">
                    <div className="tile-marker-header" data-search-id={pluginSearchId('tileMarkers', 'Your Markers')}>
                      <span className="tile-marker-title">Your Markers</span>
                      <div className="tile-marker-count-badge">{tileMarkers.length}</div>
                    </div>

                    <div className="tile-marker-panel-list">
                      {tileMarkers.length === 0 ? (
                        <div className="tile-marker-panel-empty">
                          <kbd className="kbd">Shift + Right-click</kbd> a tile to mark
                        </div>
                      ) : (
                        tileMarkers.map((marker) => (
                          <div key={`${marker.x},${marker.y}`} className="tile-marker-panel-item">
                            <span className="tile-marker-panel-item-info">
                              <span
                                className="tile-marker-panel-item-swatch"
                                style={{
                                  backgroundColor: marker.color,
                                  opacity: marker.opacity,
                                  flexShrink: 0,
                                }}
                              />
                              <span
                                className="tile-marker-panel-item-text"
                                title={
                                  marker.label
                                    ? `[${marker.x}, ${marker.y}] "${marker.label}"`
                                    : `[${marker.x}, ${marker.y}]`
                                }
                              >
                                [{marker.x}, {marker.y}]{marker.label ? ` "${marker.label}"` : ''}
                              </span>
                            </span>
                            <HoverHintButton
                              type="button"
                              className="tile-marker-panel-remove-btn"
                              disabled={markersReadOnly}
                              onClick={() => onRemoveMarker(marker.x, marker.y)}
                              aria-label="Remove marker"
                            >
                              <span>&times;</span>
                            </HoverHintButton>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="tile-marker-panel-actions">
                      <div className="tile-marker-io-actions">
                        <OsrsButton
                          className="tile-marker-panel-clear-btn"
                          onClick={onClearAllMarkers}
                          disabled={markersReadOnly || tileMarkers.length === 0}
                        >
                          Clear All
                        </OsrsButton>
                        <OsrsButton
                          variant="small"
                          className="tile-marker-io-btn"
                          onClick={onExportMarkers}
                          disabled={tileMarkers.length === 0}
                        >
                          Export
                        </OsrsButton>
                        <OsrsButton
                          variant="small"
                          className="tile-marker-io-btn"
                          onClick={onImportMarkers}
                          disabled={markersReadOnly}
                        >
                          Import
                        </OsrsButton>
                      </div>
                      {importExportStatus && <div className="tile-marker-io-status">{importExportStatus}</div>}
                    </div>
                  </div>

                  <div className="plugin-section-divider">
                    <span className="plugin-section-title">Options</span>
                  </div>
                  <div className="plugin-options-stack">
                    <SettingRow
                      isModified={!showTileMarkerLabels}
                      onReset={onToggleShowTileMarkerLabels}
                      hideReset={markersReadOnly}
                      searchId={pluginSearchId('tileMarkers', 'Show Labels')}
                    >
                      <OsrsCheckbox
                        label="Show Labels"
                        checked={showTileMarkerLabels}
                        onChange={() => onToggleShowTileMarkerLabels()}
                        disabled={markersReadOnly}
                      />
                    </SettingRow>
                    <SettingRow
                      isModified={Math.abs(tileMarkerWidth - DEFAULT_TILE_MARKER_WIDTH) > 0.01}
                      onReset={() => {
                        onTileMarkerWidthChange(DEFAULT_TILE_MARKER_WIDTH);
                        setEditingTileWidth(null);
                      }}
                      hideReset={markersReadOnly}
                      searchId={pluginSearchId('tileMarkers', 'Border width')}
                    >
                      <div className="plugin-setting-row">
                        <span className="plugin-setting-label">Border width:</span>
                        <OsrsNumberInput
                          min={TILE_MARKER_WIDTH_MIN}
                          max={TILE_MARKER_WIDTH_MAX}
                          step={TILE_MARKER_WIDTH_STEP}
                          value={editingTileWidth ?? String(tileMarkerWidth)}
                          disabled={markersReadOnly}
                          onMouseDown={blockNonLeftClick}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setEditingTileWidth(raw);
                            const v = parseFloat(raw);
                            if (Number.isFinite(v) && v >= TILE_MARKER_WIDTH_MIN && v <= TILE_MARKER_WIDTH_MAX) {
                              onTileMarkerWidthChange(v);
                            }
                          }}
                          onBlur={() => setEditingTileWidth(null)}
                        />
                      </div>
                    </SettingRow>
                  </div>
                </div>
              </PluginRow>
            </PluginGroup>

            <PluginGroup
              groupId="controlsCamera"
              title="Controls & Camera"
              activeCount={controlsCameraActive}
              totalCount={5}
              collapsed={!!collapsedGroups.controlsCamera}
              onToggleCollapse={() => toggleGroup('controlsCamera')}
            >
              <PluginRow
                label="Animation Smoothing"
                pluginKey="animationSmoothing"
                isOn={animationSmoothingEnabled}
                onToggle={onAnimationSmoothingToggle}
                expanded={expandedPlugins.animationSmoothing}
                onToggleExpand={() => toggleExpand('animationSmoothing')}
              />

              <PluginRow
                label="Anti Drag"
                pluginKey="antiDrag"
                isOn={antiDragEnabled}
                onToggle={onAntiDragToggle}
                expanded={expandedPlugins.antiDrag}
                onToggleExpand={() => toggleExpand('antiDrag')}
              >
                <SettingRow
                  isModified={dragOnShiftOnly !== AD.onShiftOnly}
                  onReset={() => {
                    if (dragOnShiftOnly !== AD.onShiftOnly) onDragOnShiftOnlyToggle();
                  }}
                  searchId={pluginSearchId('antiDrag', 'Require Shift to drag')}
                >
                  <OsrsCheckbox
                    label="Require Shift to drag"
                    checked={dragOnShiftOnly}
                    onChange={() => onDragOnShiftOnlyToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={antiDragCtrlToDrag !== AD.ctrlToDrag}
                  onReset={() => {
                    if (antiDragCtrlToDrag !== AD.ctrlToDrag) onAntiDragCtrlToDragToggle();
                  }}
                  searchId={pluginSearchId('antiDrag', 'Ctrl to drag immediately')}
                >
                  <OsrsCheckbox
                    label="Ctrl to drag immediately"
                    checked={antiDragCtrlToDrag}
                    onChange={() => onAntiDragCtrlToDragToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={antiDragDelay !== AD.dragDelay}
                  onReset={() => onAntiDragDelayChange(AD.dragDelay)}
                  searchId={pluginSearchId('antiDrag', 'Drag delay')}
                >
                  <div className="plugin-setting-row" style={{ opacity: dragOnShiftOnly ? 0.4 : 1 }}>
                    <span className="plugin-setting-label">Drag delay:</span>
                    <OsrsNumberInput
                      min={0}
                      max={2000}
                      value={antiDragDelay}
                      fieldWidth={40}
                      disabled={dragOnShiftOnly}
                      onMouseDown={blockNonLeftClick}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10);
                        if (!Number.isNaN(v) && v >= 0 && v <= 2000) onAntiDragDelayChange(v);
                      }}
                    />
                    <span className="plugin-setting-label" style={{ marginLeft: 2 }}>
                      ms
                    </span>
                  </div>
                </SettingRow>
              </PluginRow>

              <PluginRow
                label="Camera"
                pluginKey="camera"
                isOn={cameraPluginEnabled}
                onToggle={onCameraPluginToggle}
                expanded={expandedPlugins.camera}
                onToggleExpand={() => toggleExpand('camera')}
              >
                {/* Two zones, and the split is by what the camera DOES, not by control type:
                the inverts belong with rotation because they invert its two axes, and
                "Speed" reads as zoom speed only while it sits under the Zoom heading. */}
                <div className="plugin-group">
                  <div className="plugin-group-label">Rotate</div>
                  <SettingRow
                    isModified={cameraVerticalCamera !== D.cameraVerticalCamera}
                    onReset={() => {
                      if (cameraVerticalCamera !== D.cameraVerticalCamera) onCameraVerticalCameraToggle();
                    }}
                    searchId={pluginSearchId('camera', 'Expand pitch limit')}
                  >
                    <OsrsCheckbox
                      label="Expand pitch limit"
                      checked={cameraVerticalCamera}
                      onChange={() => onCameraVerticalCameraToggle()}
                    />
                  </SettingRow>
                  <SettingRow
                    isModified={cameraInvertYaw !== D.cameraInvertYaw}
                    onReset={() => {
                      if (cameraInvertYaw !== D.cameraInvertYaw) onCameraInvertYawToggle();
                    }}
                    searchId={pluginSearchId('camera', 'Invert yaw')}
                  >
                    <OsrsCheckbox
                      label="Invert yaw"
                      checked={cameraInvertYaw}
                      onChange={() => onCameraInvertYawToggle()}
                    />
                  </SettingRow>
                  <SettingRow
                    isModified={cameraInvertPitch !== D.cameraInvertPitch}
                    onReset={() => {
                      if (cameraInvertPitch !== D.cameraInvertPitch) onCameraInvertPitchToggle();
                    }}
                    searchId={pluginSearchId('camera', 'Invert pitch')}
                  >
                    <OsrsCheckbox
                      label="Invert pitch"
                      checked={cameraInvertPitch}
                      onChange={() => onCameraInvertPitchToggle()}
                    />
                  </SettingRow>
                  <SettingRow
                    isModified={cameraRightClickMovesCamera !== D.cameraRightClickMovesCamera}
                    onReset={() => {
                      if (cameraRightClickMovesCamera !== D.cameraRightClickMovesCamera) {
                        onCameraRightClickMovesCameraToggle();
                      }
                    }}
                    searchId={pluginSearchId('camera', 'Right-click moves camera')}
                  >
                    <OsrsCheckbox
                      label="Right-click moves camera"
                      checked={cameraRightClickMovesCamera}
                      onChange={() => onCameraRightClickMovesCameraToggle()}
                    />
                  </SettingRow>
                  <SettingRow
                    isModified={cameraSpeed !== D.cameraSpeed}
                    onReset={() => onCameraSpeedChange(D.cameraSpeed)}
                    searchId={pluginSearchId('camera', 'Keyboard speed')}
                  >
                    <div className="plugin-setting-row">
                      <span className="plugin-setting-label">Keyboard speed:</span>
                      <OsrsNumberInput
                        min={0.1}
                        step={0.1}
                        value={cameraSpeed}
                        onMouseDown={blockNonLeftClick}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v) && v > 0) onCameraSpeedChange(v);
                        }}
                      />
                    </div>
                  </SettingRow>
                  <SettingRow
                    isModified={cameraDragSpeed !== D.cameraDragSpeed}
                    onReset={() => onCameraDragSpeedChange(D.cameraDragSpeed)}
                    searchId={pluginSearchId('camera', 'Mouse speed')}
                  >
                    <div className="plugin-setting-row">
                      <span className="plugin-setting-label">Mouse speed:</span>
                      <OsrsNumberInput
                        min={0.1}
                        step={0.1}
                        value={cameraDragSpeed}
                        onMouseDown={blockNonLeftClick}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (Number.isFinite(v) && v > 0) onCameraDragSpeedChange(v);
                        }}
                      />
                    </div>
                  </SettingRow>
                </div>

                <div className="plugin-group">
                  <div className="plugin-group-label">Zoom</div>
                  <SettingRow
                    isModified={cameraInnerZoomLevel !== D.cameraInnerZoomLevel}
                    onReset={() => onCameraInnerZoomLevelChange(D.cameraInnerZoomLevel)}
                    searchId={pluginSearchId('camera', 'Inner limit')}
                  >
                    <div className="plugin-setting-row">
                      <span className="plugin-setting-label">Inner limit:</span>
                      <OsrsNumberInput
                        min={INNER_ZOOM_LEVEL_MIN}
                        max={INNER_ZOOM_LEVEL_MAX}
                        value={cameraInnerZoomLevel}
                        onMouseDown={blockNonLeftClick}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (!Number.isNaN(v) && v >= INNER_ZOOM_LEVEL_MIN && v <= INNER_ZOOM_LEVEL_MAX) {
                            onCameraInnerZoomLevelChange(v);
                          }
                        }}
                      />
                    </div>
                  </SettingRow>
                  <SettingRow
                    isModified={cameraOuterZoomLimit !== D.cameraOuterZoomLimit}
                    onReset={() => onCameraOuterZoomLimitChange(D.cameraOuterZoomLimit)}
                    searchId={pluginSearchId('camera', 'Outer limit')}
                  >
                    <div className="plugin-setting-row">
                      <span className="plugin-setting-label">Outer limit:</span>
                      <OsrsNumberInput
                        min={-400}
                        max={400}
                        value={cameraOuterZoomLimit}
                        onMouseDown={blockNonLeftClick}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (!Number.isNaN(v) && v >= -400 && v <= 400) onCameraOuterZoomLimitChange(v);
                        }}
                      />
                    </div>
                  </SettingRow>
                  <SettingRow
                    isModified={cameraZoomIncrement !== D.cameraZoomIncrement}
                    onReset={() => onCameraZoomIncrementChange(D.cameraZoomIncrement)}
                    searchId={pluginSearchId('camera', 'Speed')}
                  >
                    <div className="plugin-setting-row">
                      <span className="plugin-setting-label">Speed:</span>
                      <OsrsNumberInput
                        min={1}
                        value={cameraZoomIncrement}
                        onMouseDown={blockNonLeftClick}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (Number.isFinite(v) && v > 0) onCameraZoomIncrementChange(v);
                        }}
                      />
                    </div>
                  </SettingRow>
                </div>
              </PluginRow>

              <PluginRow
                label="Custom Menu Swaps"
                pluginKey="customMenuSwaps"
                isOn={customMenuSwapsEnabled}
                onToggle={onCustomMenuSwapsToggle}
                expanded={expandedPlugins.customMenuSwaps}
                onToggleExpand={() => toggleExpand('customMenuSwaps')}
              >
                {/* No SettingRow: its reset would sit one stray click away from wiping every rule the
                user typed, with no undo, and its modified bar would run the full height of the box. */}
                <div className="menu-swaps-field" data-search-id={pluginSearchId('customMenuSwaps', 'Rules')}>
                  <span className="menu-swaps-field-label">Rules</span>
                  <textarea
                    className="menu-swaps-input"
                    rows={4}
                    spellCheck={false}
                    aria-label="Left-click swaps"
                    aria-describedby="custom-menu-swaps-format"
                    value={customMenuSwaps}
                    placeholder="Enter one rule per line"
                    onChange={(e) => onCustomMenuSwapsChange(e.target.value)}
                  />
                  <div id="custom-menu-swaps-format" className="menu-swaps-format">
                    <p className="menu-swaps-format-line">
                      <span className="menu-swaps-format-literal">option,target</span>
                      <span>
                        e.g. <span className="menu-swaps-format-literal">attack,void flare*</span>
                      </span>
                    </p>
                    <p className="menu-swaps-format-line">* matches any name. Later lines win.</p>
                  </div>
                </div>
              </PluginRow>

              <PluginRow
                label="Instant Inventory"
                pluginKey="instantInventory"
                isOn={instantInventoryEnabled}
                onToggle={onInstantInventoryToggle}
                expanded={expandedPlugins.instantInventory}
                onToggleExpand={() => toggleExpand('instantInventory')}
              >
                <SettingRow
                  isModified={instantPrayerEnabled !== D.instantPrayerEnabled}
                  onReset={() => {
                    if (instantPrayerEnabled !== D.instantPrayerEnabled) onInstantPrayerToggle();
                  }}
                  searchId={pluginSearchId('instantInventory', 'Instant prayer')}
                >
                  <OsrsCheckbox
                    label="Instant prayer"
                    checked={instantPrayerEnabled}
                    onChange={() => onInstantPrayerToggle()}
                  />
                </SettingRow>
              </PluginRow>
            </PluginGroup>

            <PluginGroup
              groupId="developer"
              title="Developer"
              collapsed={!!collapsedGroups.developer}
              onToggleCollapse={() => toggleGroup('developer')}
            >
              <PluginRow
                label="Debug Overlays"
                pluginKey="debugOverlays"
                expanded={expandedPlugins.debugOverlays}
                onToggleExpand={() => toggleExpand('debugOverlays')}
              >
                {(layoutReadOnly || pluginsReadOnly) && (
                  <p className="plugin-off-note">This replay sets the overlays that are grayed out.</p>
                )}
                <SettingRow
                  isModified={showCoordinates !== D.showCoordinates}
                  onReset={() => {
                    if (showCoordinates !== D.showCoordinates) onShowCoordinatesToggle();
                  }}
                  hideReset={layoutReadOnly}
                  searchId={pluginSearchId('debugOverlays', 'Coordinate Overlay')}
                >
                  <OsrsCheckbox
                    disabled={layoutReadOnly}
                    label="Coordinate Overlay"
                    checked={showCoordinates}
                    onChange={() => onShowCoordinatesToggle()}
                  />
                </SettingRow>

                <SettingRow
                  isModified={showNpcClickbox !== D.showNpcClickbox}
                  onReset={() => {
                    if (showNpcClickbox !== D.showNpcClickbox) onShowNpcClickboxToggle();
                  }}
                  searchId={pluginSearchId('debugOverlays', 'NPC Clickbox')}
                >
                  <OsrsCheckbox
                    label="NPC Clickbox"
                    checked={showNpcClickbox}
                    onChange={() => onShowNpcClickboxToggle()}
                  />
                </SettingRow>

                <SettingRow
                  isModified={npcAttackTimerMetronomeEnabled !== D.npcAttackTimerMetronomeEnabled}
                  onReset={() => {
                    if (npcAttackTimerMetronomeEnabled !== D.npcAttackTimerMetronomeEnabled) {
                      onNpcAttackTimerMetronomeToggle();
                    }
                  }}
                  hideReset={pluginsReadOnly}
                  searchId={pluginSearchId('debugOverlays', 'NPC Attack Timer Metronome')}
                >
                  <OsrsCheckbox
                    disabled={pluginsReadOnly}
                    label="NPC Attack Timer Metronome"
                    checked={npcAttackTimerMetronomeEnabled}
                    onChange={() => onNpcAttackTimerMetronomeToggle()}
                  />
                </SettingRow>

                <SettingRow
                  isModified={showTickTiming !== D.showTickTiming}
                  onReset={() => {
                    if (showTickTiming !== D.showTickTiming) onShowTickTimingToggle();
                  }}
                  searchId={pluginSearchId('debugOverlays', 'Tick Timing')}
                >
                  <OsrsCheckbox
                    label="Tick Timing"
                    checked={showTickTiming}
                    onChange={() => onShowTickTimingToggle()}
                  />
                </SettingRow>

                <SettingRow
                  isModified={showSoundDebug !== D.showSoundDebug}
                  onReset={() => {
                    if (showSoundDebug !== D.showSoundDebug) onShowSoundDebugToggle();
                  }}
                  searchId={pluginSearchId('debugOverlays', 'Sound Debug')}
                >
                  <OsrsCheckbox
                    label="Sound Debug"
                    checked={showSoundDebug}
                    onChange={() => onShowSoundDebugToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={showCameraDebug !== D.showCameraDebug}
                  onReset={() => {
                    if (showCameraDebug !== D.showCameraDebug) onShowCameraDebugToggle();
                  }}
                  searchId={pluginSearchId('debugOverlays', 'Camera Debug')}
                >
                  <OsrsCheckbox
                    label="Camera Debug"
                    checked={showCameraDebug}
                    onChange={() => onShowCameraDebugToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={showModifierKeys !== D.showModifierKeys}
                  onReset={() => {
                    if (showModifierKeys !== D.showModifierKeys) onShowModifierKeysToggle();
                  }}
                  searchId={pluginSearchId('debugOverlays', 'Input Display')}
                >
                  <OsrsCheckbox
                    label="Input Display"
                    checked={showModifierKeys}
                    onChange={() => onShowModifierKeysToggle()}
                  />
                </SettingRow>
                <SettingRow
                  isModified={hideHardwareAccelWarning !== D.hideHardwareAccelWarning}
                  onReset={() => {
                    if (hideHardwareAccelWarning !== D.hideHardwareAccelWarning) onHideHardwareAccelWarningToggle();
                  }}
                  searchId={pluginSearchId('debugOverlays', 'Hide HW Accel Warning')}
                >
                  <OsrsCheckbox
                    label="Hide HW Accel Warning"
                    checked={hideHardwareAccelWarning}
                    onChange={() => onHideHardwareAccelWarningToggle()}
                  />
                </SettingRow>
                {encounterDebugFlagsInfo.length > 0 && (
                  <>
                    {encounterDebugSectionTitle && (
                      <div className="plugin-section-divider">
                        <span className="plugin-section-title">{encounterDebugSectionTitle}</span>
                      </div>
                    )}

                    {encounterDebugFlagsInfo.map((flag) => (
                      <OsrsCheckbox
                        key={flag.key}
                        label={flag.label}
                        checked={!!encounterDebugFlags[flag.key]}
                        onChange={() => onSetEncounterDebugFlag(flag.key, !encounterDebugFlags[flag.key])}
                      />
                    ))}
                  </>
                )}
              </PluginRow>
            </PluginGroup>
          </div>
          {search.active && (
            <SidebarSearchResults
              search={search}
              id={resultsId}
              layout={fixedLayout ? 'fixed' : mobileLayout ? 'mobile' : 'resizable'}
            />
          )}
        </div>
      </aside>
    </ReplayLocksContext.Provider>
  );
};

// Keep the DOM and row/edit/scroll state through the exit transition, but ignore
// parent tick updates while inert. Opening always renders with the latest props
// before the enter transition; fresh callbacks from App need no equality checks.
export const PluginsPanel = memo(PluginsPanelContent, (previous, next) => !previous.visible && !next.visible);
