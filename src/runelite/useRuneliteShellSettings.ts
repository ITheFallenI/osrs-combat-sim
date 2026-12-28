import { useCallback, useEffect, useState } from 'react';
import { loadSetting, saveSetting } from '../util/storage';
import type {
  RuneliteKeybind,
  RuneliteShellSettings,
  RuneliteSidebarTabId,
} from './types';

export const RUNELITE_SHELL_STORAGE_KEY = 'runelite-shell-settings:v1';

/** Exact RuneLite UI geometry (Sidebar.java & PluginPanel.java). */
export const RUNELITE_TITLEBAR_HEIGHT = 26;
export const RUNELITE_TAB_STRIP_WIDTH = 31;
export const RUNELITE_PANEL_WIDTH = 242; // PluginPanel.PANEL_WIDTH (225) + SCROLLBAR_WIDTH (17)

export const DEFAULT_SIDEBAR_TOGGLE_KEY: RuneliteKeybind = {
  key: 'F11',
  ctrl: true,
  alt: false,
  shift: false,
  meta: false,
  display: 'Ctrl+F11',
  scimKey: 'Ctrl+F11',
};

export const DEFAULT_PANEL_TOGGLE_KEY: RuneliteKeybind = {
  key: 'F12',
  ctrl: true,
  alt: false,
  shift: false,
  meta: false,
  display: 'Ctrl+F12',
  scimKey: 'Ctrl+F12',
};

export const DEFAULT_RUNELITE_SHELL_SETTINGS: RuneliteShellSettings = {
  gameSize: { width: 765, height: 503 },
  automaticResizeType: 'KEEP_WINDOW_SIZE',
  lockWindowSize: false,
  containInScreen: 'RESIZING',
  rememberScreenBounds: true,
  windowOpacity: 100,
  gameAlwaysOnTop: false,
  sidebarSide: 'RIGHT',
  showEncounterInTitle: true,
  sidebarVisible: true,
  scenarioBuilderPluginEnabled: true,
  activeTab: null,
  lastActiveTab: 'plugins',
  sidebarToggleKey: DEFAULT_SIDEBAR_TOGGLE_KEY,
  panelToggleKey: DEFAULT_PANEL_TOGGLE_KEY,
  lastImportedProfileName: null,
  initialAutoSyncDone: false,
};

const VALID_TABS = new Set<RuneliteSidebarTabId>([
  'plugins',
  'encounters',
  'scenario',
  'practice',
  'debug',
  'loadout',
  'replays',
  'settings',
  'info',
]);

function normalizeKeybind(raw: unknown, fallback: RuneliteKeybind): RuneliteKeybind {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<RuneliteKeybind>;
  if (typeof obj.key !== 'string' || typeof obj.display !== 'string') return fallback;
  return {
    key: obj.key,
    ctrl: Boolean(obj.ctrl),
    alt: Boolean(obj.alt),
    shift: Boolean(obj.shift),
    meta: Boolean(obj.meta),
    display: obj.display,
    scimKey: typeof obj.scimKey === 'string' ? obj.scimKey : obj.key,
  };
}

