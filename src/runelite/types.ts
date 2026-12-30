export type RuneliteSidebarTabId =
  | 'plugins'
  | 'encounters'
  | 'scenario'
  | 'practice'
  | 'debug'
  | 'loadout'
  | 'replays'
  | 'settings'
  | 'info';

export type RuneliteSidebarSide = 'RIGHT' | 'LEFT';
export type RuneliteExpandResizeType = 'KEEP_GAME_SIZE' | 'KEEP_WINDOW_SIZE';
export type RuneliteContainMode = 'ALWAYS' | 'RESIZING' | 'NEVER';

export interface RuneliteKeybind {
  readonly key: string;
  readonly ctrl: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly meta: boolean;
  readonly display: string;
  readonly scimKey: string;
}

export interface RuneliteShellSettings {
  readonly gameSize: { readonly width: number; readonly height: number };
  readonly automaticResizeType: RuneliteExpandResizeType;
  readonly lockWindowSize: boolean;
  readonly containInScreen: RuneliteContainMode;
  readonly rememberScreenBounds: boolean;
  readonly windowOpacity: number;
  readonly gameAlwaysOnTop: boolean;
  readonly sidebarSide: RuneliteSidebarSide;
  readonly showEncounterInTitle: boolean;
  readonly sidebarVisible: boolean;
  readonly scenarioBuilderPluginEnabled: boolean;
  readonly activeTab: RuneliteSidebarTabId | null;
  readonly lastActiveTab: RuneliteSidebarTabId;
  readonly sidebarToggleKey: RuneliteKeybind;
  readonly panelToggleKey: RuneliteKeybind;
  readonly lastImportedProfileName: string | null;
  readonly initialAutoSyncDone: boolean;
}

export interface RuneliteProfileEntry {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly path: string;
  readonly lastModified: number;
}

export interface RuneliteProfileListResult {
  readonly runeliteDir: string;
  readonly found: boolean;
  readonly profiles: readonly RuneliteProfileEntry[];
}

export interface ParsedArgbColor {
  readonly hex: string;
  readonly opacity: number;
}

export interface RuneliteInventorySetupItem {
  readonly id: number;
  readonly q?: number;
}

export interface RuneliteInventorySetupEntry {
  readonly id: string;
  readonly name: string;
  readonly inv: readonly (RuneliteInventorySetupItem | null)[];
  readonly eq: readonly (RuneliteInventorySetupItem | null)[];
  readonly rp?: readonly (RuneliteInventorySetupItem | null)[] | null;
  readonly qv?: readonly (RuneliteInventorySetupItem | null)[] | null;
  readonly sb?: number;
  readonly hc?: string;
  readonly notes?: string;
  readonly source: 'runelite' | 'imported';
}

export interface RuneliteInventorySetupsResponse {
  readonly profileName: string | null;
  readonly setups: readonly RuneliteInventorySetupEntry[];
}

export interface ParsedRuneliteProfile {
  readonly meta: {
    readonly name?: string;
    readonly path?: string;
  };
  readonly window: {
    readonly gameSize?: { readonly width: number; readonly height: number } | null;
    readonly clientBounds?: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly maximized: boolean;
    } | null;
    readonly automaticResizeType?: RuneliteExpandResizeType;
    readonly lockWindowSize?: boolean;
    readonly containInScreen?: RuneliteContainMode;
    readonly rememberScreenBounds?: boolean;
    readonly windowOpacity?: number;
    readonly gameAlwaysOnTop?: boolean;
    readonly sidebarSide?: RuneliteSidebarSide;
    readonly usernameInTitle?: boolean;
    readonly sidebarClosed?: boolean;
    readonly pinnedPlugins: readonly string[];
  };
  readonly hotkeys: {
    readonly sidebarToggleKey?: RuneliteKeybind | null;
    readonly panelToggleKey?: RuneliteKeybind | null;
    readonly dragHotkey?: RuneliteKeybind | null;
    readonly keyRemappingEnabled?: boolean;
    readonly cameraRemap?: boolean;
    readonly fkeyRemap?: boolean;
    readonly cameraUp?: RuneliteKeybind | null;
    readonly cameraDown?: RuneliteKeybind | null;
    readonly cameraLeft?: RuneliteKeybind | null;
    readonly cameraRight?: RuneliteKeybind | null;
    readonly esc?: RuneliteKeybind | null;
    readonly fKeys: Readonly<Record<string, RuneliteKeybind>>;
  };
  readonly display: {
    readonly stretchedModeEnabled?: boolean;
    readonly scalingFactor?: number;
    readonly integerScaling?: boolean;
    readonly keepAspectRatio?: boolean;
    readonly fpsPluginEnabled?: boolean;
    readonly drawFps?: boolean;
    readonly limitFps?: boolean;
    readonly maxFps?: number;
    readonly animationSmoothingEnabled?: boolean;
  };
  readonly plugins: {
    readonly tileIndicators: {
      readonly enabled?: boolean;
      readonly highlightCurrentTile?: boolean;
      readonly currentColor?: ParsedArgbColor | null;
      readonly currentWidth?: number;
      readonly highlightDestinationTile?: boolean;
      readonly destinationColor?: ParsedArgbColor | null;
      readonly destinationWidth?: number;
      readonly highlightHoveredTile?: boolean;
      readonly hoveredColor?: ParsedArgbColor | null;
      readonly hoveredWidth?: number;
    };
    readonly antiDrag: {
      readonly enabled?: boolean;
      readonly dragDelay?: number;
      readonly onShiftOnly?: boolean;
      readonly disableOnCtrl?: boolean;
    };
    readonly camera: {
      readonly enabled?: boolean;
      readonly verticalCamera?: boolean;
      readonly invertYaw?: boolean;
      readonly invertPitch?: boolean;
      readonly innerLimit?: number;
      readonly outerLimit?: number;
      readonly zoomIncrement?: number;
      readonly rightClickMovesCamera?: boolean;
      readonly cameraSpeed?: number;
    };
    readonly statusBars: {
      readonly enabled?: boolean;
      readonly showCounter?: boolean;
    };
    readonly prayer: {
      readonly enabled?: boolean;
      readonly flickAlwaysOn?: boolean;
      readonly flickLocation?: string;
    };
    readonly metronome: {
      readonly enabled?: boolean;
      readonly tickVolume?: number;
      readonly tockVolume?: number;
    };
    readonly visualMetronome: {
      readonly enabled?: boolean;
      readonly showTick?: boolean;
      readonly tickCount?: number;
    };
    readonly entityHider: {
      readonly enabled?: boolean;
      readonly hideLocalPlayer?: boolean;
      readonly hideLocalPlayer2D?: boolean;
      readonly hidePlayers?: boolean;
      readonly hideNpcs?: boolean;
      readonly hideNpcs2D?: boolean;
      readonly hideAttackers?: boolean;
      readonly hideDeadNpcs?: boolean;
      readonly hideProjectiles?: boolean;
      readonly hideThralls?: boolean;
    };
    readonly inventoryTagsEnabled?: boolean;
    readonly inventoryTags: Readonly<Record<string, string>>;
    readonly inventoryTagCount: number;
    readonly inventorySetups?: readonly RuneliteInventorySetupEntry[];
  };
}

