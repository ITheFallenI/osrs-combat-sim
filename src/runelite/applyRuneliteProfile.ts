import {
  acceptsKeybindingKey,
  type KeybindingChange,
  type KeybindingTarget,
  keybindingId,
  saveKeybindingChanges,
} from '../hooks/keybindStore';
import type { PersistedSettings } from '../hooks/usePersistedSettings';
import { DEFAULT_ENTITY_HIDER_OPTIONS, type EntityHiderOptions } from '../types/entityHider';
import type { TileIndicatorConfig } from '../types/tileIndicators';
import { normalizeHotkeyKey } from '../util/hotkey';
import type {
  ParsedRuneliteProfile,
  RuneliteImportSelection,
  RuneliteShellSettings,
} from './types';

export const DEFAULT_RUNELITE_IMPORT_SELECTION: RuneliteImportSelection = {
  window: true,
  hotkeys: true,
  forceFkeyRemap: false,
  display: true,
  plugins: true,
  inventoryTags: true,
};

export interface ApplyRuneliteProfileTargets {
  readonly currentShell: RuneliteShellSettings;
  readonly updateShell: (patch: Partial<RuneliteShellSettings>) => void;
  readonly currentSettings: PersistedSettings;
  readonly updateSetting: <K extends keyof PersistedSettings>(key: K, value: PersistedSettings[K]) => void;
  readonly currentTileIndicators: { readonly enabled: boolean; readonly config: TileIndicatorConfig };
  readonly replaceTileIndicators: (next: { enabled: boolean; config: TileIndicatorConfig }) => void;
  readonly replaceAntiDrag: (patch: {
    enabled?: boolean;
    onShiftOnly?: boolean;
    dragDelay?: number;
    ctrlToDrag?: boolean;
  }) => void;
  readonly importInventoryTags: (tags: Record<string, string>, showTags?: boolean) => void;
  readonly applyWindowBounds?: boolean;
}