function loadShellSettings(): RuneliteShellSettings {
  const stored = loadSetting<Partial<RuneliteShellSettings>>(RUNELITE_SHELL_STORAGE_KEY);
  if (!stored) return DEFAULT_RUNELITE_SHELL_SETTINGS;

  const gw = Number(stored.gameSize?.width);
  const gh = Number(stored.gameSize?.height);
  const activeTab =
    stored.activeTab === null
      ? null
      : typeof stored.activeTab === 'string' && VALID_TABS.has(stored.activeTab as RuneliteSidebarTabId)
        ? (stored.activeTab as RuneliteSidebarTabId)
        : DEFAULT_RUNELITE_SHELL_SETTINGS.activeTab;
  const lastActiveTab =
    typeof stored.lastActiveTab === 'string' && VALID_TABS.has(stored.lastActiveTab as RuneliteSidebarTabId)
      ? (stored.lastActiveTab as RuneliteSidebarTabId)
      : DEFAULT_RUNELITE_SHELL_SETTINGS.lastActiveTab;

  return {
    gameSize:
      Number.isFinite(gw) && Number.isFinite(gh) && gw >= 320 && gh >= 240
        ? { width: Math.round(gw), height: Math.round(gh) }
        : DEFAULT_RUNELITE_SHELL_SETTINGS.gameSize,
    automaticResizeType:
      stored.automaticResizeType === 'KEEP_GAME_SIZE' || stored.automaticResizeType === 'KEEP_WINDOW_SIZE'
        ? stored.automaticResizeType
        : DEFAULT_RUNELITE_SHELL_SETTINGS.automaticResizeType,
    lockWindowSize:
      typeof stored.lockWindowSize === 'boolean'
        ? stored.lockWindowSize
        : DEFAULT_RUNELITE_SHELL_SETTINGS.lockWindowSize,
    containInScreen:
      stored.containInScreen === 'ALWAYS' || stored.containInScreen === 'RESIZING' || stored.containInScreen === 'NEVER'
        ? stored.containInScreen
        : DEFAULT_RUNELITE_SHELL_SETTINGS.containInScreen,
    rememberScreenBounds:
      typeof stored.rememberScreenBounds === 'boolean'
        ? stored.rememberScreenBounds
        : DEFAULT_RUNELITE_SHELL_SETTINGS.rememberScreenBounds,
    windowOpacity:
      typeof stored.windowOpacity === 'number' && Number.isFinite(stored.windowOpacity)
        ? Math.max(10, Math.min(100, Math.round(stored.windowOpacity)))
        : DEFAULT_RUNELITE_SHELL_SETTINGS.windowOpacity,
    gameAlwaysOnTop:
      typeof stored.gameAlwaysOnTop === 'boolean'
        ? stored.gameAlwaysOnTop
        : DEFAULT_RUNELITE_SHELL_SETTINGS.gameAlwaysOnTop,
    sidebarSide:
      stored.sidebarSide === 'LEFT' || stored.sidebarSide === 'RIGHT'
        ? stored.sidebarSide
        : DEFAULT_RUNELITE_SHELL_SETTINGS.sidebarSide,
    showEncounterInTitle:
      typeof stored.showEncounterInTitle === 'boolean'
        ? stored.showEncounterInTitle
        : DEFAULT_RUNELITE_SHELL_SETTINGS.showEncounterInTitle,
    sidebarVisible:
      typeof stored.sidebarVisible === 'boolean'
        ? stored.sidebarVisible
        : DEFAULT_RUNELITE_SHELL_SETTINGS.sidebarVisible,
    scenarioBuilderPluginEnabled:
      typeof stored.scenarioBuilderPluginEnabled === 'boolean'
        ? stored.scenarioBuilderPluginEnabled
        : DEFAULT_RUNELITE_SHELL_SETTINGS.scenarioBuilderPluginEnabled,
    activeTab,
    lastActiveTab,
    sidebarToggleKey: normalizeKeybind(stored.sidebarToggleKey, DEFAULT_SIDEBAR_TOGGLE_KEY),
    panelToggleKey: normalizeKeybind(stored.panelToggleKey, DEFAULT_PANEL_TOGGLE_KEY),
    lastImportedProfileName:
      typeof stored.lastImportedProfileName === 'string' ? stored.lastImportedProfileName : null,
    initialAutoSyncDone: Boolean(stored.initialAutoSyncDone),
  };
}

export function matchesRuneliteKeybind(event: KeyboardEvent, bind: RuneliteKeybind): boolean {
  if (!bind.key) return false;
  if (event.ctrlKey !== bind.ctrl) return false;
  if (event.altKey !== bind.alt) return false;
  if (event.shiftKey !== bind.shift) return false;
  if (event.metaKey !== bind.meta) return false;
  return event.key.toLowerCase() === bind.key.toLowerCase();
}

export function keybindFromKeyboardEvent(event: KeyboardEvent): RuneliteKeybind | null {
  if (event.key === 'Control' || event.key === 'Alt' || event.key === 'Shift' || event.key === 'Meta') {
    return null;
  }
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const mods: string[] = [];
  if (event.ctrlKey) mods.push('Ctrl');
  if (event.altKey) mods.push('Alt');
  if (event.shiftKey) mods.push('Shift');
  if (event.metaKey) mods.push('Meta');
  const niceKey = key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key;
  const display = mods.length > 0 ? `${mods.join('+')}+${niceKey}` : niceKey;
  const scimKey = mods.length > 0 ? `${mods.join('+')}+${key}` : key;
  return {
    key,
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    meta: event.metaKey,
    display,
    scimKey,
  };
}