export interface RuneliteImportSelection {
  readonly window: boolean;
  readonly hotkeys: boolean;
  readonly forceFkeyRemap: boolean;
  readonly display: boolean;
  readonly plugins: boolean;
  readonly inventoryTags: boolean;
}

export interface ElectronWindowState {
  readonly maximized: boolean;
  readonly focused: boolean;
  readonly alwaysOnTop: boolean;
  readonly resizable: boolean;
  readonly bounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

export type ElectronUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error';

export interface ElectronUpdateState {
  readonly status: ElectronUpdateStatus;
  readonly currentVersion: string;
  readonly latestVersion: string | null;
  readonly progress: number;
  readonly releaseUrl: string | null;
  readonly error: string | null;
  readonly autoUpdateEnabled: boolean;
  readonly isPortable: boolean;
}

export interface SavedDesktopKeybinds {
  readonly unified?: {
    readonly gamePanel?: Readonly<Record<string, string>>;
    readonly camera?: Readonly<Record<string, string>>;
    readonly plugins?: Readonly<Record<string, string>>;
    readonly ui?: Readonly<Record<string, string>>;
  };
  readonly shell?: {
    readonly sidebarToggleKey?: RuneliteKeybind;
    readonly panelToggleKey?: RuneliteKeybind;
  };
}

export interface RuneliteDesktopBridge {
  readonly isElectron: boolean;
  readonly platform: string;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<void>;
  getWindowState: () => Promise<ElectronWindowState | null>;
  onWindowStateChange: (callback: (state: ElectronWindowState) => void) => () => void;
  applyWindowConfig: (config: {
    alwaysOnTop?: boolean;
    lockWindowSize?: boolean;
    windowOpacity?: number;
    title?: string;
    containInScreen?: RuneliteContainMode;
    rememberScreenBounds?: boolean;
    bounds?: { x: number; y: number; width: number; height: number };
  }) => Promise<void>;
  resizeGameViewport: (payload: {
    gameWidth: number;
    gameHeight: number;
    sidebarWidth: number;
    titleBarHeight: number;
  }) => Promise<void>;
  adjustForSidebarDelta: (payload: { deltaWidth: number; side: RuneliteSidebarSide }) => Promise<void>;
  captureScreenshot: (rect?: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => Promise<{ ok: boolean; savedPath?: string; copied?: boolean }>;
  openScreenshotsFolder: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  listRuneliteProfiles: () => Promise<RuneliteProfileListResult>;
  readRuneliteProfile: (profilePath: string, nameHint?: string) => Promise<ParsedRuneliteProfile>;
  pickRuneliteProfileFile: () => Promise<ParsedRuneliteProfile | null>;
  getInitialRuneliteImport: () => Promise<ParsedRuneliteProfile | null>;
  getRuneliteInventorySetups: () => Promise<RuneliteInventorySetupsResponse>;
  loadSavedKeybindsSync?: () => SavedDesktopKeybinds | null;
  saveKeybinds?: (patch: SavedDesktopKeybinds) => Promise<boolean>;
  getUpdateState?: () => Promise<ElectronUpdateState | null>;
  checkForUpdates?: () => Promise<ElectronUpdateState | null>;
  setAutoUpdateEnabled?: (enabled: boolean) => Promise<ElectronUpdateState | null>;
  installUpdateAndRestart?: () => Promise<boolean>;
  onUpdateStateChange?: (callback: (state: ElectronUpdateState) => void) => () => void;
}

declare global {
  interface Window {
    runeliteDesktop?: RuneliteDesktopBridge;
  }
}