export interface RuneliteImportSummary {
  readonly appliedItems: readonly string[];
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * Apply a parsed RuneLite profile cleanly into the RuneLite desktop shell and Scim.GG state.
 */
export function applyRuneliteProfile(
  profile: ParsedRuneliteProfile,
  selection: RuneliteImportSelection,
  targets: ApplyRuneliteProfileTargets,
): RuneliteImportSummary {
  const applied: string[] = [];

  if (selection.window) {
    const w = profile.window;
    const shellPatch: Mutable<Partial<RuneliteShellSettings>> = {
      lastImportedProfileName: profile.meta.name ?? 'RuneLite Profile',
    };

    if (w.gameSize) {
      shellPatch.gameSize = { width: w.gameSize.width, height: w.gameSize.height };
      applied.push(`Game size ${w.gameSize.width}×${w.gameSize.height}`);
    }
    if (w.automaticResizeType) {
      shellPatch.automaticResizeType = w.automaticResizeType;
    }
    if (typeof w.lockWindowSize === 'boolean') {
      shellPatch.lockWindowSize = w.lockWindowSize;
    }
    if (w.containInScreen) {
      shellPatch.containInScreen = w.containInScreen;
    }
    if (typeof w.rememberScreenBounds === 'boolean') {
      shellPatch.rememberScreenBounds = w.rememberScreenBounds;
    }
    if (typeof w.windowOpacity === 'number') {
      shellPatch.windowOpacity = w.windowOpacity;
    }
    if (typeof w.gameAlwaysOnTop === 'boolean') {
      shellPatch.gameAlwaysOnTop = w.gameAlwaysOnTop;
      if (w.gameAlwaysOnTop) applied.push('Always on top');
    }
    if (w.sidebarSide) {
      shellPatch.sidebarSide = w.sidebarSide;
      applied.push(`Sidebar ${w.sidebarSide.toLowerCase()}`);
    }
    if (typeof w.sidebarClosed === 'boolean') {
      shellPatch.sidebarVisible = !w.sidebarClosed;
    }

    targets.updateShell(shellPatch);

    if (window.runeliteDesktop) {
      void window.runeliteDesktop.applyWindowConfig({
        alwaysOnTop: shellPatch.gameAlwaysOnTop,
        lockWindowSize: shellPatch.lockWindowSize,
        windowOpacity: shellPatch.windowOpacity,
        containInScreen: shellPatch.containInScreen,
        rememberScreenBounds: shellPatch.rememberScreenBounds,
        bounds:
          targets.applyWindowBounds && w.clientBounds
            ? {
                x: w.clientBounds.x,
                y: w.clientBounds.y,
                width: w.clientBounds.width,
                height: w.clientBounds.height,
              }
            : undefined,
      });
    }
  }

  if (selection.hotkeys) {
    const hk = profile.hotkeys;
    const shellKeyPatch: Mutable<Partial<RuneliteShellSettings>> = {};
    if (hk.sidebarToggleKey?.key) {
      shellKeyPatch.sidebarToggleKey = hk.sidebarToggleKey;
    }
    if (hk.panelToggleKey?.key) {
      shellKeyPatch.panelToggleKey = hk.panelToggleKey;
    }
    if (Object.keys(shellKeyPatch).length > 0) {
      targets.updateShell(shellKeyPatch);
      applied.push(
        `Sidebar hotkeys (${hk.sidebarToggleKey?.display ?? targets.currentShell.sidebarToggleKey.display} / ${hk.panelToggleKey?.display ?? targets.currentShell.panelToggleKey.display})`,
      );
    }

    const keyChanges: KeybindingChange[] = [];
    const pushKeyChange = (target: KeybindingTarget, value: string | undefined) => {
      if (!value || !acceptsKeybindingKey(target, value)) return;
      const targetId = keybindingId(target);
      const normalized = normalizeHotkeyKey(value);
      for (let i = keyChanges.length - 1; i >= 0; i--) {
        if (keybindingId(keyChanges[i].target) === targetId || normalizeHotkeyKey(keyChanges[i].value) === normalized) {
          keyChanges.splice(i, 1);
        }
      }
      keyChanges.push({ target, value });
    };
    if (hk.dragHotkey?.scimKey) {
      pushKeyChange({ domain: 'ui', action: 'adjustLayout' }, hk.dragHotkey.scimKey);
    }
    if (hk.esc?.scimKey && !hk.esc.ctrl && !hk.esc.alt && !hk.esc.shift) {
      pushKeyChange({ domain: 'ui', action: 'closeOverlay' }, hk.esc.scimKey);
    }
    if (hk.keyRemappingEnabled !== false && hk.cameraRemap !== false) {
      if (hk.cameraUp?.key) pushKeyChange({ domain: 'camera', action: 'orbitTiltUp' }, hk.cameraUp.key);
      if (hk.cameraDown?.key) pushKeyChange({ domain: 'camera', action: 'orbitTiltDown' }, hk.cameraDown.key);
      if (hk.cameraLeft?.key) pushKeyChange({ domain: 'camera', action: 'orbitRotateLeft' }, hk.cameraLeft.key);
      if (hk.cameraRight?.key) pushKeyChange({ domain: 'camera', action: 'orbitRotateRight' }, hk.cameraRight.key);
    }
    if (hk.fkeyRemap || selection.forceFkeyRemap) {
      // Standard OSRS F-key layout -> Scim.GG tabs
      const fMap: ReadonlyArray<readonly [string, 'combat' | 'skills' | 'inventory' | 'equipment' | 'prayer' | 'spellbook' | 'settings']> = [
        ['f1', 'combat'],
        ['f2', 'skills'],
        ['f3', 'inventory'],
        ['f4', 'equipment'],
        ['f5', 'prayer'],
        ['f6', 'spellbook'],
        ['f11', 'settings'],
      ];
      for (const [fk, tab] of fMap) {
        const entry = hk.fKeys[fk];
        if (entry?.key && !entry.ctrl && !entry.alt && !entry.shift) {
          pushKeyChange({ domain: 'gamePanel', action: tab }, entry.key);
        }
      }
    }
    if (keyChanges.length > 0) {
      const result = saveKeybindingChanges(keyChanges, true);
      if (result.saved) {
        applied.push(`${keyChanges.length} keybind(s)`);
      }
    }
  }

  if (selection.display) {
    const d = profile.display;
    if (typeof d.stretchedModeEnabled === 'boolean') {
      targets.updateSetting('stretchedModePluginEnabled', d.stretchedModeEnabled);
    }
    if (typeof d.scalingFactor === 'number' && Number.isFinite(d.scalingFactor)) {
      const uiScale = Math.max(1, Math.min(3, Math.round((1 + d.scalingFactor / 100) * 100) / 100));
      targets.updateSetting('uiScale', uiScale);
      applied.push(`Stretched UI ${Math.round(uiScale * 100)}%`);
    }
    if (typeof d.integerScaling === 'boolean') {
      targets.updateSetting('fixedLayoutIntegerScaling', d.integerScaling);
    }
    if (typeof d.keepAspectRatio === 'boolean') {
      targets.updateSetting('fixedLayoutScale', d.keepAspectRatio ? 'fit' : 'stretch');
    }
    if (typeof d.drawFps === 'boolean' && d.fpsPluginEnabled !== false) {
      targets.updateSetting('showFps', d.drawFps);
      if (d.drawFps) applied.push('FPS overlay');
    }
    if (d.limitFps === false) {
      targets.updateSetting('fpsCap', 0);
    } else if (d.limitFps === true && typeof d.maxFps === 'number' && d.maxFps >= 15) {
      const allowed = [30, 60, 90, 120, 144] as const;
      const nearest = allowed.reduce((best, cand) =>
        Math.abs(cand - d.maxFps!) < Math.abs(best - d.maxFps!) ? cand : best,
      );
      targets.updateSetting('fpsCap', nearest);
    }
    if (typeof d.animationSmoothingEnabled === 'boolean') {
      targets.updateSetting('animationSmoothingEnabled', d.animationSmoothingEnabled);
    }
  }

  if (selection.plugins) {
    const p = profile.plugins;
    let pluginUpdates = 0;

    // Tile Indicators
    const ti = p.tileIndicators;
    if (
      ti.enabled !== undefined ||
      ti.highlightCurrentTile !== undefined ||
      ti.highlightDestinationTile !== undefined ||
      ti.highlightHoveredTile !== undefined
    ) {
      const cur = targets.currentTileIndicators.config;
      targets.replaceTileIndicators({
        enabled: ti.enabled ?? targets.currentTileIndicators.enabled,
        config: {
          trueTile: {
            ...cur.trueTile,
            enabled: ti.highlightCurrentTile ?? cur.trueTile.enabled,
            color: ti.currentColor?.hex ?? cur.trueTile.color,
            opacity: ti.currentColor ? Math.max(0.1, ti.currentColor.opacity) : cur.trueTile.opacity,
            width: ti.currentWidth ?? cur.trueTile.width,
          },
          destinationTile: {
            ...cur.destinationTile,
            enabled: ti.highlightDestinationTile ?? cur.destinationTile.enabled,
            color: ti.destinationColor?.hex ?? cur.destinationTile.color,
            opacity: ti.destinationColor ? Math.max(0.1, ti.destinationColor.opacity) : cur.destinationTile.opacity,
            width: ti.destinationWidth ?? cur.destinationTile.width,
          },
          hoverTile: {
            ...cur.hoverTile,
            enabled: ti.highlightHoveredTile ?? cur.hoverTile.enabled,
            color: ti.hoveredColor?.hex ?? cur.hoverTile.color,
            opacity: ti.hoveredColor ? Math.max(0.1, ti.hoveredColor.opacity) : cur.hoverTile.opacity,
            width: ti.hoveredWidth ?? cur.hoverTile.width,
          },
        },
      });
      pluginUpdates++;
    }

    // Anti-drag (RuneLite dragDelay is in 20ms client ticks -> convert to ms)
    const ad = p.antiDrag;
    if (
      ad.enabled !== undefined ||
      ad.dragDelay !== undefined ||
      ad.onShiftOnly !== undefined ||
      ad.disableOnCtrl !== undefined
    ) {
      targets.replaceAntiDrag({
        enabled: ad.enabled,
        onShiftOnly: ad.onShiftOnly,
        dragDelay: typeof ad.dragDelay === 'number' ? Math.round(ad.dragDelay * 20) : undefined,
        ctrlToDrag: ad.disableOnCtrl,
      });
      pluginUpdates++;
    }

    // Camera plugin
    const cam = p.camera;
    if (cam.enabled !== undefined) {
      targets.updateSetting('cameraPluginEnabled', cam.enabled);
      pluginUpdates++;
    }
    if (cam.verticalCamera !== undefined) targets.updateSetting('cameraVerticalCamera', cam.verticalCamera);
    if (cam.invertYaw !== undefined) targets.updateSetting('cameraInvertYaw', cam.invertYaw);
    if (cam.invertPitch !== undefined) targets.updateSetting('cameraInvertPitch', cam.invertPitch);
    if (cam.rightClickMovesCamera !== undefined) {
      targets.updateSetting('cameraRightClickMovesCamera', cam.rightClickMovesCamera);
    }

    // Status bars
    if (p.statusBars.enabled !== undefined) {
      targets.updateSetting('statusBarsEnabled', p.statusBars.enabled);
      pluginUpdates++;
    }
    if (p.statusBars.showCounter !== undefined) {
      targets.updateSetting('statusBarsShowValues', p.statusBars.showCounter);
    }

    // Prayer plugin
    if (p.prayer.enabled !== undefined) {
      targets.updateSetting('prayerEnabled', p.prayer.enabled);
      pluginUpdates++;
    }
    if (p.prayer.flickAlwaysOn !== undefined) {
      targets.updateSetting('prayerFlickAlwaysOn', p.prayer.flickAlwaysOn);
    }
    if (p.prayer.flickLocation) {
      const loc = p.prayer.flickLocation;
      targets.updateSetting('prayerFlickOrbEnabled', loc === 'PRAYER_ORB' || loc === 'BOTH');
      targets.updateSetting('prayerFlickEnabled', loc === 'PRAYER_BAR' || loc === 'BOTH');
    }

    // Metronome
    if (p.metronome.enabled !== undefined) {
      targets.updateSetting('tickAudioMetronomeEnabled', p.metronome.enabled);
      pluginUpdates++;
    }
    if (typeof p.metronome.tickVolume === 'number') {
      targets.updateSetting('tickAudioMetronomeVolume', Math.max(0, Math.min(1, p.metronome.tickVolume / 127)));
    }
    if (typeof p.metronome.tockVolume === 'number') {
      targets.updateSetting('tickAudioMetronomeTock', p.metronome.tockVolume > 0);
    }

    // Entity Hider
    const eh = p.entityHider;
    if (eh.enabled !== undefined) {
      targets.updateSetting('entityHiderEnabled', eh.enabled);
      const nextEh: EntityHiderOptions = {
        ...DEFAULT_ENTITY_HIDER_OPTIONS,
        ...targets.currentSettings.entityHider,
        hideLocalPlayer: eh.hideLocalPlayer ?? targets.currentSettings.entityHider.hideLocalPlayer,
        hideLocalPlayer2D: eh.hideLocalPlayer2D ?? targets.currentSettings.entityHider.hideLocalPlayer2D,
        hideNpcs: eh.hideNpcs ?? targets.currentSettings.entityHider.hideNpcs,
        hideNpcs2D: eh.hideNpcs2D ?? targets.currentSettings.entityHider.hideNpcs2D,
        hideAttackers: eh.hideAttackers ?? targets.currentSettings.entityHider.hideAttackers,
        hideProjectiles: eh.hideProjectiles ?? targets.currentSettings.entityHider.hideProjectiles,
        hideDeadNpcs: eh.hideDeadNpcs ?? targets.currentSettings.entityHider.hideDeadNpcs,
      };
      targets.updateSetting('entityHider', nextEh);
      pluginUpdates++;
    }

    if (pluginUpdates > 0) applied.push(`${pluginUpdates} plugin config(s)`);
  }

  if (selection.inventoryTags && profile.plugins.inventoryTagCount > 0) {
    targets.importInventoryTags({ ...profile.plugins.inventoryTags }, profile.plugins.inventoryTagsEnabled ?? true);
    applied.push(`${profile.plugins.inventoryTagCount} inventory tags`);
  }

  return { appliedItems: applied };
}