export function computeSidebarWidth(sidebarVisible: boolean, activeTab: RuneliteSidebarTabId | null): number {
  if (!sidebarVisible) return 0;
  return RUNELITE_TAB_STRIP_WIDTH + (activeTab !== null ? RUNELITE_PANEL_WIDTH : 0);
}

export function useRuneliteShellSettings() {
  const [shellSettings, setShellSettings] = useState<RuneliteShellSettings>(loadShellSettings);

  useEffect(() => {
    saveSetting(RUNELITE_SHELL_STORAGE_KEY, shellSettings);
  }, [shellSettings]);

  const updateShellSettings = useCallback((patch: Partial<RuneliteShellSettings>) => {
    setShellSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const setActiveTab = useCallback((next: RuneliteSidebarTabId | null) => {
    setShellSettings((prev) => {
      const prevWidth = computeSidebarWidth(prev.sidebarVisible, prev.activeTab);
      const nextVisible = next !== null ? true : prev.sidebarVisible;
      const nextWidth = computeSidebarWidth(nextVisible, next);
      if (prev.automaticResizeType === 'KEEP_GAME_SIZE' && prevWidth !== nextWidth) {
        window.runeliteDesktop?.adjustForSidebarDelta({
          deltaWidth: nextWidth - prevWidth,
          side: prev.sidebarSide,
        });
      }
      return {
        ...prev,
        sidebarVisible: nextVisible,
        activeTab: next,
        lastActiveTab: next ?? prev.lastActiveTab,
      };
    });
  }, []);

  const toggleTab = useCallback((tab: RuneliteSidebarTabId) => {
    setShellSettings((prev) => {
      const nextTab = prev.activeTab === tab ? null : tab;
      const prevWidth = computeSidebarWidth(prev.sidebarVisible, prev.activeTab);
      const nextVisible = nextTab !== null ? true : prev.sidebarVisible;
      const nextWidth = computeSidebarWidth(nextVisible, nextTab);
      if (prev.automaticResizeType === 'KEEP_GAME_SIZE' && prevWidth !== nextWidth) {
        window.runeliteDesktop?.adjustForSidebarDelta({
          deltaWidth: nextWidth - prevWidth,
          side: prev.sidebarSide,
        });
      }
      return {
        ...prev,
        sidebarVisible: nextVisible,
        activeTab: nextTab,
        lastActiveTab: nextTab ?? prev.lastActiveTab,
      };
    });
  }, []);

  const toggleSidebarVisible = useCallback(() => {
    setShellSettings((prev) => {
      const prevWidth = computeSidebarWidth(prev.sidebarVisible, prev.activeTab);
      const nextVisible = !prev.sidebarVisible;
      const nextWidth = computeSidebarWidth(nextVisible, prev.activeTab);
      if (prev.automaticResizeType === 'KEEP_GAME_SIZE' && prevWidth !== nextWidth) {
        window.runeliteDesktop?.adjustForSidebarDelta({
          deltaWidth: nextWidth - prevWidth,
          side: prev.sidebarSide,
        });
      }
      return { ...prev, sidebarVisible: nextVisible };
    });
  }, []);

  const toggleLastPanel = useCallback(() => {
    setShellSettings((prev) => {
      const nextTab = prev.activeTab !== null ? null : prev.lastActiveTab;
      const nextVisible = nextTab !== null ? true : prev.sidebarVisible;
      const prevWidth = computeSidebarWidth(prev.sidebarVisible, prev.activeTab);
      const nextWidth = computeSidebarWidth(nextVisible, nextTab);
      if (prev.automaticResizeType === 'KEEP_GAME_SIZE' && prevWidth !== nextWidth) {
        window.runeliteDesktop?.adjustForSidebarDelta({
          deltaWidth: nextWidth - prevWidth,
          side: prev.sidebarSide,
        });
      }
      return {
        ...prev,
        sidebarVisible: nextVisible,
        activeTab: nextTab,
      };
    });
  }, []);

  return {
    shellSettings,
    updateShellSettings,
    setActiveTab,
    toggleTab,
    toggleSidebarVisible,
    toggleLastPanel,
  } as const;
}
